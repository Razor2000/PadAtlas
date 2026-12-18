using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Microsoft.Win32.SafeHandles;

namespace PadAtlas.Core;

/// <summary>The analog parts of a Steam Controller that HostPad has no place for (SteamController.Analog).</summary>
public readonly record struct SteamAnalog(double LeftTrigger, double RightTrigger, double RightX, double RightY);

/// <summary>
/// Valve's Steam Controller, read from its own USB interface. Without Steam running it tells Windows
/// it is a keyboard and a mouse, so neither the joystick API nor a browser sees a controller; its
/// state still arrives as reports on a vendor-defined HID interface, which is what this reads.
/// Nothing is sent to the controller, so it keeps working as a keyboard and mouse too, except while
/// it is shown to Windows as an Xbox controller (VirtualPad.cs), when it is told to stop being those.
/// </summary>
public static class SteamController
{
    public const string Name = "Steam Controller";

    /// <summary>The names of the buttons in the order they are numbered, for the controller's config file.</summary>
    public static readonly string[] Buttons =
        ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Back", "Start", "Steam", "Left grip", "Right grip", "Stick click", "Right pad click"];

    /// <summary>
    /// The state in one input report: the 64 bytes after the report number. Null for any other
    /// report (battery, connection). The layout is the one Linux's hid-steam driver reads.
    /// </summary>
    /// <summary>
    /// What a report says about whether a controller is there: true for one that is (its state, or
    /// the status it sends about once a second while nothing is pressed), false for the receiver
    /// saying it has gone (switched off, out of range), null for anything else.
    /// </summary>
    public static bool? Present(ReadOnlySpan<byte> r)
    {
        if (r.Length < 5 || r[0] != 0x01) return null;
        return r[2] switch
        {
            0x01 or 0x04 => true,                                     // state, status
            0x03 => r[4] == 0x02 ? true : r[4] == 0x01 ? false : null,      // wireless: connected, disconnected
            _ => null,
        };
    }

    public static (bool[] Buttons, double[] Axes, int[] Hat)? Parse(ReadOnlySpan<byte> r)
    {
        if (r.Length < 24 || r[0] != 0x01 || r[2] != 0x01) return null;
        byte b8 = r[8], b9 = r[9], b10 = r[10];
        static bool Bit(byte b, int n) => (b & (1 << n)) != 0;
        bool[] buttons =
        [
            Bit(b8, 7), Bit(b8, 5), Bit(b8, 6), Bit(b8, 4),       // A B X Y
            Bit(b8, 3), Bit(b8, 2), Bit(b8, 1), Bit(b8, 0),       // LB RB, then LT RT pulled all the way
            Bit(b9, 4), Bit(b9, 6), Bit(b9, 5),                   // Back Start Steam
            Bit(b9, 7), Bit(b10, 0),                              // the grips at the back
            Bit(b10, 6), Bit(b10, 2),                             // stick click, right pad click
        ];
        // The stick and the left pad share these bytes: while the pad is touched they are the pad's
        bool padTouched = Bit(b10, 3), both = Bit(b10, 7);
        double x = 0, y = 0;
        if (!padTouched || both)
        {
            x = Math.Clamp(BitConverter.ToInt16(r[16..18]) / 32767.0, -1, 1);
            y = Math.Clamp(-BitConverter.ToInt16(r[18..20]) / 32767.0, -1, 1);      // up is negative, as for every other controller
        }
        // Clicking the left pad near an edge is the d-pad
        int[] hat = [Bit(b9, 1) ? 1 : Bit(b9, 2) ? -1 : 0, Bit(b9, 3) ? 1 : Bit(b9, 0) ? -1 : 0];
        return (buttons, [x, y], hat);
    }

    /// <summary>
    /// What an input report says beyond Parse: how far each trigger is pulled, 0 to 1, and where the
    /// right pad is touched, -1 to 1 with up positive (0, 0 while it isn't). Null for any other report.
    /// </summary>
    public static SteamAnalog? Analog(ReadOnlySpan<byte> r)
    {
        if (r.Length < 24 || r[0] != 0x01 || r[2] != 0x01) return null;
        var touched = (r[10] & (1 << 4)) != 0;
        static double Pad(ReadOnlySpan<byte> two) => Math.Clamp(BitConverter.ToInt16(two) / 32767.0, -1, 1);
        return new SteamAnalog(r[11] / 255.0, r[12] / 255.0, touched ? Pad(r[20..22]) : 0, touched ? Pad(r[22..24]) : 0);
    }

