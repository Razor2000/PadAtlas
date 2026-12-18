using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;

namespace PadAtlas.Core.Emulators;

/// <summary>
/// One controller port. Device is the port's default input device, where the emulator has one;
/// a control on any other device is written in full. KnownDevices are the device names used by any port.
/// </summary>
public record IniPad(string File, int Port, bool Plugged, string PluggedHint, string Device, Dictionary<string, string> Map, List<string> KnownDevices, string PadIndex = "");

/// <summary>
/// Reads and changes the controller mappings of any emulator that keeps them as "key = value" lines
/// in sections of an ini file. Which file, section and keys comes from the emulator's config file,
/// so this has no knowledge of a particular emulator.
/// </summary>
public static partial class IniEmulator
{
    // A value or device name goes on one line of an ini file, so the only danger is a line break
    [GeneratedRegex(@"^[^\x00-\x1f]{0,300}$")] private static partial Regex ValueRx();
    [GeneratedRegex(@"^[^\x00-\x1f\[\]=]{1,120}$")] private static partial Regex DeviceRx();
    [GeneratedRegex(@"^[0-9]{1,2}$")] private static partial Regex IndexRx();

    public static string? FindExe(EmulatorDef def, string dir) =>
        def.Exe.Select(n => Path.Combine(dir, n)).FirstOrDefault(File.Exists);

    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Versions = new();

    /// <summary>The emulator's version, or "" if unknown: from text in the exe where the config says how, otherwise from the exe's properties.</summary>
    public static string Version(EmulatorDef def, string dir)
    {
        var exe = FindExe(def, dir);
        if (exe is null) return "";
        return Versions.GetOrAdd($"{exe}|{File.GetLastWriteTimeUtc(exe).Ticks}", _ =>
        {
            try
            {
                if (def.Version is { ExeText.Count: > 0 })
                {
                    var text = System.Text.Encoding.Latin1.GetString(File.ReadAllBytes(exe));
                    foreach (var pattern in def.Version.ExeText)
                    {
                        var m = Regex.Match(text, pattern, RegexOptions.None, TimeSpan.FromSeconds(10));
                        if (m.Success) return m.Groups[m.Groups.Count > 1 ? 1 : 0].Value;
                    }
                }
                return FileVersionInfo.GetVersionInfo(exe).ProductVersion ?? "";
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or RegexMatchTimeoutException) { return ""; }
        });
    }

