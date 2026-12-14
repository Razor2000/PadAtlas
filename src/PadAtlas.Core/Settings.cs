using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PadAtlas.Core;

/// <summary>An error whose message is safe and useful to show to the user.</summary>
public class AppException(string message) : Exception(message);

/// <summary>Where each emulator is installed. Stored per user in %AppData%\PadAtlas\settings.json.</summary>
public class Settings
{
    static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    /// <summary>
    /// The version of this file's format, written into it. It goes up when a newer PadAtlas keeps
    /// something an older one would lose; a file without it is version 1.
    /// </summary>
    public const int CurrentVersion = 1;
    public int Version { get; set; } = CurrentVersion;

    /// <summary>How many copies of each emulator file are kept before the oldest is deleted.</summary>
    public int BackupsKept { get; set; } = 50;

    /// <summary>Something the user should know about how the settings were read, or null.</summary>
    [JsonIgnore] public string? Note { get; private set; }

    /// <summary>The copy of each emulator in use, by emulator id.</summary>
    public Dictionary<string, string> EmulatorPaths { get; set; } = new();
    /// <summary>Every copy the user has pointed the app at, by emulator id, so they can switch between versions.</summary>
    public Dictionary<string, List<string>> Installs { get; set; } = new();

    /// <summary>What a browser must send to use the web host. Made the first time the web host runs.</summary>
    public string? WebKey { get; set; }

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
            var s = JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new Settings();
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
        File.WriteAllText(temp, JsonSerializer.Serialize(this, Indented));
        File.Move(temp, FilePath, overwrite: true);
    }
}