    /// <summary>
    /// The two commands that stop a controller typing and moving the mouse by itself (quiet), or the two
    /// that put that back, each as the 64 bytes of a feature report. They are the ones Linux's hid-steam
    /// driver sends: forget the keys the buttons send and turn the right pad's mouse off (setting 8 to 7);
    /// or the default keys again and the default settings.
    /// </summary>
    public static byte[][] QuietCommands(bool quiet)
    {
        static byte[] Command(params byte[] bytes) { var b = new byte[64]; bytes.CopyTo(b, 0); return b; }
        return quiet ? [Command(0x81), Command(0x87, 3, 0x08, 0x07, 0x00)] : [Command(0x85), Command(0x8E)];
    }

    /// <summary>Stops the controller on this interface typing and moving the mouse by itself, or lets it again. Best effort.</summary>
    public static void Quiet(string path, bool quiet)
    {
        if (OperatingSystem.IsWindows()) Windows.Quiet(path, quiet);
    }

    public static List<HostPad> Read() => OperatingSystem.IsWindows() ? Windows.Read() : [];

    [SupportedOSPlatform("windows")]
    static class Windows
    {
        // 0x1102 is the controller on a cable, 0x1142 the wireless receiver (one interface per controller paired with it)
        static readonly string[] Products = ["vid_28de&pid_1102", "vid_28de&pid_1142"];

        sealed class Pad
        {
            public required string Path;
            public bool[] Buttons = [];
            public double[] Axes = [0, 0];
            public int[] Hat = [0, 0];
            public long Heard;                   // when its last input report came, from Environment.TickCount64
            public volatile bool Gone;
        }

        static readonly ConcurrentDictionary<string, Pad> Pads = new(StringComparer.OrdinalIgnoreCase);
        static readonly HashSet<string> NotReports = new(StringComparer.OrdinalIgnoreCase);      // its keyboard and mouse: Windows' own, and they won't open
        static DateTime scanned = DateTime.MinValue;
        static readonly object Gate = new();

        [StructLayout(LayoutKind.Sequential)]
        struct DeviceInterfaceData { public uint Size; public Guid Class; public uint Flags; public nint Reserved; }