    /// <summary>Fills in a folder from a config file. Either slash can be written; the system's own is used.</summary>
    public static string Expand(string template, string dir)
    {
        var path = template
            .Replace("{dir}", dir)
            .Replace("{appdata}", Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData))
            .Replace("{localappdata}", Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData))
            .Replace("{documents}", Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments))
            .Replace("{home}", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile))
            .Replace("{programfiles}", Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles))
            .Replace("{programdata}", Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData))
            .Replace("{programfilesx86}", Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86))
            .Replace("{systemdrive}", Path.GetPathRoot(Environment.SystemDirectory)?.TrimEnd('\\', '/') ?? "");
        return OperatingSystem.IsWindows() ? path.Replace('/', '\\') : path.Replace('\\', '/');
    }

    /// <summary>Beside the exe when the emulator is in portable mode, otherwise the first of its usual folders that exists.</summary>
    static string ConfigFolder(EmulatorDef def, string dir)
    {
        var portable = def.Portable is { Folder.Length: > 0 } ? Expand(def.Portable.Folder, dir) : null;
        if (portable is not null && def.Portable!.Marker.Length > 0 && File.Exists(Path.Combine(dir, def.Portable.Marker))) return portable;
        var usual = def.ConfigFolders.Select(f => Expand(f, dir)).ToList();
        return usual.FirstOrDefault(Directory.Exists) ?? portable ?? usual[0];
    }

    static TypeDef Type(EmulatorDef def, string? typeId) =>
        def.Types.FirstOrDefault(t => t.Id == typeId) ?? throw new AppException($"{def.Name} has no controller type \"{typeId}\".");

    /// <summary>The section a port's settings are in, with its brackets, or "" for a file that has no sections.</summary>
    static string Section(EmulatorDef def, TypeDef type, int port) =>
        port < 1 || port > type.Ports ? throw new AppException($"{def.Name} has controller ports 1 to {type.Ports}.")
        : string.IsNullOrEmpty(type.Section) ? "" : SectionName($"[{type.Section.Replace("{port}", port.ToString(CultureInfo.InvariantCulture))}]");

    /// <summary>
    /// Every key the config file lets this port use for a control: its key and its "also" keys, and,
    /// where the emulator keeps a key for each kind of device, the key with each kind's ending.
    /// </summary>
    static HashSet<string> Keys(EmulatorDef def, TypeDef type, ControlDef control, int port)
    {
        string At(string key) => KeyAt(key, port);
        string[] suffixes = def.Syntax is { Style: "perDevice" } s ? [s.KeyboardSuffix, s.PadButtonSuffix, s.PadAxisSuffix] : [""];
        return [.. suffixes.Select(s => At(control.Key) + s), .. control.Also.Select(At)];
    }

    /// <summary>
    /// A key from the config file for one port. {port} is the port's number; {portAfter1} is the
    /// number too, but nothing for port 1, for an emulator whose first player's keys have none
    /// (Supermodel's InputPunch and InputPunch2).
    /// </summary>
    public static string KeyAt(string key, int port)
    {
        var n = port.ToString(CultureInfo.InvariantCulture);
        return key.Replace("{portAfter1}", port == 1 ? "" : n).Replace("{port}", n);
    }

    /// <summary>A section's name without spaces inside its brackets: Supermodel writes "[ Global ]".</summary>
    static string SectionName(string line)
    {
        var close = line.IndexOf(']');
        return line.StartsWith('[') && close > 0 ? $"[{line[1..close].Trim()}]" : line;
    }

    /// <summary>Where a comment starts in what follows a line's "=": the first comment mark outside double quotes, or -1.</summary>
    static int CommentAt(string value, string? comment)
    {
        if (string.IsNullOrEmpty(comment)) return -1;
        var quoted = false;
        for (var i = 0; i < value.Length; i++)
        {
            if (value[i] == '"') quoted = !quoted;
            else if (!quoted && string.CompareOrdinal(value, i, comment, 0, comment.Length) == 0) return i;
        }
        return -1;
    }

    /// <summary>A value without the comment that follows it on its line, where the emulator's files have such comments.</summary>
    static string StripComment(string value, string? comment) =>
        CommentAt(value, comment) is var at and >= 0 ? value[..at].TrimEnd() : value;

    /// <summary>The comment that follows a value on its line, with the spaces before it, to put back after a new value.</summary>
    static string CommentOf(string value, string? comment)
    {
        var at = CommentAt(value, comment);
        if (at < 0) return "";
        var from = at;
        while (from > 0 && char.IsWhiteSpace(value[from - 1])) from--;
        return value[from..];
    }

    /// <summary>All "key = value" lines of an ini file, by section name (with its brackets).</summary>
    /// <param name="join">For an emulator that gives a control one line for each of its inputs: what goes between the lines' values, read as one.</param>
    static Dictionary<string, Dictionary<string, string>> ReadIni(string file, string? join = null)
    {
        // Lines before any section, or all of a file that has none, are under ""
        var all = new Dictionary<string, Dictionary<string, string>> { [""] = [] };
        if (!File.Exists(file)) return all;
        var current = all[""];
        foreach (var raw in File.ReadAllLines(file))
        {
            var line = raw.Trim();
            if (line.StartsWith('[')) { all[SectionName(line)] = current = []; continue; }
            var eq = line.IndexOf('=');
            if (eq <= 0) continue;
            var (key, value) = (line[..eq].Trim(), line[(eq + 1)..].Trim());
            current[key] = join is not null && current.TryGetValue(key, out var before) ? before + join + value : value;
        }
        return all;
    }

    public static IniPad Read(EmulatorDef def, string? typeId, string dir, int port)
    {
        var type = Type(def, typeId);
        var section = Section(def, type, port);
        var folder = ConfigFolder(def, dir);
        var file = Path.Combine(folder, type.File!);
        var ini = ReadIni(file, def.Syntax is { Repeat: true } rep ? rep.Or : null);
        var found = ini.GetValueOrDefault(section) ?? [];
        // Only the keys the config file names are passed on: a settings file can hold a great deal else
        var wanted = type.Controls.SelectMany(c => Keys(def, type, c, port)).ToHashSet();
        var map = found.Where(kv => wanted.Contains(kv.Key)).ToDictionary(kv => kv.Key, kv => StripComment(kv.Value, def.Syntax?.Comment));
        var device = type.DeviceKey is null ? null : found.GetValueOrDefault(type.DeviceKey);

        // Some emulators only use a port once a controller is plugged into it, which is a setting of its own
        var plugged = true;
        if (type.Plugged is { } p)
        {
            var key = p.Key.Replace("{port0}", (port - 1).ToString(CultureInfo.InvariantCulture)).Replace("{port}", port.ToString(CultureInfo.InvariantCulture));
            // The setting can be in a section of the port's own, as a Wii Remote's is in Dolphin
            var value = ReadIni(Path.Combine(folder, p.File)).GetValueOrDefault($"[{p.Section.Replace("{port}", port.ToString(CultureInfo.InvariantCulture))}]")?.GetValueOrDefault(key)
                        ?? p.Default.ElementAtOrDefault(port - 1) ?? p.Unplugged;
            plugged = value != p.Unplugged;
        }

        var sections = Enumerable.Range(1, type.Ports).Select(n => Section(def, type, n)).ToHashSet();
        var known = type.DeviceKey is null ? [] : ini.Where(s => sections.Contains(s.Key))
            .Select(s => s.Value.GetValueOrDefault(type.DeviceKey) ?? "").Where(d => d.Length > 0).Distinct().ToList();
        var index = type.PadIndex is null ? "" : found.GetValueOrDefault(type.PadIndex.Replace("{port}", port.ToString(CultureInfo.InvariantCulture)))?.Trim('"') ?? "";
        return new IniPad(file, port, plugged, type.Plugged?.Hint.Replace("{port}", port.ToString(CultureInfo.InvariantCulture)) ?? "", device ?? "", map, known, index);
    }

    /// <summary>
    /// Sets one control, keeping a backup of the file. If the port has no default device yet,
    /// <paramref name="device"/> becomes it. Returns the backup folder.
    /// </summary>
    public static string Write(EmulatorDef def, string? typeId, string dir, int port, string key, string value, string? device = null)
    {
        var type = Type(def, typeId);
        var section = Section(def, type, port);
        var control = type.Controls.FirstOrDefault(c => Keys(def, type, c, port).Contains(key));      // only the keys the config lists can be written
        if (control is null || !ValueRx().IsMatch(value) || (device is not null && !DeviceRx().IsMatch(device)))
            throw new AppException("That mapping isn't valid.");
        RefuseIfRunning(def);

        var file = Path.Combine(ConfigFolder(def, dir), type.File!);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var backup = Path.Combine(Path.GetDirectoryName(file)!, Backups.Folder);
        Backups.Take(file, backup);

        var (lines, ending) = ReadLines(file);
        if (device is not null && type.DeviceKey is not null && Read(def, typeId, dir, port).Device.Length == 0)
            SetLine(lines, section, type.DeviceKey, device, first: true);
        var also = key == KeyAt(control.Key, port) ? control.Also.Select(k => KeyAt(k, port)) : [];
        foreach (var k in new[] { key }.Concat(also)) SetLine(lines, section, k, value, first: false, def.Syntax?.Comment, def.Syntax is { Repeat: true } rep ? rep.Or : null);
        WriteLines(file, lines, ending);
        return backup;
    }

    /// <summary>One line to set by <see cref="WriteMany"/>: a control's key, the port's device key, or its controller number.</summary>
    public record Change(int Port, string Key, string Value);
    public const int MaxChanges = 400;

    /// <summary>
    /// Sets several lines in one go, with one backup: what waited for Update. A line can be one of a
    /// control's keys (and its "also" keys follow), the port's "deviceKey", or its "padIndex" (a
    /// controller's number from 0). Every change is checked before the file is touched. Returns the
    /// backup folder.
    /// </summary>
    public static string WriteMany(EmulatorDef def, string? typeId, string dir, IReadOnlyList<Change> changes)
    {
        var type = Type(def, typeId);
        if (changes.Count is 0 or > MaxChanges) throw new AppException("There is nothing to write.");
        var lines = new List<(string Section, string Key, string Value)>();
        foreach (var c in changes)
        {
            var section = Section(def, type, c.Port);
            string At(string key) => KeyAt(key, c.Port);
            var control = type.Controls.FirstOrDefault(x => Keys(def, type, x, c.Port).Contains(c.Key));
            if (control is not null && ValueRx().IsMatch(c.Value))
            {
                lines.Add((section, c.Key, c.Value));
                if (c.Key == At(control.Key)) lines.AddRange(control.Also.Select(k => (section, At(k), c.Value)));
            }
            else if (type.DeviceKey is not null && c.Key == type.DeviceKey && DeviceRx().IsMatch(c.Value)) lines.Add((section, c.Key, c.Value));
            else if (type.PadIndex is not null && c.Key == At(type.PadIndex) && IndexRx().IsMatch(c.Value)) lines.Add((section, c.Key, (def.Syntax?.Quote ?? "{input}").Replace("{input}", c.Value)));
            else throw new AppException("That mapping isn't valid.");
        }
        RefuseIfRunning(def);

        var file = Path.Combine(ConfigFolder(def, dir), type.File!);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var backup = Path.Combine(Path.GetDirectoryName(file)!, Backups.Folder);
        Backups.Take(file, backup);
        var (all, ending) = ReadLines(file);
        foreach (var (section, key, value) in lines) SetLine(all, section, key, value, first: key == type.DeviceKey, def.Syntax?.Comment, key != type.DeviceKey && def.Syntax is { Repeat: true } rep ? rep.Or : null);
        WriteLines(file, all, ending);
        return backup;
    }

    /// <summary>An emulator overwrites its settings when it exits, so nothing of its is changed while it runs.</summary>
    public static void RefuseIfRunning(EmulatorDef def)
    {
        var process = def.Process ?? Path.GetFileNameWithoutExtension(def.Exe[0]);
        if (Process.GetProcessesByName(process).Length > 0)
            throw new AppException($"{def.Name} is running. Close it first, because it overwrites its settings when it exits.");
    }

    /// <summary>
    /// The copies kept of this emulator's settings files, newest first, each with the folder it is in.
    /// Only copies of the files the config names are listed, so only those can be put back.
    /// </summary>
    public static List<(string Folder, BackupInfo Copy)> CopiesKept(EmulatorDef def, string dir)
    {
        var files = def.Types.Where(t => t.File is not null).Select(t => Path.Combine(ConfigFolder(def, dir), t.File!)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        return [.. files.Select(f => Path.Combine(Path.GetDirectoryName(f)!, Backups.Folder)).Distinct(StringComparer.OrdinalIgnoreCase)
            .SelectMany(folder => Backups.List(folder, (name, ext) => files.FirstOrDefault(f =>
                    Path.GetFileName(f).Equals(name + ext, StringComparison.OrdinalIgnoreCase) && Path.Combine(Path.GetDirectoryName(f)!, Backups.Folder).Equals(folder, StringComparison.OrdinalIgnoreCase)))
                .Select(copy => (folder, copy)))
            .OrderByDescending(b => b.copy.When)];
    }

    /// <summary>
    /// A settings file's lines and the line ending it uses, so that it is written back with the same
    /// one: RetroArch ends its lines the Unix way on Windows too, and a change to one control was
    /// changing every line of its file.
    /// </summary>
    internal static (List<string> Lines, string Ending) ReadLines(string file)
    {
        if (!File.Exists(file)) return ([], Environment.NewLine);
        var text = File.ReadAllText(file);
        var ending = text.Contains("\r\n") ? "\r\n" : text.Contains('\n') ? "\n" : Environment.NewLine;
        var lines = text.Split('\n').Select(l => l.TrimEnd('\r')).ToList();
        if (lines[^1].Length == 0) lines.RemoveAt(lines.Count - 1);      // what follows the last line's ending
        return (lines, ending);
    }

    /// <summary>Writes the lines with the file's own line ending, and with the mark at its start (a BOM) if it had one, as PPSSPP's files do.</summary>
    internal static void WriteLines(string file, List<string> lines, string ending)
    {
        var bom = false;
        if (File.Exists(file))
        {
            using var s = File.OpenRead(file);
            bom = s.ReadByte() == 0xEF && s.ReadByte() == 0xBB && s.ReadByte() == 0xBF;
        }
        File.WriteAllText(file, string.Concat(lines.Select(l => l + ending)), new System.Text.UTF8Encoding(bom));
    }

    static void SetLine(List<string> lines, string section, string key, string value, bool first, string? comment = null, string? split = null)
    {
        var start = section.Length == 0 ? -1 : lines.FindIndex(l => SectionName(l.Trim()) == section);      // -1: the part before any section
        if (start < 0 && section.Length > 0) { lines.Add(section); start = lines.Count - 1; }
        var end = lines.FindIndex(start + 1, l => l.TrimStart().StartsWith('['));
        if (end < 0) end = lines.Count;
        bool Is(int i) { var eq = lines[i].IndexOf('='); return eq > 0 && lines[i][..eq].Trim() == key; }
        if (split is not null)
        {
            // One line for each input: the old lines go, and the new ones take the place of the first of them.
            // A control with nothing has no line at all.
            var at = -1;
            for (var i = end - 1; i > start; i--) if (Is(i)) { lines.RemoveAt(i); end--; at = i; }
            if (at < 0) { at = end; while (at > start + 1 && lines[at - 1].Trim().Length == 0) at--; }
            lines.InsertRange(at, value.Split(split.Trim()).Select(v => v.Trim()).Where(v => v.Length > 0).Select(v => $"{key} = {v}"));
            return;
        }
        var text = $"{key} = {value}";
        for (var i = start + 1; i < end; i++)
        {
            var eq = lines[i].IndexOf('=');
            if (eq > 0 && lines[i][..eq].Trim() == key) { lines[i] = text + CommentOf(lines[i][(eq + 1)..], comment); return; }
        }
        // The device leads its section; everything else goes at the end of it, before any blank lines
        while (!first && end > start + 1 && lines[end - 1].Trim().Length == 0) end--;
        lines.Insert(first ? start + 1 : end, text);
    }
}
