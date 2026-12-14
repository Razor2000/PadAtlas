using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.Versioning;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using PadAtlas.Core.Emulators;

namespace PadAtlas.Core;

/// <summary>
/// Looks for emulators on this computer, so the user doesn't have to know where each one is. It only
/// reads folder and file names (and, on Windows, the list of installed programs) and runs nothing.
/// What it finds is offered to the user; nothing is added by looking.
/// </summary>
public static class Finder
{
    /// <summary>
    /// A folder holding an emulator's program. Source is "running", "known" (the emulator's own
    /// "find" list or the PATH), "installed" (Windows' list of installed programs), "place" (a place
    /// in places.json, or a Steam library, named by Via) or "folder" (one the user chose).
    /// </summary>
    public record Found(EmulatorDef Def, string Path, string Source, string? Via = null);

    /// <summary>How far below a folder is looked at most: the folder itself is 0.</summary>
    public const int MaxDepth = 4;
    /// <summary>A search is given up on after this long, with what was found so far.</summary>
    public static TimeSpan MaxTime { get; set; } = TimeSpan.FromSeconds(12);

    static bool Has(EmulatorDef def, string dir) => def.Exe.Any(n => File.Exists(Path.Combine(dir, n)));

    /// <summary>
    /// With no folder: the emulators running now, the places each emulator's config file lists
    /// ("find"), the folders programs are run from (PATH), Windows' installed programs, Steam's
    /// libraries and the places in places.json. With a folder: that folder and the ones inside it,
    /// a few levels down. "Cut" says it took too long and wasn't finished.
    /// </summary>
    public static (List<Found> Found, bool Cut) Scan(IReadOnlyList<EmulatorDef> defs, string? folder = null, IReadOnlyList<PlaceDef>? places = null)
    {
        var found = new List<Found>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var clock = Stopwatch.StartNew();
        void Add(string dir, string source, string? via = null)
        {
            try
            {
                if (!Path.IsPathFullyQualified(dir)) return;
                dir = Path.TrimEndingDirectorySeparator(Path.GetFullPath(dir));
                foreach (var def in defs)
                    if (Has(def, dir) && seen.Add($"{def.Id}|{dir}")) found.Add(new Found(def, dir, source, via));
            }
            catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException or NotSupportedException) { /* not a folder that can be looked in */ }
        }

        if (folder is not null) return (found, Below(folder, MaxDepth, clock, dir => Add(dir, "folder")));

        // The surest first: a folder found twice keeps the first way it was found
        foreach (var def in defs) foreach (var dir in Running(def)) Add(dir, "running");
        foreach (var def in defs) foreach (var template in def.Find) foreach (var dir in Folders(template)) Add(dir, "known");
        foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            Add(dir, "known");
        if (OperatingSystem.IsWindows()) foreach (var dir in Installed(defs)) Add(dir, "installed");

