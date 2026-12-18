using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.Versioning;
using Nefarius.ViGEm.Client;
using Nefarius.ViGEm.Client.Exceptions;
using Nefarius.ViGEm.Client.Targets;
using Nefarius.ViGEm.Client.Targets.Xbox360;

namespace PadAtlas.Core;

/// <summary>What an Xbox 360 controller reports: its buttons as XInput's bits, sticks from -32768 to 32767 (up is positive), triggers from 0 to 255.</summary>
public readonly record struct XboxState(ushort Buttons, short LeftX, short LeftY, short RightX, short RightY, byte LeftTrigger, byte RightTrigger);

/// <summary>
/// Shows a Steam Controller to Windows as an Xbox 360 controller, so an emulator started without
/// Steam gets it as a controller, analog stick and triggers included, in place of the keys it types
/// by itself. Windows only takes a made-up controller from a driver, so this needs the ViGEmBus
/// driver, which the user installs: without it nothing here happens and the controller is the
/// keys it sends, as before. It is the user's choice, kept in the settings (Enabled), and off until
/// they make it. It is also left alone while Steam is running, as Steam then handles
/// the controller itself: the page asks for Steam to be closed, and it starts when Steam has gone.
/// The made-up controller lasts as long as PadAtlas runs.
/// </summary>
public static class VirtualPad
{
    // XInput's bit for each button
    const ushort Up = 0x0001, Down = 0x0002, Left = 0x0004, Right = 0x0008, Start = 0x0010, Back = 0x0020,
                 LeftThumb = 0x0040, RightThumb = 0x0080, LeftShoulder = 0x0100, RightShoulder = 0x0200, Guide = 0x0400,
                 A = 0x1000, B = 0x2000, X = 0x4000, Y = 0x8000;
    // In the order SteamController numbers its buttons. The triggers are analog (below), and an Xbox
    // controller has nothing for the two grips at the back, which are left out.
    static readonly ushort[] Bits = [A, B, X, Y, LeftShoulder, RightShoulder, 0, 0, Back, Start, Guide, 0, 0, LeftThumb, RightThumb];

    /// <summary>
    /// A Steam Controller's state as an Xbox controller's: the stick is the left stick, the right pad
    /// the right stick, the left pad's clicks the d-pad.
    /// </summary>
    public static XboxState Map(bool[] buttons, double[] axes, int[] hat, SteamAnalog analog)
    {
        ushort bits = 0;
        for (var i = 0; i < Bits.Length && i < buttons.Length; i++) if (buttons[i]) bits |= Bits[i];
        if (hat.Length >= 2)
            bits |= (ushort)((hat[0] > 0 ? Right : hat[0] < 0 ? Left : 0) | (hat[1] > 0 ? Down : hat[1] < 0 ? Up : 0));
        static short Axis(double v) => (short)Math.Round(Math.Clamp(v, -1, 1) * 32767);
        static byte Trigger(double v) => (byte)Math.Round(Math.Clamp(v, 0, 1) * 255);
        // A trigger pulled all the way clicks a button of its own: it counts as fully pulled whatever the analog value says
        bool Full(int i) => i < buttons.Length && buttons[i];
        return new XboxState(bits,
            Axis(axes.Length > 0 ? axes[0] : 0), Axis(axes.Length > 1 ? -axes[1] : 0),      // up is negative in PadAtlas, positive in XInput
            Axis(analog.RightX), Axis(analog.RightY),
            Full(6) ? (byte)255 : Trigger(analog.LeftTrigger), Full(7) ? (byte)255 : Trigger(analog.RightTrigger));
    }

    /// <summary>
    /// Where things stand: "nodriver": the ViGEmBus driver isn't installed, so there is no choice to
    /// make. "off": not chosen. "steam": chosen, but Steam is running and has the controller.
    /// "ready": chosen, and waiting for a controller. "on": a Steam Controller is showing as an Xbox
    /// controller. "": not on this system.
    /// </summary>
    public static string Status => !OperatingSystem.IsWindows() ? "" : Windows.Status();

    static volatile bool enabled;
    /// <summary>Whether the user has chosen this. Turning it off gives the controllers back at once.</summary>
    public static bool Enabled
    {
        get => enabled;
        set { enabled = value; if (!value && OperatingSystem.IsWindows()) Windows.DropAll(); }
    }

    /// <summary>Whether the controller on this interface is showing as an Xbox controller now.</summary>
    public static bool Live(string path) => OperatingSystem.IsWindows() && Windows.Live(path);

    /// <summary>The state a Steam Controller just reported. Does nothing unless it is chosen and possible.</summary>
    public static void Feed(string path, bool[] buttons, double[] axes, int[] hat, SteamAnalog analog)
    {
        if (enabled && OperatingSystem.IsWindows()) Windows.Feed(path, Map(buttons, axes, hat, analog));
    }

    /// <summary>The controller on this interface has gone.</summary>
    public static void Drop(string path)
    {
        if (OperatingSystem.IsWindows()) Windows.Drop(path, restore: false);
    }

