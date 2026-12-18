using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PadAtlas.Core;

/// <summary>An error whose message is safe and useful to show to the user.</summary>
public class AppException(string message) : Exception(message);

/// <summary>Where each emulator is installed. Stored per user in %AppData%\PadAtlas\settings.json.</summary>
public partial class Settings
{
    static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    /// <summary>
    /// The version of this file's format, written into it. It goes up when a newer PadAtlas keeps
    /// something an older one would lose; a file without it is version 1.
    /// </summary>
    public const int CurrentVersion = 2;      // 2: Devices
    public int Version { get; set; } = CurrentVersion;

    /// <summary>How many copies of each emulator file are kept before the oldest is deleted.</summary>
    public int BackupsKept { get; set; } = 50;

    /// <summary>Something the user should know about how the settings were read, or null.</summary>
    [JsonIgnore] public string? Note { get; private set; }

    /// <summary>The copy of each emulator in use, by emulator id.</summary>
    public Dictionary<string, string> EmulatorPaths { get; set; } = new();
    /// <summary>Every copy the user has pointed the app at, by emulator id, so they can switch between versions.</summary>
    public Dictionary<string, List<string>> Installs { get; set; } = new();

    /// <summary>Whether a Steam Controller is taken over and shown to Windows as an Xbox controller (VirtualPad.cs). The user's choice.</summary>
    public bool SteamAsXbox { get; set; }

    /// <summary>What a browser must send to use the web host. Made the first time the web host runs.</summary>
    public string? WebKey { get; set; }

    /// <summary>
    /// What the user has said about each of their controllers, by the key the page makes for it:
    /// "vendor:product" from its USB IDs where known, otherwise "name:" and the name it reports,
    /// with "#2", "#3" for a second and third of the same model.
    /// </summary>
    public Dictionary<string, DeviceSettings> Devices { get; set; } = new();

    public const int MaxDevices = 200, MaxDeviceName = 40;

    /// <summary>
    /// Keeps a device's own name, the controller file chosen for it and the keys its controls send.
    /// Empty values are forgotten, and a device with nothing left is removed. Refuses what the page
    /// would never send. Keys left out (null) are kept as they were.
    /// </summary>
    public void SetDevice(string? key, string? name, string? controller, string? seen, Dictionary<string, string>? keys = null)
    {
        key = key?.Trim() ?? "";
        name = name?.Trim() is { Length: > 0 } n ? n : null;
        controller = controller?.Trim() is { Length: > 0 } c ? c : null;
        seen = seen?.Trim() is { Length: > 0 } s ? s : null;
        static bool Bad(string? v, int max) => v is not null && (v.Length > max || v.Any(char.IsControl));
        if (key.Length == 0 || Bad(key, 120) || Bad(controller, 120) || Bad(seen, 120))
            throw new AppException("That device can't be saved.");
        if (Bad(name, MaxDeviceName)) throw new AppException($"A device's name can be up to {MaxDeviceName} letters, on one line.");
        // A control is b0..b63 or a stick direction; a key is the browser's code for it, such as KeyA or ArrowUp
        if (keys is not null && (keys.Count > 68 || keys.Any(k => !ControlName().IsMatch(k.Key) || !KeyCode().IsMatch(k.Value))))
            throw new AppException("Those keys can't be saved.");
        keys ??= Devices.GetValueOrDefault(key)?.Keys;
        if (keys is { Count: 0 }) keys = null;
        if (name is null && controller is null && keys is null) { Devices.Remove(key); return; }
        if (!Devices.ContainsKey(key) && Devices.Count >= MaxDevices) throw new AppException("PadAtlas is already keeping the names of as many devices as it can.");
        Devices[key] = new DeviceSettings { Name = name, Controller = controller, Seen = seen, Keys = keys };
    }

    [System.Text.RegularExpressions.GeneratedRegex("^(b[0-9]{1,2}|up|down|left|right)$")]
    private static partial System.Text.RegularExpressions.Regex ControlName();
    [System.Text.RegularExpressions.GeneratedRegex("^[A-Za-z][A-Za-z0-9]{0,29}$")]
    private static partial System.Text.RegularExpressions.Regex KeyCode();

    public void Use(string id, string dir)
    {
        EmulatorPaths[id] = dir;
        if (!Installs.TryGetValue(id, out var list)) Installs[id] = list = [];
        if (!list.Contains(dir, StringComparer.OrdinalIgnoreCase)) list.Add(dir);
    }