        var cut = false;
        foreach (var common in SteamRoots().SelectMany(SteamLibraries).Distinct(StringComparer.OrdinalIgnoreCase))
            cut |= Below(common, 1, clock, dir => Add(dir, "place", "Steam"));
        foreach (var place in places ?? [])
            foreach (var dir in place.Folders.SelectMany(Folders))
                cut |= Below(dir, place.Depth, clock, d => Add(d, "place", place.Name));
        return (found, cut);
    }

    /// <summary>The folders of the copies of an emulator that are running now.</summary>
    static IEnumerable<string> Running(EmulatorDef def)
    {
        var names = def.Process is { Length: > 0 } process ? [process] : def.Exe.Select(n => Path.GetFileNameWithoutExtension(n)).Distinct().ToArray();
        foreach (var name in names)
        {
            Process[] running;
            try { running = Process.GetProcessesByName(name); }
            catch (InvalidOperationException) { continue; }
            foreach (var p in running)
            {
                string? file = null;
                // Another user's program, or one that has just closed, doesn't say where it is
                try { file = p.MainModule?.FileName; }
                catch (Exception e) when (e is Win32Exception or InvalidOperationException or NotSupportedException) { }
                finally { p.Dispose(); }
                if (Path.GetDirectoryName(file) is { Length: > 0 } dir) yield return dir;
            }
        }
    }

    /// <summary>
    /// The folders a template from a config file stands for: its {…} names filled in, {anydrive}
    /// tried as each fixed drive, and a part with * in it matched against the folders that are there.
    /// </summary>
    public static List<string> Folders(string template)
    {
        IEnumerable<string> templates = [template];
        if (template.Contains("{anydrive}"))
        {
            try { templates = DriveInfo.GetDrives().Where(d => d.DriveType == DriveType.Fixed && d.IsReady).Select(d => template.Replace("{anydrive}", d.Name.TrimEnd('\\', '/'))).ToList(); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { templates = []; }
        }
        var all = new List<string>();
        foreach (var t in templates)
        {
            var path = IniEmulator.Expand(t, "");
            var root = Path.GetPathRoot(path);
            if (string.IsNullOrEmpty(root) || !Path.IsPathFullyQualified(path)) continue;
            List<string> at = [root];
            foreach (var part in path[root.Length..].Split(['\\', '/'], StringSplitOptions.RemoveEmptyEntries))
                at = !part.Contains('*') ? [.. at.Select(d => Path.Combine(d, part))] : [.. at.SelectMany(d =>
                {
                    try { return Directory.Exists(d) ? Directory.GetDirectories(d, part) : []; }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return []; }
                })];
            all.AddRange(at);
        }
        return all;
    }

    /// <summary>
    /// Windows' own lists: where each installed program says it is, and the programs registered by
    /// name ("App Paths"). Read from the registry; nothing is written.
    /// </summary>
    [SupportedOSPlatform("windows")]
    static List<string> Installed(IReadOnlyList<EmulatorDef> defs)
    {
        var dirs = new List<string>();
        // "C:\Folder\app.exe",0  or  "C:\Folder\unins000.exe" /SILENT  ->  C:\Folder
        static string? FolderOf(object? value)
        {
            if (value is not string s || s.Length == 0) return null;
            var m = Regex.Match(s, "^\\s*\"([^\"]+)\"|^\\s*([^,]+?\\.(?:exe|ico))", RegexOptions.IgnoreCase);
            if (!m.Success) return null;
            try { return Path.GetDirectoryName(m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value); }
            catch (ArgumentException) { return null; }
        }
        foreach (var hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser })
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
                try
                {
                    using var root = RegistryKey.OpenBaseKey(hive, view);
                    using (var uninstall = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"))
                        foreach (var name in uninstall?.GetSubKeyNames() ?? [])
                        {
                            using var program = uninstall!.OpenSubKey(name);
                            if (program?.GetValue("InstallLocation") is string { Length: > 0 } where) dirs.Add(where.Trim().Trim('"'));
                            if (FolderOf(program?.GetValue("DisplayIcon")) is { Length: > 0 } icon) dirs.Add(icon);
                            if (FolderOf(program?.GetValue("UninstallString")) is { Length: > 0 } remover) dirs.Add(remover);
                        }
                    using var paths = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths");
                    foreach (var exe in defs.SelectMany(d => d.Exe).Distinct(StringComparer.OrdinalIgnoreCase))
                    {
                        using var app = paths?.OpenSubKey(exe);
                        if (FolderOf(app?.GetValue(null)) is { Length: > 0 } dir) dirs.Add(dir);
                    }
                }
                catch (Exception e) when (e is System.Security.SecurityException or IOException or UnauthorizedAccessException) { /* a list that can't be read is passed over */ }
        return dirs;
    }

    /// <summary>Where Steam itself may be installed.</summary>
    static List<string> SteamRoots()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        List<string> roots = OperatingSystem.IsWindows() ? [IniEmulator.Expand("{programfilesx86}\\Steam", "")]
            : OperatingSystem.IsMacOS() ? [Path.Combine(home, "Library", "Application Support", "Steam")]
            : [Path.Combine(home, ".steam", "steam"), Path.Combine(home, ".local", "share", "Steam")];
        if (OperatingSystem.IsWindows())
            try
            {
                using var steam = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam");
                if (steam?.GetValue("SteamPath") is string { Length: > 0 } where) roots.Insert(0, where);
            }
            catch (Exception e) when (e is System.Security.SecurityException or IOException or UnauthorizedAccessException) { }
        return roots;
    }

    /// <summary>
    /// The folders Steam keeps its programs in ("steamapps/common"), given where Steam is: its own,
    /// and one for each other library listed in its libraryfolders.vdf.
    /// </summary>
    public static List<string> SteamLibraries(string steam)
    {
        List<string> libraries = [steam];
        try
        {
            var list = Path.Combine(steam, "steamapps", "libraryfolders.vdf");
            if (File.Exists(list))
                libraries.AddRange(Regex.Matches(File.ReadAllText(list), "\"path\"\\s+\"([^\"]+)\"").Select(m => m.Groups[1].Value.Replace("\\\\", "\\")));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return [.. libraries.Where(Path.IsPathFullyQualified).Select(l => Path.Combine(Path.GetFullPath(l), "steamapps", "common"))
                            .Where(Directory.Exists).Distinct(StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>A folder and the ones inside it, nearest first, so that running out of time loses the deepest. Returns whether it ran out.</summary>
    static bool Below(string root, int depth, Stopwatch clock, Action<string> look)
    {
        // Links to other folders are passed over: they can lead anywhere, including round in a circle
        var inside = new EnumerationOptions { IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint | FileAttributes.System };
        var queue = new Queue<(string Dir, int Depth)>();
        queue.Enqueue((root, 0));
        while (queue.TryDequeue(out var at))
        {
            if (clock.Elapsed > MaxTime) return true;
            look(at.Dir);
            if (at.Depth >= depth) continue;
            // In name order: Linux hands folders back in no order, and what is found should list the same way everywhere
            try { foreach (var sub in Directory.EnumerateDirectories(at.Dir, "*", inside).Order(StringComparer.OrdinalIgnoreCase)) queue.Enqueue((sub, at.Depth + 1)); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
        return false;
    }
}
