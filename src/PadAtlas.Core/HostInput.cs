using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace PadAtlas.Core;

/// <summary>
/// A controller plugged into this computer and what is pressed on it now. Axes run from -1 to 1,
/// the first two being the stick's X and Y; Hat is the d-pad as [x, y], each -1, 0 or 1, or null if it has none.
/// Direct: read by PadAtlas from the device itself, so a browser on this computer doesn't see it.
/// Vendor and Product: its USB vendor and product IDs as four lowercase hex digits, the same for every
/// unit of a model, or null when the system doesn't say. With the name, they tell controllers apart.
/// </summary>
public record HostPad(int Index, string Name, bool[] Buttons, double[] Axes, int[]? Hat, bool Direct = false,
                      string? Vendor = null, string? Product = null)
{
    /// <summary>An ID as four lowercase hex digits, or null for none (0).</summary>
    public static string? Hex(int id) => id is > 0 and <= 0xFFFF ? id.ToString("x4", System.Globalization.CultureInfo.InvariantCulture) : null;
}

/// <summary>
/// Reads the controllers plugged into the computer PadAtlas is running on, for when the page is
/// open in a browser on another device. Windows: the joystick API every controller driver supports.
/// Linux: the kernel's joystick devices, /dev/input/js*. Elsewhere there is nothing to read.
/// </summary>
public static class HostInput
{
    public static bool Available => OperatingSystem.IsWindows() || OperatingSystem.IsLinux();