        [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid guid);
        [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(SafeFileHandle device, out nint data);
        [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(nint data);
        [DllImport("hid.dll")] static extern bool HidD_SetFeature(SafeFileHandle device, byte[] report, uint length);
        [DllImport("hid.dll")] static extern int HidP_GetCaps(nint data, byte[] caps);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern nint SetupDiGetClassDevsW(ref Guid guid, nint enumerator, nint parent, uint flags);
        [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(nint set, nint info, ref Guid guid, uint index, ref DeviceInterfaceData data);
        [DllImport("setupapi.dll", CharSet = CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetailW(nint set, ref DeviceInterfaceData data, nint detail, uint size, out uint needed, nint info);
        [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(nint set);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern SafeFileHandle CreateFileW(string name, uint access, uint share, nint security, uint creation, uint flags, nint template);

        const uint Present = 0x2, InterfaceDevices = 0x10, GenericRead = 0x80000000, GenericWrite = 0x40000000, ShareAll = 3, OpenExisting = 3;

        public static void Quiet(string path, bool quiet)
        {
            using var handle = CreateFileW(path, GenericRead | GenericWrite, ShareAll, 0, OpenExisting, 0, 0);
            if (handle.IsInvalid) return;
            foreach (var command in QuietCommands(quiet))
            {
                byte[] report = [0, .. command];      // the report number first
                // The wireless receiver sometimes refuses one while it is busy with the controller
                for (var tries = 0; tries < 3 && !HidD_SetFeature(handle, report, (uint)report.Length); tries++) Thread.Sleep(5);
            }
        }

        /// <summary>The paths of the Steam Controller interfaces plugged in now.</summary>
        static List<string> Paths()
        {
            var found = new List<string>();
            HidD_GetHidGuid(out var hid);
            var set = SetupDiGetClassDevsW(ref hid, 0, 0, Present | InterfaceDevices);
            if (set == -1) return found;
            try
            {
                for (uint i = 0; ; i++)
                {
                    var data = new DeviceInterfaceData { Size = (uint)Marshal.SizeOf<DeviceInterfaceData>() };
                    if (!SetupDiEnumDeviceInterfaces(set, 0, ref hid, i, ref data)) break;
                    SetupDiGetDeviceInterfaceDetailW(set, ref data, 0, 0, out var needed, 0);
                    if (needed == 0) continue;
                    var detail = Marshal.AllocHGlobal((int)needed);
                    try
                    {
                        Marshal.WriteInt32(detail, IntPtr.Size == 8 ? 8 : 6);       // the size of the struct's fixed part, which differs by bitness
                        if (!SetupDiGetDeviceInterfaceDetailW(set, ref data, detail, needed, out _, 0)) continue;
                        var path = Marshal.PtrToStringUni(detail + 4);
                        if (path is not null && Products.Any(p => path.Contains(p, StringComparison.OrdinalIgnoreCase))) found.Add(path);
                    }
                    finally { Marshal.FreeHGlobal(detail); }
                }
            }
            finally { SetupDiDestroyDeviceInfoList(set); }
            return found;
        }

        /// <summary>The product ID in an interface's path ("…vid_28de&amp;pid_1142…"): the wired controller or the wireless receiver.</summary>
        static string? ProductOf(string path) =>
            System.Text.RegularExpressions.Regex.Match(path, "pid_([0-9a-f]{4})", System.Text.RegularExpressions.RegexOptions.IgnoreCase) is { Success: true } m
                ? m.Groups[1].Value.ToLowerInvariant() : null;

        static void Scan()
        {
            lock (Gate)
            {
                if (DateTime.UtcNow - scanned < TimeSpan.FromSeconds(2)) return;
                scanned = DateTime.UtcNow;
                foreach (var gone in Pads.Where(p => p.Value.Gone).Select(p => p.Key).ToList()) Pads.TryRemove(gone, out _);
                foreach (var path in Paths())
                {
                    if (Pads.ContainsKey(path) || NotReports.Contains(path)) continue;
                    var handle = CreateFileW(path, GenericRead, ShareAll, 0, OpenExisting, 0, 0);
                    var length = handle.IsInvalid ? 0 : VendorReportLength(handle);
                    if (length < 25) { handle.Dispose(); NotReports.Add(path); continue; }
                    var pad = new Pad { Path = path };
                    Pads[path] = pad;
                    new Thread(() => Listen(handle, length, pad)) { IsBackground = true, Name = "PadAtlas Steam Controller" }.Start();
                }
            }
        }

        /// <summary>How long the interface's input reports are, if it is the vendor-defined one; 0 otherwise.</summary>
        static int VendorReportLength(SafeFileHandle handle)
        {
            if (!HidD_GetPreparsedData(handle, out var data)) return 0;
            try
            {
                var caps = new byte[64];      // HIDP_CAPS: usage, usage page, input report length, ...
                if (HidP_GetCaps(data, caps) != 0x110000) return 0;      // HIDP_STATUS_SUCCESS
                return BitConverter.ToUInt16(caps, 2) >= 0xFF00 ? BitConverter.ToUInt16(caps, 4) : 0;
            }
            finally { HidD_FreePreparsedData(data); }
        }

        static void Listen(SafeFileHandle handle, int length, Pad pad)
        {
            try
            {
                using var stream = new FileStream(handle, FileAccess.Read, length, false);
                var report = new byte[length];
                while (true)
                {
                    stream.ReadExactly(report);
                    var r = report.AsSpan(1);      // the first byte is the report number
                    if (Parse(r) is { } state)
                    {
                        (pad.Buttons, pad.Axes, pad.Hat) = state;
                        // Shown to Windows as an Xbox controller where that is possible (VirtualPad.cs)
                        VirtualPad.Feed(pad.Path, state.Buttons, state.Axes, state.Hat, Analog(r) ?? default);
                    }
                    // With Steam running, nothing pressed means no state reports, only a status now and then
                    switch (Present(r))
                    {
                        case true: pad.Heard = Environment.TickCount64; break;
                        case false: pad.Heard = 0; (pad.Buttons, pad.Hat) = ([], [0, 0]); VirtualPad.Drop(pad.Path); break;
                    }
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or EndOfStreamException or OperationCanceledException) { }
            finally { pad.Gone = true; handle.Dispose(); VirtualPad.Drop(pad.Path); }       // unplugged
        }

        public static List<HostPad> Read()
        {
            Scan();
            // A receiver with no controller switched on sends nothing; a controller sends a report at least once a second
            var now = Environment.TickCount64;
            // One showing as an Xbox controller is left out: the browser and the emulators see that one
            return [.. Pads.Values.Where(p => !p.Gone && p.Heard > 0 && now - p.Heard < 5000 && !VirtualPad.Live(p.Path)).OrderBy(p => p.Path, StringComparer.Ordinal)
                .Select((p, i) => new HostPad(i + 1, Name, p.Buttons, p.Axes, p.Hat, Direct: true, Vendor: "28de", Product: ProductOf(p.Path)))];
        }
    }
}