    [SupportedOSPlatform("windows")]
    static class Windows
    {
        static readonly object Gate = new();
        static readonly ConcurrentDictionary<string, IXbox360Controller> Targets = new(StringComparer.OrdinalIgnoreCase);
        static ViGEmClient? client;
        static long triedClient = long.MinValue;      // when the driver was last looked for
        static volatile bool steam, noDriver;
        static Timer? timer;

        public static bool Live(string path) => Targets.ContainsKey(path);

        public static string Status()
        {
            Watch();
            return !Targets.IsEmpty ? "on" : noDriver ? "nodriver" : !enabled ? "off" : steam ? "steam" : "ready";
        }

        /// <summary>Starts the look every two seconds at whether Steam is running, which also keeps the controllers quiet (Tick).</summary>
        static void Watch()
        {
            if (timer is not null) return;
            lock (Gate)
            {
                if (timer is not null) return;
                steam = SteamRunning();
                Client();
                AppDomain.CurrentDomain.ProcessExit += (_, _) => DropAll();
                timer = new Timer(_ => Tick(), null, 2000, 2000);
            }
        }

        static bool SteamRunning()
        {
            try
            {
                var found = Process.GetProcessesByName("steam");
                foreach (var p in found) p.Dispose();
                return found.Length > 0;
            }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
        }

        /// <summary>The connection to the driver, or null without it. Looked for again every ten seconds, so installing it needs no restart.</summary>
        static ViGEmClient? Client()
        {
            if (client is not null) return client;
            var now = Environment.TickCount64;
            if (triedClient != long.MinValue && now - triedClient < 10_000) return null;
            triedClient = now;
            try { client = new ViGEmClient(); noDriver = false; }
            catch (Exception e) when (e is VigemBusNotFoundException or VigemBusAccessFailedException or VigemBusVersionMismatchException
                                        or VigemAllocFailedException or DllNotFoundException or BadImageFormatException or TypeInitializationException)
            {
                // Said once, not every ten seconds
                if (!noDriver) Log.Info($"Steam Controller as an Xbox controller: the ViGEmBus driver isn't there ({e.GetType().Name}).");
                noDriver = true;
            }
            return client;
        }

        static void Tick()
        {
            try
            {
                Client();      // looked for again, so the page learns the driver has been installed
                steam = SteamRunning();
                if (steam || !enabled) { DropAll(); return; }

                // Said again each time, in case the controller goes back to typing and moving the mouse by
                // itself (after being switched off and on, say): untried on a real one, and harmless to repeat
                foreach (var path in Targets.Keys) SteamController.Quiet(path, true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException) { }
        }

        public static void Feed(string path, XboxState s)
        {
            Watch();
            if (steam || !enabled) return;
            try
            {
                if (!Targets.TryGetValue(path, out var target))
                {
                    lock (Gate)
                    {
                        if (!Targets.TryGetValue(path, out target))
                        {
                            if (Client() is not { } c) return;
                            target = c.CreateXbox360Controller();
                            target.AutoSubmitReport = false;
                            target.Connect();
                            Targets[path] = target;
                            // As a controller it mustn't also type and move the mouse
                            SteamController.Quiet(path, true);
                            Log.Info("A Steam Controller is showing as an Xbox controller.");
                        }
                    }
                }
                target.SetButtonsFull(s.Buttons);
                target.SetAxisValue(Xbox360Axis.LeftThumbX, s.LeftX);
                target.SetAxisValue(Xbox360Axis.LeftThumbY, s.LeftY);
                target.SetAxisValue(Xbox360Axis.RightThumbX, s.RightX);
                target.SetAxisValue(Xbox360Axis.RightThumbY, s.RightY);
                target.SetSliderValue(Xbox360Slider.LeftTrigger, s.LeftTrigger);
                target.SetSliderValue(Xbox360Slider.RightTrigger, s.RightTrigger);
                target.SubmitReport();
            }
            // The driver was removed, or the made-up controller was taken away: back to what it was
            catch (Exception e) when (e is VigemBusNotFoundException or VigemTargetNotPluggedInException or VigemInvalidTargetException
                                        or VigemTargetUninitializedException or VigemAlreadyConnectedException or VigemNoFreeSlotException
                                        or VigemAllocFailedException or System.ComponentModel.Win32Exception or ObjectDisposedException)
            {
                Log.Info($"Steam Controller as an Xbox controller: stopped ({e.GetType().Name}).");
                Drop(path, restore: true);
                lock (Gate) { client?.Dispose(); client = null; triedClient = Environment.TickCount64; }
            }
        }

        /// <summary>Takes the made-up controller away. restore: the real one is still there, and goes back to typing and moving the mouse.</summary>
        public static void Drop(string path, bool restore)
        {
            if (!Targets.TryRemove(path, out var target)) return;
            try { target.Disconnect(); }
            catch (Exception e) when (e is VigemTargetNotPluggedInException or VigemBusNotFoundException or VigemInvalidTargetException
                                        or VigemTargetUninitializedException or System.ComponentModel.Win32Exception or ObjectDisposedException)
            { }
            if (restore) SteamController.Quiet(path, false);
        }

        public static void DropAll() { foreach (var path in Targets.Keys) Drop(path, restore: true); }
    }
}