    public static List<HostPad> Read()
    {
        List<HostPad> pads = [];
        try
        {
            if (OperatingSystem.IsWindows()) pads = Windows.Read();
            if (OperatingSystem.IsLinux()) pads = Linux.Read();
        }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException or IOException or UnauthorizedAccessException) { }
        var next = pads.Count == 0 ? 1 : pads.Max(p => p.Index) + 1;
        return [.. pads, .. ReadDirect().Select((p, i) => p with { Index = next + i })];
    }

    /// <summary>
    /// Only the controllers PadAtlas reads itself, which no browser sees: the page in the window
    /// asks for these and gets the rest from the browser. Linux's driver already makes the Steam
    /// Controller a joystick, so this is Windows only.
    /// </summary>
    public static List<HostPad> ReadDirect()
    {
        try { return SteamController.Read(); }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException or IOException or UnauthorizedAccessException) { return []; }
    }

    // ---- Windows -------------------------------------------------------------------------------
    [SupportedOSPlatform("windows")]
    static class Windows
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct JoyCaps
        {
            public ushort Mid, Pid;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
            public uint XMin, XMax, YMin, YMax, ZMin, ZMax, NumButtons, PeriodMin, PeriodMax,
                        RMin, RMax, UMin, UMax, VMin, VMax, Caps, MaxAxes, NumAxes, MaxButtons;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string RegKey;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string OemVxD;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct JoyInfoEx
        {
            public uint Size, Flags, X, Y, Z, R, U, V, Buttons, ButtonNumber, Pov, Reserved1, Reserved2;
        }

        [DllImport("winmm.dll")] static extern uint joyGetNumDevs();
        [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern uint joyGetDevCapsW(nuint id, ref JoyCaps caps, uint size);
        [DllImport("winmm.dll")] static extern uint joyGetPosEx(uint id, ref JoyInfoEx info);

        const uint ReturnAll = 0xFF, HasPov = 0x10, PovCentred = 0xFFFF;

        sealed record Known(uint Id, string Name, JoyCaps Caps);
        static List<Known> known = [];
        static DateTime scanned = DateTime.MinValue;
        static readonly object Gate = new();

        // Asking about a slot with nothing in it is slow, so the slots are only looked through now and then
        static List<Known> Scan()
        {
            lock (Gate)
            {
                if (DateTime.UtcNow - scanned < TimeSpan.FromSeconds(2)) return known;
                var found = new List<Known>();
                var count = Math.Min(joyGetNumDevs(), 16);
                for (uint id = 0; id < count; id++)
                {
                    var info = new JoyInfoEx { Size = (uint)Marshal.SizeOf<JoyInfoEx>(), Flags = ReturnAll };
                    if (joyGetPosEx(id, ref info) != 0) continue;
                    var caps = new JoyCaps();
                    if (joyGetDevCapsW(id, ref caps, (uint)Marshal.SizeOf<JoyCaps>()) != 0) continue;
                    found.Add(new Known(id, OemName(id, caps) ?? caps.Name ?? $"Controller {id + 1}", caps));
                }
                scanned = DateTime.UtcNow;
                return known = found;
            }
        }

        /// <summary>The controller's own name. The joystick API only gives its driver's, so this is where Windows keeps the real one.</summary>
        static string? OemName(uint id, JoyCaps caps)
        {
            try
            {
                const string root = @"System\CurrentControlSet\Control";
                foreach (var hive in new[] { Microsoft.Win32.Registry.CurrentUser, Microsoft.Win32.Registry.LocalMachine })
                {
                    using var settings = hive.OpenSubKey($@"{root}\MediaResources\Joystick\{caps.RegKey}\CurrentJoystickSettings");
                    if (settings?.GetValue($"Joystick{id + 1}OEMName") is not string oem) continue;
                    using var props = hive.OpenSubKey($@"{root}\MediaProperties\PrivateProperties\Joystick\OEM\{oem}");
                    if (props?.GetValue("OEMName") is string name && name.Trim().Length > 0) return name.Trim();
                }
            }
            catch (Exception e) when (e is System.Security.SecurityException or UnauthorizedAccessException or IOException) { }
            return null;
        }

        static double Axis(uint value, uint min, uint max) => max > min ? Math.Clamp((value - (double)min) / (max - min) * 2 - 1, -1, 1) : 0;

        public static List<HostPad> Read()
        {
            var pads = new List<HostPad>();
            foreach (var k in Scan())
            {
                var info = new JoyInfoEx { Size = (uint)Marshal.SizeOf<JoyInfoEx>(), Flags = ReturnAll };
                if (joyGetPosEx(k.Id, ref info) != 0) continue;
                var c = k.Caps;
                var buttons = new bool[Math.Min(c.NumButtons, 32)];
                for (var b = 0; b < buttons.Length; b++) buttons[b] = (info.Buttons & (1u << b)) != 0;

                int[]? hat = null;
                if ((c.Caps & HasPov) != 0)
                {
                    hat = [0, 0];
                    if ((info.Pov & 0xFFFF) != PovCentred)
                    {
                        // The d-pad's direction comes as an angle in hundredths of a degree, clockwise from up
                        var angle = info.Pov / 100.0 * Math.PI / 180;
                        hat = [(int)Math.Round(Math.Sin(angle)), -(int)Math.Round(Math.Cos(angle))];
                    }
                }
                pads.Add(new HostPad((int)k.Id + 1, k.Name, buttons,
                    [Axis(info.X, c.XMin, c.XMax), Axis(info.Y, c.YMin, c.YMax)], hat,
                    Vendor: HostPad.Hex(c.Mid), Product: HostPad.Hex(c.Pid)));
            }
            return pads;
        }
    }

    // ---- Linux ---------------------------------------------------------------------------------
    // Each /dev/input/jsN sends 8-byte events (time, value, type, number). One thread per device
    // keeps the latest value of every button and axis. Not yet run on a real Linux system.
    [SupportedOSPlatform("linux")]
    static class Linux
    {
        sealed class Pad
        {
            public required int Index;
            public required string Name;
            public string? Vendor, Product;
            public readonly bool[] Buttons = new bool[64];
            public readonly double[] Axes = new double[32];
            public int ButtonCount, AxisCount;
            public int HatX = -1, HatY = -1;       // which axes are the d-pad, or -1
            public volatile bool Gone;
        }

        [DllImport("libc", SetLastError = true)] static extern int ioctl(int fd, nuint request, byte[] data);
        const nuint GetAxisMap = 0x80406a32;        // JSIOCGAXMAP: which control each axis is
        const byte AbsHat0X = 0x10, AbsHat0Y = 0x11;

        static readonly ConcurrentDictionary<string, Pad> Pads = new();
        static DateTime scanned = DateTime.MinValue;
        static readonly object Gate = new();

        static void Scan()
        {
            lock (Gate)
            {
                if (DateTime.UtcNow - scanned < TimeSpan.FromSeconds(2)) return;
                scanned = DateTime.UtcNow;
                foreach (var gone in Pads.Where(p => p.Value.Gone).Select(p => p.Key).ToList()) Pads.TryRemove(gone, out _);
                if (!Directory.Exists("/dev/input")) return;
                foreach (var file in Directory.GetFiles("/dev/input", "js*"))
                {
                    if (Pads.ContainsKey(file) || !int.TryParse(Path.GetFileName(file)[2..], out var n)) continue;
                    var name = $"Controller {n + 1}";
                    try { name = File.ReadAllText($"/sys/class/input/js{n}/device/name").Trim(); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
                    var pad = new Pad { Index = n + 1, Name = name, Vendor = Id(n, "vendor"), Product = Id(n, "product") };
                    if (Pads.TryAdd(file, pad)) new Thread(() => Listen(file, pad)) { IsBackground = true, Name = "PadAtlas " + file }.Start();
                }
            }
        }

        /// <summary>The device's USB vendor or product ID, which the kernel gives as four hex digits.</summary>
        static string? Id(int n, string which)
        {
            try { return File.ReadAllText($"/sys/class/input/js{n}/device/id/{which}").Trim().ToLowerInvariant() is { Length: 4 } id && id != "0000" ? id : null; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        static void Listen(string file, Pad pad)
        {
            try
            {
                using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 8, FileOptions.None);
                try
                {
                    var map = new byte[64];
                    if (ioctl((int)stream.SafeFileHandle.DangerousGetHandle(), GetAxisMap, map) >= 0)
                    {
                        pad.HatX = Array.IndexOf(map, AbsHat0X);
                        pad.HatY = Array.IndexOf(map, AbsHat0Y);
                    }
                }
                catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException) { }

                var ev = new byte[8];
                while (true)
                {
                    stream.ReadExactly(ev);
                    var value = BitConverter.ToInt16(ev, 4);
                    int type = ev[6] & 0x7F, number = ev[7];        // the top bit only marks the values sent on opening
                    if (type == 1 && number < pad.Buttons.Length) { pad.Buttons[number] = value != 0; pad.ButtonCount = Math.Max(pad.ButtonCount, number + 1); }
                    else if (type == 2 && number < pad.Axes.Length) { pad.Axes[number] = Math.Clamp(value / 32767.0, -1, 1); pad.AxisCount = Math.Max(pad.AxisCount, number + 1); }
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or EndOfStreamException) { }
            finally { pad.Gone = true; }       // unplugged, or not readable by this user
        }

        public static List<HostPad> Read()
        {
            Scan();
            static int Sign(double v) => v > 0.5 ? 1 : v < -0.5 ? -1 : 0;
            return Pads.Values.Where(p => !p.Gone && p.ButtonCount + p.AxisCount > 0).OrderBy(p => p.Index).Select(p =>
            {
                // The first two axes that aren't the d-pad are the stick
                var stick = Enumerable.Range(0, p.AxisCount).Where(a => a != p.HatX && a != p.HatY).Take(2).Select(a => p.Axes[a]).ToList();
                while (stick.Count < 2) stick.Add(0);
                int[]? hat = p.HatX >= 0 && p.HatY >= 0 ? [Sign(p.Axes[p.HatX]), Sign(p.Axes[p.HatY])] : null;
                return new HostPad(p.Index, p.Name, p.Buttons[..p.ButtonCount], [.. stick], hat, Vendor: p.Vendor, Product: p.Product);
            }).ToList();
        }
    }
}
