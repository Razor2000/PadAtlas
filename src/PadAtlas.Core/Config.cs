using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace PadAtlas.Core;

// Everything that describes a controller or an emulator lives in the config folder as JSON, so a new
// one can be added without changing code. See config\README.md for what each property means.

/// <summary>The left-hand side: a physical controller, matched by the name it reports.</summary>
public class ControllerDef
{
    /// <summary>The schema an editor checks the file against. Not used by the app.</summary>
    [JsonPropertyName("$schema")] public string? Schema { get; set; }
    /// <summary>The version of the file format, so a later change can tell old files from new.</summary>
    public int FormatVersion { get; set; } = Config.FormatVersion;
    public string Name { get; set; } = "";
    /// <summary>Text to look for in the device's name, ignoring case. "*" matches anything.</summary>
    public List<string> Match { get; set; } = [];
    public int Buttons { get; set; } = 12;
    /// <summary>Where each control is drawn, in percent of the board: "stick", or a button number from 1.</summary>
    public Dictionary<string, double[]> Layout { get; set; } = new();
    /// <summary>What is printed on a button, by button number from 1, if not its number.</summary>
    public Dictionary<string, string> Labels { get; set; } = new();
    /// <summary>
    /// What each button is for, by the names in <see cref="Config.Roles"/>: a button number from 1,
    /// or "stick" for "dpad". Linking the controller to a player fills that player's controls from
    /// these and an emulator type's "defaults".
    /// </summary>
    public Dictionary<string, JsonElement> Roles { get; set; } = new();
    /// <summary>"stick" for an arcade stick and its buttons, whose buttons are laid out in rows; a game controller otherwise. An emulator type can fill the two differently ("stickDefaults").</summary>
    public string? Form { get; set; }
}

public class VersionDef
{
    /// <summary>Patterns searched for in the exe's text; the first group of the first match is the version.</summary>
    public List<string> ExeText { get; set; } = [];
}

public class PortableDef
{
    public string Marker { get; set; } = "";
    public string Folder { get; set; } = "";
}

/// <summary>How an emulator with the "ini" adapter writes an input in its settings file.</summary>
public class SyntaxDef
{
    public string Or { get; set; } = " | ";
    public string Quote { get; set; } = "{input}";
    public string OnOtherDevice { get; set; } = "{device}:{input}";
    public string PadDevice { get; set; } = "{name}";
    public string KeyboardDevice { get; set; } = "";
    public string MouseDevice { get; set; } = "";
    public string PadButton { get; set; } = "";
    /// <summary>
    /// For an emulator that names a controller's buttons by what they are, as SDL does: its name for
    /// each role in <see cref="Config.Roles"/> ("south": "FaceSouth"), a d-pad direction as "dpad:up".
    /// </summary>
    public Dictionary<string, string> PadNames { get; set; } = new();
    public Dictionary<string, string> PadStick { get; set; } = new();
    public string MouseButton { get; set; } = "";
    public string MouseOther { get; set; } = "";
    // "perDevice" style: each kind of device has a key of its own for a control (RetroArch), where the
    // default "expression" style puts every input for a control in one value (Dolphin)
    public string Style { get; set; } = "expression";
    public string None { get; set; } = "";
    public string KeyboardSuffix { get; set; } = "";
    public string PadButtonSuffix { get; set; } = "";
    public string PadAxisSuffix { get; set; } = "";
    public Dictionary<string, string> PadHat { get; set; } = new();
    // "expression" style, for an emulator that puts the device in every input and one pair of quotes round the lot (Supermodel)
    /// <summary>What goes round the whole value, with {value} for it: "\"{value}\"".</summary>
    public string Wrap { get; set; } = "{value}";
    /// <summary>What starts a comment after a value on its line, such as ";". The comment is kept when the value changes.</summary>
    public string Comment { get; set; } = "";
    /// <summary>Whether every input names its device, with "onOtherDevice", there being no device of the port's own.</summary>
    public bool DeviceAlways { get; set; }
    /// <summary>Whether a control has one line for each of its inputs, the same key repeated, and no line when it has none (PCSX2, DuckStation). PadAtlas passes them as one value joined with "or".</summary>
    public bool Repeat { get; set; }
    /// <summary>The mouse buttons by name, in the order left, right, middle, 4, 5, where they aren't numbered ("mouseButton").</summary>
    public List<string> MouseButtons { get; set; } = [];
    /// <summary>A controller's buttons by name, in their own order from the first, where they aren't numbered in a way "padButton" can write (PPSSPP's 188, 189…).</summary>
    public List<string> PadButtons { get; set; } = [];
    /// <summary>
    /// What differs for a controller numbered the standard way (an Xbox controller), for an emulator that
    /// reads those another way and so names their device and buttons differently (PPSSPP, through XInput).
    /// </summary>
    public PadSyntaxDef? StandardPad { get; set; }
}