    /// <summary>
    /// PadAtlas's own folder: its settings and the user's config files. PADATLAS_HOME moves it, which
    /// the tests use so that they never touch the real one.
    /// </summary>
    public static string Home => Environment.GetEnvironmentVariable("PADATLAS_HOME") is { Length: > 0 } moved ? moved
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "PadAtlas");

    /// <summary>Lists a copy. It becomes the one in use only when asked, or when the emulator has none.</summary>
    public void Add(string id, string dir, bool use)
    {
        var used = EmulatorPaths.GetValueOrDefault(id);
        Use(id, dir);
        if (!use && used is not null) EmulatorPaths[id] = used;
    }

    /// <summary>
    /// Forgets a copy. If it was the one in use, the first other copy that "works" takes its place,
    /// and with none the emulator has no copy in use.
    /// </summary>
    public void Forget(string id, string dir, Func<string, bool> works)
    {
        if (Installs.TryGetValue(id, out var list)) list.RemoveAll(p => p.Equals(dir, StringComparison.OrdinalIgnoreCase));
        if (!EmulatorPaths.TryGetValue(id, out var used) || !used.Equals(dir, StringComparison.OrdinalIgnoreCase)) return;
        if ((list ?? []).FirstOrDefault(works) is { } next) EmulatorPaths[id] = next;
        else EmulatorPaths.Remove(id);
    }

    static string FilePath => Path.Combine(Home, "settings.json");

    public static Settings Load()
    {
        if (!File.Exists(FilePath)) return new Settings();
        try
        {
            var text = File.ReadAllText(FilePath);
            var s = JsonSerializer.Deserialize<Settings>(text) ?? new Settings();
            // A file without a version is from before versions: version 1, not this one
            using (var doc = JsonDocument.Parse(text)) if (doc.RootElement.ValueKind == JsonValueKind.Object && !doc.RootElement.TryGetProperty(nameof(Version), out _)) s.Version = 1;
            foreach (var (id, dir) in s.EmulatorPaths.ToList()) s.Use(id, dir);     // settings from before installs were listed
            if (s.Version > CurrentVersion)
            {
                // A newer PadAtlas wrote it. What this version understands is used; the rest would be lost on the next save
                var kept = SetAside($"v{s.Version}");
                s.Note = $"Your settings were last saved by a newer PadAtlas. This version uses what it understands of them, and the file as it was is kept as {kept}.";
                Log.Warn($"settings.json is version {s.Version}, newer than this app's {CurrentVersion}; kept as {kept}");
                s.Version = CurrentVersion;
            }
            return s;
        }
        catch (JsonException e)
        {
            // Unreadable settings: start fresh rather than fail to open, but never lose the file
            var kept = SetAside("unreadable");
            Log.Warn($"settings.json couldn't be read; kept as {kept}", e);
            return new Settings { Note = $"Your settings file couldn't be read, so PadAtlas has started without it and your emulators need adding again. The file is kept as {kept}." };
        }
    }

    /// <summary>Copies settings.json beside itself under another name and returns that file.</summary>
    static string SetAside(string why)
    {
        var copy = Path.Combine(Home, $"settings.{why}-{DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture)}.json");
        try { File.Copy(FilePath, copy, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log.Warn("That copy couldn't be made", e); }
        return copy;
    }

    /// <summary>Written whole to another file which then takes the place of the old one, so a crash part-way leaves the old settings.</summary>
    public void Save()
    {
        Directory.CreateDirectory(Home);
        var temp = FilePath + ".tmp";
        Version = CurrentVersion;       // what this app writes is in its own format, whatever it read
        File.WriteAllText(temp, JsonSerializer.Serialize(this, Indented));
        File.Move(temp, FilePath, overwrite: true);
    }
}

/// <summary>One controller as the user knows it.</summary>
public class DeviceSettings
{
    /// <summary>The user's own name for it, shown instead of the one it reports. Null for none.</summary>
    public string? Name { get; set; }
    /// <summary>The name of the controller file chosen for it by hand, or null to choose by its name.</summary>
    public string? Controller { get; set; }
    /// <summary>The name it reported when this was saved, so it is still known when only its name is seen.</summary>
    public string? Seen { get; set; }
    /// <summary>The key each of its controls sends, learnt by pressing: "b0" or "up" to the browser's code
    /// for the key, such as "KeyA". For a controller that reaches emulators as keys, like a Steam
    /// Controller through Steam's desktop layout. Null for none.</summary>
    public Dictionary<string, string>? Keys { get; set; }
}