/// <summary>The parts of <see cref="SyntaxDef"/> that are about a controller. One left out is as the syntax itself has it.</summary>
public class PadSyntaxDef
{
    public string? PadDevice { get; set; }
    public string? PadButton { get; set; }
    public List<string>? PadButtons { get; set; }
    public Dictionary<string, string>? PadNames { get; set; }
    public Dictionary<string, string>? PadStick { get; set; }
    public Dictionary<string, string>? PadHat { get; set; }
}

public class ControlDef
{
    public string Key { get; set; } = "";
    public string Name { get; set; } = "";
    public string Target { get; set; } = "";
    /// <summary>Other keys in the file that always take the same value.</summary>
    public List<string> Also { get; set; } = [];
}

public class PluggedDef
{
    public string File { get; set; } = "";
    public string Section { get; set; } = "";
    public string Key { get; set; } = "";
    public string Unplugged { get; set; } = "0";
    public List<string> Default { get; set; } = [];
    public string Hint { get; set; } = "";
}

/// <summary>One kind of controller an emulator can be set up as.</summary>
public class TypeDef
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Drawing { get; set; } = "";
    // "mame" adapter: which of MAME's inputs the type shows, when a game uses it, and which drawing part each input joins
    public string? Show { get; set; }
    public string? UsedWhen { get; set; }
    public Dictionary<string, string> Targets { get; set; } = new();
    /// <summary>
    /// "mame" adapter: the role (see <see cref="Config.Roles"/>) that drives each of MAME's inputs
    /// when a controller is linked to a player, by the input's name without the player
    /// ("BUTTON1", "START"). "JOYSTICK" stands for its four directions.
    /// </summary>
    public Dictionary<string, string> Defaults { get; set; } = new();
    /// <summary>The same, for a controller whose "form" is "stick", where that differs: a fight stick's rows of punches and kicks.</summary>
    public Dictionary<string, string> StickDefaults { get; set; } = new();
    /// <summary>Whether the type is played with the mouse (a light gun aimed by it), so the players screen lists the mouse.</summary>
    public bool Mouse { get; set; }
    // "ini" adapter: where the settings are and the controls in them
    public string? File { get; set; }
    public string? Section { get; set; }
    public int Ports { get; set; } = 1;
    public string? DeviceKey { get; set; }
    /// <summary>
    /// The key that says which controller a port uses, by its number from 0, such as RetroArch's
    /// input_player{port}_joypad_index. Linking a controller to the port sets it.
    /// </summary>
    public string? PadIndex { get; set; }
    /// <summary>Anything the user should know about this type, shown under the mappings.</summary>
    public string Note { get; set; } = "";
    public PluggedDef? Plugged { get; set; }
    public List<ControlDef> Controls { get; set; } = [];
}

/// <summary>What differs on another operating system. Anything given here replaces the emulator's own value there.</summary>
public class SystemDef
{
    public List<string>? Exe { get; set; }
    public string? Process { get; set; }
    public PortableDef? Portable { get; set; }
    public List<string>? ConfigFolders { get; set; }
    public List<string>? Find { get; set; }
    public SyntaxDef? Syntax { get; set; }
}

/// <summary>The right-hand side: an emulator and the controller types it offers.</summary>
public class EmulatorDef
{
    /// <summary>The schema an editor checks the file against. Not used by the app.</summary>
    [JsonPropertyName("$schema")] public string? Schema { get; set; }
    /// <summary>The version of the file format, so a later change can tell old files from new.</summary>
    public int FormatVersion { get; set; } = Config.FormatVersion;

    /// <summary>Values for Linux and macOS where they differ from the ones here, which are for Windows.</summary>
    public SystemDef? Linux { get; set; }
    public SystemDef? Macos { get; set; }

    /// <summary>Takes on the values for the system the app is running on.</summary>
    public void UseSystem(string system)
    {
        var s = system == "linux" ? Linux : system == "macos" ? Macos : null;
        if (system != "windows") Find = s?.Find ?? [];      // the places to look are Windows ones unless the system gives its own
        if (s is null) return;
        Exe = s.Exe ?? Exe;
        Process = s.Process ?? Process;
        Portable = s.Portable ?? Portable;
        ConfigFolders = s.ConfigFolders ?? ConfigFolders;
        Syntax = s.Syntax ?? Syntax;
    }

    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Adapter { get; set; } = "ini";
    public List<string> Exe { get; set; } = [];
    public string? Process { get; set; }
    public bool PerGame { get; set; }
    public VersionDef? Version { get; set; }
    public PortableDef? Portable { get; set; }
    public List<string> ConfigFolders { get; set; } = [];
    /// <summary>
    /// Folders the emulator is often installed in, looked at when the user asks the app to find
    /// emulators. The same {…} names as configFolders; the last part can have a * in it.
    /// </summary>
    public List<string> Find { get; set; } = [];
    public SyntaxDef? Syntax { get; set; }
    public List<TypeDef> Types { get; set; } = [];
    /// <summary>The emulator's name for each key, by the browser's key code (see keys.json).</summary>
    public Dictionary<string, string> Keys { get; set; } = new();
}

/// <summary>
/// Somewhere that holds many programs, emulators among them: a package manager's folder, or a
/// frontend that brings its own emulators. Looked through when the user asks the app to find emulators.
/// </summary>
public class PlaceDef
{
    /// <summary>What to call it: shown beside an emulator found there.</summary>
    public string Name { get; set; } = "";
    /// <summary>Folders to look in, with the {…} names an emulator's "find" takes, {anydrive} and * for any folder.</summary>
    public List<string> Folders { get; set; } = [];
    /// <summary>How many levels below each folder to look; 0 is the folder itself.</summary>
    public int Depth { get; set; }
}

/// <summary>places.json: the places to look on each system.</summary>
public class PlacesFile
{
    /// <summary>The schema an editor checks the file against. Not used by the app.</summary>
    [JsonPropertyName("$schema")] public string? Schema { get; set; }
    /// <summary>The version of the file format, so a later change can tell old files from new.</summary>
    public int FormatVersion { get; set; } = Config.FormatVersion;
    public List<PlaceDef> Windows { get; set; } = [];
    public List<PlaceDef> Linux { get; set; } = [];
    public List<PlaceDef> Macos { get; set; } = [];
}

/// <summary>
/// The config folder, loaded and checked. Files come from the folder beside the app, then from the
/// user's own folder, which can add files or replace one of the same name. A file with a problem
/// is left out (falling back to the built-in one of that name) and the problem is listed.
/// </summary>
public class Config
{
    /// <summary>The version of the config file format this app reads. A file may say which it was written for.</summary>
    public const int FormatVersion = 1;
    /// <summary>
    /// The names a controller's buttons can have, after SDL's game controller: the four face buttons by
    /// where they sit, the shoulders and triggers, back, start, guide, the stick clicks, and dpad.
    /// </summary>
    public static readonly string[] Roles = ["south", "east", "west", "north", "l1", "r1", "l2", "r2", "back", "start", "guide", "l3", "r3", "dpad"];

    public Dictionary<string, string> Keys { get; private set; } = new();
    public List<ControllerDef> Controllers { get; } = [];
    public List<EmulatorDef> Emulators { get; } = [];
    public Dictionary<string, string> Drawings { get; } = new();
    /// <summary>Where many programs are kept on this system, for finding emulators (places.json).</summary>
    public List<PlaceDef> Places { get; private set; } = [];
    public List<string> Problems { get; } = [];

    /// <summary>"windows", "linux" or "macos". PADATLAS_SYSTEM overrides it, to check another system's values.</summary>
    public static string SystemName => Environment.GetEnvironmentVariable("PADATLAS_SYSTEM") is { Length: > 0 } forced ? forced
        : OperatingSystem.IsLinux() ? "linux" : OperatingSystem.IsMacOS() ? "macos" : "windows";

    public static string AppFolder => Path.Combine(AppContext.BaseDirectory, "config");
    public static string UserFolder => Path.Combine(Settings.Home, "config");

    static readonly JsonSerializerOptions Json = new()
    {
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    };

    public EmulatorDef Emulator(string? id) =>
        Emulators.FirstOrDefault(e => e.Id == id) ?? throw new AppException("Unknown emulator.");

    /// <summary>Loads the given folders in order (later ones win), or the app's and the user's when none are given.</summary>
    public static Config Load(params string[] folders)
    {
        if (folders.Length == 0) folders = [AppFolder, UserFolder];
        var config = new Config();

        // Every file by its path inside the config folder; the last folder's copy is tried first
        var files = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        foreach (var folder in folders.Where(Directory.Exists))
            foreach (var file in Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories))
            {
                var rel = Path.GetRelativePath(folder, file).Replace('\\', '/');
                if (!files.TryGetValue(rel, out var list)) files[rel] = list = [];
                list.Insert(0, file);
            }
        if (files.Count == 0) config.Problems.Add($"No config files were found in {string.Join(" or ", folders)}.");

        // The first copy of a file that has no problems is used
        void Each(string prefix, string extension, Func<string, string, List<string>> use)
        {
            foreach (var (rel, copies) in files.Where(f => f.Key.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
                                                        && f.Key.EndsWith(extension, StringComparison.OrdinalIgnoreCase)).OrderBy(f => f.Key))
                foreach (var file in copies)
                {
                    List<string> problems;
                    try { problems = use(file, rel); }
                    catch (JsonException e)
                    {
                        var unknown = Regex.Match(e.Message, @"JSON property '([^']+)' could not be mapped");
                        problems = [unknown.Success ? $"has a property \"{unknown.Groups[1].Value}\" that this kind of file doesn't use. Check its spelling."
                                                    : $"isn't valid JSON: {e.Message}"];
                    }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException) { problems = [e.Message]; }
                    if (problems.Count == 0) break;
                    config.Problems.AddRange(problems.Select(p => $"{file}: {p}"));
                }
        }

        Each("keys.json", ".json", (file, _) =>
        {
            config.Keys = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(file), Json) ?? new();
            config.Keys.Remove("$schema");      // for an editor, not a key
            return [];
        });
        Each("places.json", ".json", (file, _) =>
        {
            var all = JsonSerializer.Deserialize<PlacesFile>(File.ReadAllText(file), Json) ?? new();
            var problems = Version(all.FormatVersion);
            foreach (var p in all.Windows.Concat(all.Linux).Concat(all.Macos))
            {
                if (string.IsNullOrWhiteSpace(p.Name)) problems.Add("a place has no \"name\".");
                if (p.Folders.Count == 0 || p.Folders.Any(string.IsNullOrWhiteSpace)) problems.Add($"place \"{p.Name}\": \"folders\" needs at least one folder.");
                if (p.Depth is < 0 or > Finder.MaxDepth) problems.Add($"place \"{p.Name}\": \"depth\" must be from 0 to {Finder.MaxDepth}.");
            }
            if (problems.Count == 0) config.Places = SystemName == "linux" ? all.Linux : SystemName == "macos" ? all.Macos : all.Windows;
            return problems;
        });
        Each("drawings/", ".svg", (file, rel) =>
        {
            var svg = File.ReadAllText(file);
            if (!svg.Contains("<svg")) return ["isn't an SVG drawing."];
            if (Regex.IsMatch(svg, @"<\s*script|\son\w+\s*=|javascript:", RegexOptions.IgnoreCase))
                return ["contains script, which a drawing can't have."];
            config.Drawings[Path.GetFileName(rel)] = svg;
            return [];
        });
        Each("controllers/", ".json", (file, _) =>
        {
            var c = JsonSerializer.Deserialize<ControllerDef>(File.ReadAllText(file), Json) ?? new();
            var problems = Version(c.FormatVersion).Concat(Check(c)).ToList();
            if (problems.Count == 0) config.Controllers.Add(c);
            return problems;
        });
        Each("emulators/", ".json", (file, _) =>
        {
            var e = JsonSerializer.Deserialize<EmulatorDef>(File.ReadAllText(file), Json) ?? new();
            var problems = Version(e.FormatVersion).Concat(Check(e.Linux, "linux")).Concat(Check(e.Macos, "macos")).ToList();
            e.UseSystem(SystemName);
            problems.AddRange(config.Check(e));
            if (problems.Count == 0) config.Emulators.Add(e);
            return problems;
        });
        return config;
    }

    static List<string> Version(int formatVersion) => formatVersion == FormatVersion ? []
        : [$"\"formatVersion\" is {formatVersion}, but this version of PadAtlas reads version {FormatVersion}. A newer PadAtlas may be needed."];

    static bool IsPattern(string? pattern)
    {
        if (string.IsNullOrEmpty(pattern)) return false;
        try { _ = new Regex(pattern); return true; }
        catch (ArgumentException) { return false; }
    }

    static List<string> Check(ControllerDef c)
    {
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(c.Name)) problems.Add("\"name\" is missing.");
        if (c.Match.Count == 0 || c.Match.Any(string.IsNullOrWhiteSpace)) problems.Add("\"match\" needs at least one piece of the controller's name, or \"*\".");
        if (c.Buttons is < 1 or > 64) problems.Add("\"buttons\" must be from 1 to 64.");
        foreach (var (key, at) in c.Layout)
        {
            if (key != "stick" && !(int.TryParse(key, out var n) && n >= 1 && n <= c.Buttons))
                problems.Add($"\"layout\" has \"{key}\", which isn't \"stick\" or a button number from 1 to {c.Buttons}.");
            if (at.Length != 2 || at.Any(v => v is < 0 or > 100))
                problems.Add($"\"layout\" \"{key}\" must be [x, y], each from 0 to 100.");
        }
        foreach (var key in c.Labels.Keys.Where(k => !(int.TryParse(k, out var n) && n >= 1 && n <= c.Buttons)))
            problems.Add($"\"labels\" has \"{key}\", which isn't a button number from 1 to {c.Buttons}.");
        if (c.Form is not (null or "stick")) problems.Add("\"form\" can only be \"stick\".");
        foreach (var (role, at) in c.Roles)
        {
            if (!Roles.Contains(role)) problems.Add($"\"roles\" has \"{role}\", which isn't one of: {string.Join(", ", Roles)}.");
            else if (role == "dpad" ? !(at.ValueKind == JsonValueKind.String && at.GetString() == "stick")
                     : !(at.ValueKind == JsonValueKind.Number && at.TryGetInt32(out var n) && n >= 1 && n <= c.Buttons))
                problems.Add(role == "dpad" ? "\"roles\" \"dpad\" can only be \"stick\"." : $"\"roles\" \"{role}\" must be a button number from 1 to {c.Buttons}.");
        }
        return problems;
    }

    static bool IsFileName(string name) => name.Length > 0 && name == Path.GetFileName(name) && name.IndexOfAny(['/', '\\']) < 0;

    static List<string> Check(SystemDef? s, string system)
    {
        var problems = new List<string>();
        if (s?.Exe is { } exe && (exe.Count == 0 || !exe.All(IsFileName))) problems.Add($"\"{system}\": \"exe\" needs the program's file name.");
        if (s?.ConfigFolders is { Count: 0 }) problems.Add($"\"{system}\": \"configFolders\" is empty.");
        if (s?.Find is { } find && find.Any(string.IsNullOrWhiteSpace)) problems.Add($"\"{system}\": \"find\" has an empty entry.");
        return problems;
    }

    List<string> Check(EmulatorDef e)
    {
        var problems = new List<string>();
        if (!Regex.IsMatch(e.Id, "^[a-z][a-z0-9-]{0,30}$")) problems.Add("\"id\" must be a short lower-case name, such as \"dolphin\".");
        if (Emulators.Any(x => x.Id == e.Id)) problems.Add($"another emulator file already has the id \"{e.Id}\".");
        if (string.IsNullOrWhiteSpace(e.Name)) problems.Add("\"name\" is missing.");
        if (e.Adapter is not ("mame" or "ini")) problems.Add("\"adapter\" must be \"ini\" or \"mame\".");
        if (e.Adapter == "mame" && e.Id != "mame") problems.Add("the \"mame\" adapter is only for the emulator with the id \"mame\".");
        if (e.Exe.Count == 0 || !e.Exe.All(IsFileName)) problems.Add("\"exe\" needs the program's file name, such as [\"Dolphin.exe\"].");
        if (e.Find.Any(string.IsNullOrWhiteSpace)) problems.Add("\"find\" has an empty entry.");
        foreach (var p in e.Version?.ExeText ?? []) if (!IsPattern(p)) problems.Add($"\"version\" pattern \"{p}\" isn't a valid pattern.");
        foreach (var code in e.Keys.Keys.Where(k => !Keys.ContainsKey(k))) problems.Add($"\"keys\" has \"{code}\", which isn't in keys.json.");
        if (e.Types.Count == 0) problems.Add("\"types\" needs at least one controller type.");
        if (e.Adapter == "ini")
        {
            if (e.Syntax is null) problems.Add("\"syntax\" is missing: it says how this emulator writes a button, a key and a device.");
            if (e.Portable is null && e.ConfigFolders.Count == 0) problems.Add("\"configFolders\" or \"portable\" is needed, to find the settings file.");
            if (e.Syntax is { PadNames: var names })
            {
                foreach (var (role, name) in names)
                {
                    if (!(Roles.Contains(role) && role != "dpad") && !Regex.IsMatch(role, "^dpad:(up|down|left|right)$"))
                        problems.Add($"\"syntax\" \"padNames\" has \"{role}\", which isn't one of: {string.Join(", ", Roles.Where(r => r != "dpad"))}, dpad:up, dpad:down, dpad:left, dpad:right.");
                    else if (!Regex.IsMatch(name, @"^[^\x00-\x1f]{1,60}$")) problems.Add($"\"syntax\" \"padNames\" \"{role}\" needs the emulator's name for that button.");
                }
                foreach (var twice in names.GroupBy(n => n.Value).Where(g => g.Count() > 1))
                    problems.Add($"\"syntax\" \"padNames\" gives the name \"{twice.Key}\" to both {string.Join(" and ", twice.Select(n => n.Key))}.");
            }
        }

        foreach (var t in e.Types)
        {
            var where = $"type \"{t.Id}\"";
            if (!Regex.IsMatch(t.Id, "^[a-z][a-z0-9-]{0,30}$") || t.Id == "game") problems.Add($"{where}: \"id\" must be a short lower-case name (and not \"game\").");
            if (e.Types.Count(x => x.Id == t.Id) > 1) problems.Add($"{where}: two types have this id.");
            if (string.IsNullOrWhiteSpace(t.Name)) problems.Add($"{where}: \"name\" is missing.");
            if (!Drawings.TryGetValue(t.Drawing, out var svg)) { problems.Add($"{where}: drawing \"{t.Drawing}\" isn't in the drawings folder."); svg = ""; }
            var drawn = Regex.Matches(svg, "data-c=\"([^\"]+)\"").Select(m => m.Groups[1].Value).ToHashSet();

            if (e.Adapter == "mame")
            {
                if (!IsPattern(t.Show)) problems.Add($"{where}: \"show\" must be a pattern for the MAME inputs this type shows.");
                if (t.UsedWhen is not null && !IsPattern(t.UsedWhen)) problems.Add($"{where}: \"usedWhen\" isn't a valid pattern.");
                foreach (var (target, pattern) in t.Targets)
                {
                    if (!IsPattern(pattern)) problems.Add($"{where}: target \"{target}\" isn't a valid pattern.");
                    if (!drawn.Contains(target)) problems.Add($"{where}: target \"{target}\" has no data-c=\"{target}\" in {t.Drawing}.");
                }
            }
            else
            {
                if (string.IsNullOrWhiteSpace(t.File) || t.File != Path.GetFileName(t.File)) problems.Add($"{where}: \"file\" needs the settings file's name.");
                if (t.Ports is < 1 or > 8) problems.Add($"{where}: \"ports\" must be from 1 to 8.");
                if (t.Ports > 1 && t.Section?.Contains("{port}") != true && !t.Controls.All(c => c.Key.Contains("{port}") || c.Key.Contains("{portAfter1}")))
                    problems.Add($"{where}: with more than one port, \"section\" or every control's \"key\" needs {{port}} in it.");
                if (e.Syntax is { Style: not ("expression" or "perDevice") }) problems.Add("\"syntax\" \"style\" must be \"expression\" or \"perDevice\".");
                if (t.Controls.Count == 0) problems.Add($"{where}: \"controls\" is empty.");
                foreach (var c in t.Controls)
                {
                    if (new[] { c.Key }.Concat(c.Also).Any(k => !Regex.IsMatch(k, @"^[^\x00-\x1f\[\]=]{1,80}$"))) problems.Add($"{where}: control \"{c.Key}\" has a key that can't go in a settings file.");
                    if (string.IsNullOrWhiteSpace(c.Name)) problems.Add($"{where}: control \"{c.Key}\" has no \"name\".");
                    if (!drawn.Contains(c.Target)) problems.Add($"{where}: control \"{c.Key}\" has the target \"{c.Target}\", but {t.Drawing} has no data-c=\"{c.Target}\".");
                }
                if (t.Controls.GroupBy(c => c.Key).Any(g => g.Count() > 1)) problems.Add($"{where}: two controls have the same \"key\".");
                if (t.PadIndex is not null && (!t.PadIndex.Contains("{port}") || !Regex.IsMatch(t.PadIndex, @"^[^\x00-\x1f\[\]=]{1,80}$")))
                    problems.Add($"{where}: \"padIndex\" needs {{port}} in it, such as input_player{{port}}_joypad_index.");
            }

            // "defaults": which role drives each control. MAME's are by input name (BUTTON1, JOYSTICK
            // for the stick's four directions; an analog input, a wheel or a pedal, takes the stick or a
            // trigger as "axis:x", "axis:rt"); another emulator's by control key, a direction as "dpad:up".
            // "stickDefaults": the same, for an arcade stick (a controller whose "form" is "stick")
            foreach (var (input, role) in t.Defaults.Concat(t.StickDefaults))
            {
                if (e.Adapter == "mame")
                {
                    // "PEDAL+": the button that presses an analog input, where a controller has no trigger for it
                    var name = input.EndsWith('+') ? input[..^1] : input;
                    if (!Regex.IsMatch(name, "^[A-Z][A-Z0-9_]{0,39}$")) problems.Add($"{where}: \"defaults\" has \"{input}\", which isn't a MAME input's name, such as BUTTON1.");
                    else if (name != "JOYSTICK" && IsPattern(t.Show) && !Regex.IsMatch(name, t.Show!)) problems.Add($"{where}: \"defaults\" has \"{input}\", which this type doesn't show.");
                }
                else if (!t.Controls.Any(c => c.Key == input)) problems.Add($"{where}: \"defaults\" has \"{input}\", which isn't one of this type's controls.");
                var dir = e.Adapter != "mame" ? Regex.Match(role, "^dpad:(up|down|left|right)$") : Regex.Match(role, "^axis:(x|y|rt|lt)$");
                if (!Roles.Contains(role) && !dir.Success) problems.Add($"{where}: \"defaults\" \"{input}\" is \"{role}\", which isn't one of: {string.Join(", ", Roles)}.");
            }
        }
        return problems;
    }

    /// <summary>
    /// Adds a file to the user's config folder: an emulator or a controller (.json) or a drawing
    /// (.svg), told apart by what is in it. The file is kept only if the config then loads with no
    /// new problem; otherwise the folder is put back as it was and the problem is the error.
    /// Returns the file, and whether it replaced one of the user's own.
    /// </summary>
    public static (string File, bool Replaced) Import(string name, string text)
    {
        name = name.Trim();
        if (!Regex.IsMatch(name, @"^[A-Za-z0-9][A-Za-z0-9 ._-]{0,60}\.(json|svg)$", RegexOptions.IgnoreCase) || name.Contains(".."))
            throw new AppException("A config file's name can have letters, numbers, spaces, dots and dashes, and must end in .json or .svg.");
        if (text.Length is 0 or > 200_000) throw new AppException($"{name} is empty or too big to be a config file.");

        string kind;
        if (name.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)) kind = "drawings";
        else
        {
            try
            {
                using var doc = JsonDocument.Parse(text, new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true });
                bool Has(string property) => doc.RootElement.ValueKind == JsonValueKind.Object
                    && doc.RootElement.EnumerateObject().Any(p => p.Name.Equals(property, StringComparison.OrdinalIgnoreCase));
                kind = Has("adapter") || Has("types") ? "emulators" : Has("match") ? "controllers"
                    : throw new AppException($"{name} isn't an emulator or a controller file: it has no \"types\" and no \"match\".");
            }
            catch (JsonException e) { throw new AppException($"{name} isn't valid JSON: {e.Message}"); }
        }

        var before = Load().Problems;
        var file = Path.Combine(UserFolder, kind, name);
        var old = File.Exists(file) ? File.ReadAllText(file) : null;
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, text);
        var caused = Load().Problems.Except(before).ToList();
        if (caused.Count == 0) return (file, old is not null);

        if (old is null) File.Delete(file); else File.WriteAllText(file, old);
        // A problem names its file by its whole path; the user knows which file they gave
        throw new AppException($"{name} wasn't added. " + string.Join(" ", caused.Select(p => p.StartsWith(file + ": ", StringComparison.OrdinalIgnoreCase) ? "It " + p[(file.Length + 2)..] : p)));
    }

    /// <summary>
    /// Saves a controller's layout as a file in the user's config folder, where it is loaded from
    /// next time and can be copied into the project to share it. Returns the file.
    /// </summary>
    public static string SaveController(string name, int buttons, Dictionary<string, double[]> layout)
    {
        name = name.Trim();
        var c = new ControllerDef { Name = name, Match = [name], Buttons = buttons, Layout = layout };
        if (name.Length > 80 || name.Any(char.IsControl) || Check(c).Count > 0) throw new AppException("That layout can't be saved.");

        var slug = Regex.Replace(name.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
        if (slug.Length == 0) slug = "controller";
        var folder = Path.Combine(UserFolder, "controllers");
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, slug + ".json");

        static string Num(double v) => Math.Round(v, 1).ToString(CultureInfo.InvariantCulture);
        var order = layout.Keys.OrderBy(k => k == "stick" ? 0 : int.Parse(k, CultureInfo.InvariantCulture)).ToList();
        var text = new StringBuilder()
            .AppendLine("{")
            .AppendLine(CultureInfo.InvariantCulture, $"  \"name\": {JsonSerializer.Serialize(name)},")
            .AppendLine(CultureInfo.InvariantCulture, $"  \"match\": [{JsonSerializer.Serialize(name)}],")
            .AppendLine(CultureInfo.InvariantCulture, $"  \"buttons\": {buttons},")
            .AppendLine("  \"layout\": {")
            .AppendLine(string.Join(",\n", order.Select(k => $"    \"{k}\": [{Num(layout[k][0])}, {Num(layout[k][1])}]")))
            .AppendLine("  }")
            .AppendLine("}");
        File.WriteAllText(file, text.ToString().Replace("\r\n", "\n"));
        return file;
    }
}
