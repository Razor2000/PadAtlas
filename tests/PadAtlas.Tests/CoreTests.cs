// Tests for the core, through the same methods the page's requests reach. Run them with
//   dotnet run --project tests/PadAtlas.Tests
// Each test works in a folder of its own under the system's temp folder. Nothing here starts an
// emulator or touches a real emulator's settings.
using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using PadAtlas.Core;
using PadAtlas.Core.Emulators;

namespace PadAtlas.Tests;

public class CoreTests
{
    /// <summary>The repository's config folder, copied beside this program by the build.</summary>
    static readonly string Shipped = Config.AppFolder;

    // ---- The config folder ---------------------------------------------------------------------
    [Test, DisplayName("the shipped config loads with no problems")]
    public void ShippedConfigLoads()
    {
        var c = Config.Load(Shipped);
        Check.Equal(0, c.Problems.Count, string.Join(" | ", c.Problems));
        foreach (var id in new[] { "mame", "dolphin", "retroarch" }) Check.True(c.Emulators.Any(e => e.Id == id), $"emulator {id}");
        Check.True(c.Controllers.Count >= 2, "controllers");
        Check.True(c.Keys.ContainsKey("KeyA") && c.Keys.ContainsKey("Space"), "keys.json names the browser's key codes");
        Check.True(c.Drawings.Count >= 5, "drawings");
    }

    [Test, DisplayName("every control joins a part that its drawing has")]
    public void ControlsJoinDrawingParts()
    {
        var c = Config.Load(Shipped);
        foreach (var e in c.Emulators.Where(e => e.Adapter == "ini"))
            foreach (var type in e.Types)
            {
                var svg = c.Drawings[type.Drawing!];
                foreach (var control in type.Controls)
                    Check.True(Regex.IsMatch(svg, $"data-c=\"{Regex.Escape(control.Target)}\""), $"{e.Id}/{type.Id}: {control.Name} -> {control.Target}");
            }
    }

    [Test, DisplayName("an emulator file's linux block replaces the Windows values")]
    public void LinuxBlockReplacesWindowsValues()
    {
        var before = Environment.GetEnvironmentVariable("PADATLAS_SYSTEM");
        try
        {
            Environment.SetEnvironmentVariable("PADATLAS_SYSTEM", "linux");
            var c = Config.Load(Shipped);
            Check.Equal(0, c.Problems.Count, string.Join(" | ", c.Problems));
            Check.True(c.Emulator("mame").Exe.Contains("mame"), "MAME's program is called mame");
            Check.True(c.Emulator("retroarch").ConfigFolders[0].StartsWith("/opt/retropie", StringComparison.Ordinal), "RetroPie's folder comes first");
            Environment.SetEnvironmentVariable("PADATLAS_SYSTEM", "windows");
            Check.True(Config.Load(Shipped).Emulator("mame").Exe.Contains("mame.exe"), "and mame.exe on Windows");
        }
        finally { Environment.SetEnvironmentVariable("PADATLAS_SYSTEM", before); }
    }

    [Test, DisplayName("a file with a mistake is left out and named, and the rest still load")]
    public void BadFileIsLeftOutAndNamed()
    {
        using var tmp = new Temp();
        Copy(Shipped, tmp.Path);
        var good = File.ReadAllText(Path.Combine(Shipped, "controllers", "picade-player-x.json"));
        File.WriteAllText(Path.Combine(tmp.Path, "controllers", "misspelt.json"), ReplaceFirst(good, "{", "{ \"colour\": \"red\","));
        File.WriteAllText(Path.Combine(tmp.Path, "emulators", "broken.json"), "{ \"id\": \"broken\", ");
        var c = Config.Load(tmp.Path);
        Check.True(c.Problems.Any(p => p.Contains("misspelt.json") && p.Contains("colour")), "the unknown property is named: " + string.Join(" | ", c.Problems));
        Check.True(c.Problems.Any(p => p.Contains("broken.json") && p.Contains("JSON")), "the broken file is named");
        Check.Equal(2, c.Problems.Count, string.Join(" | ", c.Problems));
        Check.True(c.Emulators.Count >= 3 && c.Controllers.Count >= 2, "everything else loaded");
        Check.True(!c.Emulators.Any(e => e.Id == "broken"), "the broken emulator is not offered");
    }

    [Test, DisplayName("a control that points at a missing drawing part is refused")]
    public void MissingDrawingPartIsRefused()
    {
        using var tmp = new Temp();
        Copy(Shipped, tmp.Path);
        var file = Path.Combine(tmp.Path, "emulators", "retroarch.json");
        File.WriteAllText(file, ReplaceFirst(File.ReadAllText(file), "\"target\": \"a\"", "\"target\": \"nosuchpart\""));
        var c = Config.Load(tmp.Path);
        Check.True(c.Problems.Any(p => p.Contains("retroarch.json") && p.Contains("nosuchpart")), string.Join(" | ", c.Problems));
        Check.True(!c.Emulators.Any(e => e.Id == "retroarch"), "so the emulator is left out");
    }

    [Test, DisplayName("a controller's roles and a type's defaults are checked")]
    public void RolesAndDefaultsAreChecked()
    {
        using var tmp = new Temp();
        Copy(Shipped, tmp.Path);
        var pad = Path.Combine(tmp.Path, "controllers", "picade-player-x.json");
        File.WriteAllText(pad, ReplaceFirst(File.ReadAllText(pad), "\"west\": 1", "\"west\": 40, \"punch\": 2"));
        var mame = Path.Combine(tmp.Path, "emulators", "mame.json");
        File.WriteAllText(mame, ReplaceFirst(File.ReadAllText(mame), "\"BUTTON1\": \"west\"", "\"BUTTON1\": \"kick\", \"PEDAL\": \"south\""));
        var c = Config.Load(tmp.Path);
        var all = string.Join(" | ", c.Problems);
        Check.True(c.Problems.Any(p => p.Contains("picade-player-x.json") && p.Contains("\"west\" must be a button number from 1 to 12")), "a button it hasn't got: " + all);
        Check.True(c.Problems.Any(p => p.Contains("picade-player-x.json") && p.Contains("\"punch\", which isn't one of")), "a role that isn't one: " + all);
        Check.True(c.Problems.Any(p => p.Contains("mame.json") && p.Contains("\"BUTTON1\" is \"kick\"")), "a default that isn't a role: " + all);
        Check.True(c.Problems.Any(p => p.Contains("mame.json") && p.Contains("\"PEDAL\", which this type doesn't show")), "an input the type doesn't show: " + all);
        Check.True(Config.Load(Shipped).Problems.Count == 0, "the shipped files are fine");
    }

    [Test, DisplayName("an emulator's names for a controller's buttons are checked")]
    public void PadNamesAreChecked()
    {
        using var tmp = new Temp();
        Copy(Shipped, tmp.Path);
        var file = Path.Combine(tmp.Path, "emulators", "dolphin.json");
        var text = File.ReadAllText(file);
        File.WriteAllText(file, ReplaceFirst(text, "\"padButton\": \"Button {n0}\",",
            "\"padButton\": \"Button {n0}\", \"padNames\": { \"south\": \"FaceSouth\", \"l2\": \"+LeftTrigger\", \"dpad:up\": \"DPadUp\" },"));
        var c = Config.Load(tmp.Path);
        Check.Equal(0, c.Problems.Count, string.Join(" | ", c.Problems));
        Check.Equal("DPadUp", c.Emulator("dolphin").Syntax!.PadNames["dpad:up"]);

        File.WriteAllText(file, ReplaceFirst(text, "\"padButton\": \"Button {n0}\",",
            "\"padButton\": \"Button {n0}\", \"padNames\": { \"bottom\": \"A\", \"dpad\": \"DPad\", \"south\": \"X\", \"west\": \"X\", \"start\": \"\" },"));
        c = Config.Load(tmp.Path);
        var all = string.Join(" | ", c.Problems);
        Check.True(c.Problems.Any(p => p.Contains("\"padNames\" has \"bottom\"")), "a role that isn't one: " + all);
        Check.True(c.Problems.Any(p => p.Contains("\"padNames\" has \"dpad\"")), "the d-pad needs a direction: " + all);
        Check.True(c.Problems.Any(p => p.Contains("gives the name \"X\" to both south and west")), "one name for two buttons: " + all);
        Check.True(c.Problems.Any(p => p.Contains("\"start\" needs the emulator's name")), "an empty name: " + all);
        Check.True(!c.Emulators.Any(e => e.Id == "dolphin"), "so the emulator is left out");
    }

    [Test, DisplayName("a file in a later folder replaces the one of the same name, and a bad one falls back")]
    public void LaterFolderReplacesAndFallsBack()
    {
        using var user = new Temp();
        Directory.CreateDirectory(Path.Combine(user.Path, "controllers"));
        var mine = Path.Combine(user.Path, "controllers", "picade-player-x.json");
        var good = File.ReadAllText(Path.Combine(Shipped, "controllers", "picade-player-x.json"));
        File.WriteAllText(mine, good.Replace("\"name\": \"Picade Player X\"", "\"name\": \"My own layout\""));
        var c = Config.Load(Shipped, user.Path);
        Check.Equal(0, c.Problems.Count, string.Join(" | ", c.Problems));
        Check.True(c.Controllers.Any(x => x.Name == "My own layout") && !c.Controllers.Any(x => x.Name == "Picade Player X"), "the user's copy is used");

        File.WriteAllText(mine, "not json");
        c = Config.Load(Shipped, user.Path);
        Check.Equal(1, c.Problems.Count, string.Join(" | ", c.Problems));
        Check.True(c.Controllers.Any(x => x.Name == "Picade Player X"), "the built-in one is used instead");
    }

    [Test, DisplayName("an empty folder says no files were found")]
    public void EmptyFolderSaysNoFiles()
    {
        using var tmp = new Temp();
        Check.True(Config.Load(tmp.Path).Problems.Any(p => p.Contains("No config files")), "problem listed");
    }

    [Test, DisplayName("forgetting a copy passes its place to the next that works, and the last one leaves none")]
    public void ForgettingACopyPassesItsPlaceOn()
    {
        var s = new Settings();
        s.Use("mame", @"C:\a"); s.Use("mame", @"C:\gone"); s.Use("mame", @"C:\b"); s.Use("mame", @"C:\a");
        s.Forget("mame", @"C:\B", _ => true);
        Check.Equal(@"C:\a", s.EmulatorPaths["mame"]);
        Check.Equal(2, s.Installs["mame"].Count);
        s.Use("mame", @"C:\b");
        s.Forget("mame", @"c:\b", p => p != @"C:\gone");        // the copy in use, named in another case
        Check.Equal(@"C:\a", s.EmulatorPaths["mame"]);
        s.Forget("mame", @"C:\a", p => p != @"C:\gone");
        Check.True(!s.EmulatorPaths.ContainsKey("mame"), "a copy that isn't there any more doesn't take over");
        Check.Equal(1, s.Installs["mame"].Count);
    }

    [Test, DisplayName("adding a copy leaves the one in use alone, unless there is none")]
    public void AddingACopyLeavesTheOneInUse()
    {
        var s = new Settings();
        s.Add("mame", @"C:\a", use: false);
        Check.Equal(@"C:\a", s.EmulatorPaths["mame"]);
        s.Add("mame", @"C:\b", use: false);
        Check.Equal(@"C:\a", s.EmulatorPaths["mame"]);
        Check.Equal(2, s.Installs["mame"].Count);
        s.Add("mame", @"C:\b", use: true);
        Check.Equal(@"C:\b", s.EmulatorPaths["mame"]);
        Check.Equal(2, s.Installs["mame"].Count);
    }

    // ---- Finding emulators: only folder and file names are read ----
    static EmulatorDef Emu(string id, string exe, params string[] find) => new() { Id = id, Name = id, Exe = [exe], Find = [.. find] };
    static void Put(string folder, string exe) { Directory.CreateDirectory(folder); File.WriteAllText(Path.Combine(folder, exe), ""); }

    [Test, DisplayName("looking in a folder finds the emulators in it and a few levels down, and no further")]
    public void ScanFindsEmulatorsToADepth()
    {
        using var tmp = new Temp();
        Put(Path.Combine(tmp.Path, "Dolphin-x64"), "Dolphin.exe");
        Put(Path.Combine(tmp.Path, "1", "2", "3", "4"), "retroarch.exe");
        Put(Path.Combine(tmp.Path, "1", "2", "3", "4", "5"), "mame.exe");
        Put(Path.Combine(tmp.Path, "other"), "notanemulator.exe");
        var (found, cut) = Finder.Scan([Emu("dolphin", "Dolphin.exe"), Emu("retroarch", "retroarch.exe"), Emu("mame", "mame.exe")], tmp.Path);
        Check.Equal("dolphin retroarch", string.Join(" ", found.Select(f => f.Def.Id)));      // the nearest first
        Check.Equal(Path.Combine(tmp.Path, "Dolphin-x64"), found[0].Path);
        Check.True(found.All(f => f.Source == "folder") && !cut, "all from the folder, and it was finished");
    }

    [Test, DisplayName("the places an emulator's config lists are looked at, with * for any folder there")]
    public void ConfigPlacesAreLookedAt()
    {
        using var tmp = new Temp();
        Put(Path.Combine(tmp.Path, "apps", "dolphin-2509"), "Dolphin.exe");
        Put(Path.Combine(tmp.Path, "apps", "other"), "Dolphin.exe");
        Put(Path.Combine(tmp.Path, "exact"), "Dolphin.exe");
        Directory.CreateDirectory(Path.Combine(tmp.Path, "empty"));
        var def = Emu("dolphin", "Dolphin.exe", Path.Combine(tmp.Path, "apps", "dol*"), Path.Combine(tmp.Path, "exact"), Path.Combine(tmp.Path, "empty"), Path.Combine(tmp.Path, "missing", "*"));
        // a real Dolphin on this computer may be found as well, so only the test's own folders are looked at
        var mine = Finder.Scan([def]).Found.Where(f => f.Path.StartsWith(tmp.Path, StringComparison.OrdinalIgnoreCase)).ToList();
        Check.Equal("dolphin-2509 exact", string.Join(" ", mine.Select(f => Path.GetFileName(f.Path))));
        Check.True(mine.All(f => f.Source == "known"), "found as a usual place");
    }

    [Test, DisplayName("a place is looked through to its own depth, and a * can be any part of its folder")]
    public void PlaceDepthAndWildcards()
    {
        using var tmp = new Temp();
        Put(Path.Combine(tmp.Path, "scoop", "apps", "dolphin", "current"), "Dolphin.exe");
        Put(Path.Combine(tmp.Path, "scoop", "apps", "dolphin", "2509"), "Dolphin.exe");           // only "current" is asked for
        Put(Path.Combine(tmp.Path, "RetroBat", "emulators", "retroarch"), "retroarch.exe");
        Put(Path.Combine(tmp.Path, "RetroBat", "emulators", "mame", "deep", "deeper"), "mame.exe");   // below the place's depth
        List<PlaceDef> places =
        [
            new() { Name = "Scoop", Folders = [Path.Combine(tmp.Path, "scoop", "apps", "*", "current")], Depth = 0 },
            new() { Name = "RetroBat", Folders = [Path.Combine(tmp.Path, "RetroBat", "emulators"), Path.Combine(tmp.Path, "nowhere")], Depth = 2 },
        ];
        var mine = Finder.Scan([Emu("dolphin", "Dolphin.exe"), Emu("retroarch", "retroarch.exe"), Emu("mame", "mame.exe")], null, places)
            .Found.Where(f => f.Path.StartsWith(tmp.Path, StringComparison.OrdinalIgnoreCase)).ToList();
        Check.Equal("dolphin in Scoop, retroarch in RetroBat", string.Join(", ", mine.Select(f => $"{f.Def.Id} in {f.Via}")));
        Check.Equal(Path.Combine(tmp.Path, "scoop", "apps", "dolphin", "current"), mine[0].Path);
        Check.True(mine.All(f => f.Source == "place"), "found as a place");
    }

    [Test, DisplayName("{anydrive} tries every fixed drive")]
    public void AnyDriveTriesEveryFixedDrive()
    {
        var drives = DriveInfo.GetDrives().Count(d => d.DriveType == DriveType.Fixed && d.IsReady);
        var folders = Finder.Folders(Path.Combine("{anydrive}", "Emulators"));
        Check.Equal(drives, folders.Count);
        Check.True(folders.All(f => Path.IsPathFullyQualified(f) && Path.GetFileName(f) == "Emulators"), string.Join(" | ", folders));
    }

    [Test, DisplayName("Steam's other libraries are read from its list")]
    public void SteamLibrariesAreRead()
    {
        using var tmp = new Temp();
        var (steam, second, gone) = (Path.Combine(tmp.Path, "Steam"), Path.Combine(tmp.Path, "Games", "SteamLibrary"), Path.Combine(tmp.Path, "unplugged"));
        Put(Path.Combine(steam, "steamapps", "common", "RetroArch"), "retroarch.exe");
        Put(Path.Combine(second, "steamapps", "common", "Other"), "other.exe");
        static string Vdf(string p) => p.Replace("\\", "\\\\");
        File.WriteAllText(Path.Combine(steam, "steamapps", "libraryfolders.vdf"),
            $"\"libraryfolders\"\n{{\n\t\"0\"\n\t{{\n\t\t\"path\"\t\t\"{Vdf(steam)}\"\n\t}}\n\t\"1\"\n\t{{\n\t\t\"path\"\t\t\"{Vdf(second)}\"\n\t}}\n\t\"2\"\n\t{{\n\t\t\"path\"\t\t\"{Vdf(gone)}\"\n\t}}\n}}\n");
        var libraries = Finder.SteamLibraries(steam);
        Check.Equal(2, libraries.Count, string.Join(" | ", libraries));
        Check.Equal(Path.Combine(steam, "steamapps", "common"), libraries[0]);
        Check.Equal(Path.Combine(second, "steamapps", "common"), libraries[1]);
        Check.Equal(0, Finder.SteamLibraries(gone).Count);
    }

    [Test, DisplayName("the shipped places load, for this system")]
    public void ShippedPlacesLoad()
    {
        var c = Config.Load(Shipped);
        Check.True(c.Places.Count > 0 && c.Places.All(p => p.Folders.Count > 0), "places.json gave no places");
        if (Config.SystemName == "windows") Check.True(c.Places.Any(p => p.Name == "Scoop"), "the Windows places");
        else Check.True(c.Places.All(p => p.Folders.All(f => !f.Contains('\\'))), "no Windows folders on " + Config.SystemName);
    }

    [Test, DisplayName("a places file with a mistake is left out and named")]
    public void BadPlacesFileIsLeftOut()
    {
        using var tmp = new Temp();
        File.WriteAllText(Path.Combine(tmp.Path, "places.json"), """{ "windows": [ { "name": "Deep", "folders": ["C:\\x"], "depth": 9 } ] }""");
        var c = Config.Load(tmp.Path);
        Check.True(c.Places.Count == 0 && c.Problems.Any(p => p.Contains("places.json") && p.Contains("depth")), string.Join(" | ", c.Problems));
    }

    // ---- Adding a config file: kept only if the config still loads with no new problem ----
    const string NewEmulator = """
        {
          // a made-up emulator, for the tests
          "id": "testemu", "name": "Test Emu", "adapter": "ini", "exe": ["testemu.exe"], "configFolders": ["{dir}"],
          "syntax": { "padButton": "B{n0}" },
          "types": [ { "id": "pad", "name": "Pad", "drawing": "DRAWING", "file": "pad.ini", "section": "P{port}", "ports": 2,
                       "controls": [ { "key": "A", "name": "A", "target": "a" } ] } ]
        }
        """;

    [Test, DisplayName("an added file goes to its kind's folder and is loaded; a bad one is refused and leaves nothing")]
    public void ImportKeepsGoodFilesAndRefusesBad()
    {
        using var home = new Temp();
        var was = Environment.GetEnvironmentVariable("PADATLAS_HOME");
        Environment.SetEnvironmentVariable("PADATLAS_HOME", home.Path);
        try
        {
            string Refused(string name, string text) { try { Config.Import(name, text); return ""; } catch (AppException e) { return e.Message; } }
            var emulators = Path.Combine(Config.UserFolder, "emulators");

            var (file, replaced) = Config.Import("testemu.json", NewEmulator.Replace("DRAWING", "retropad.svg"));
            Check.Equal(Path.Combine(emulators, "testemu.json"), file);
            Check.True(!replaced && Config.Load().Emulators.Any(e => e.Id == "testemu"), "the new emulator is loaded");
            Check.True(Config.Import("testemu.json", NewEmulator.Replace("DRAWING", "retropad.svg").Replace("Test Emu", "Test Emu 2")).Replaced, "a second time replaces it");

            // its drawing isn't there: refused, and the file that was there before is put back
            var why = Refused("testemu.json", NewEmulator.Replace("DRAWING", "mine.svg"));
            Check.True(why.Contains("testemu.json wasn't added") && why.Contains("mine.svg"), why);
            Check.Equal("Test Emu 2", Config.Load().Emulator("testemu").Name);
            why = Refused("other.json", NewEmulator.Replace("DRAWING", "mine.svg").Replace("testemu", "otheremu"));
            Check.True(why.Contains("wasn't added") && !File.Exists(Path.Combine(emulators, "other.json")), why);

            // with its drawing given first, it is kept
            Config.Import("mine.svg", "<svg viewBox=\"0 0 600 400\"><circle data-c=\"a\" r=\"5\"/></svg>");
            Config.Import("other.json", NewEmulator.Replace("DRAWING", "mine.svg").Replace("testemu", "otheremu"));
            Check.True(File.Exists(Path.Combine(Config.UserFolder, "drawings", "mine.svg")) && Config.Load().Emulators.Any(e => e.Id == "otheremu"), "the emulator and its drawing");

            Check.True(Config.Import("pad.json", """{ "name": "My Pad", "match": ["my pad"], "buttons": 8 }""").File.Contains("controllers"), "a controller file goes with the controllers");
            Check.True(Refused("evil.svg", "<svg><script>alert(1)</script></svg>").Contains("script"), "a drawing with script is refused");
            Check.True(Refused("notes.json", """{ "hello": 1 }""").Contains("isn't an emulator or a controller"), "a file of neither kind");
            Check.True(Refused("broken.json", "{ nope").Contains("isn't valid JSON"), "a file that isn't JSON");
            foreach (var name in new[] { "..\\up.json", "a/b.json", "x.exe", ".json", "" }) Check.True(Refused(name, "{}").Contains("name"), $"the name \"{name}\" is refused");
            Check.Equal(0, Config.Load().Problems.Count, string.Join(" | ", Config.Load().Problems));
        }
        finally { Environment.SetEnvironmentVariable("PADATLAS_HOME", was); }
    }

    [Test, DisplayName("the shipped emulators each say where to look, and not on other systems")]
    public void ShippedEmulatorsSayWhereToLook()
    {
        var c = Config.Load(Config.AppFolder);
        if (Config.SystemName == "windows") Check.True(c.Emulators.All(e => e.Find.Count > 0), "every emulator has a \"find\" list");
        else Check.True(c.Emulators.All(e => e.Find.All(f => !f.Contains('\\'))), "no Windows folders on " + Config.SystemName);
    }

    // ---- An emulator that keeps a line for each kind of device, in a file with no sections (RetroArch) ----
    const string RetroArchCfg = """
        video_driver = "gl"
        input_player1_a = "x"
        input_player1_a_btn = "1"
        input_player1_up_btn = "h0up"
        input_player2_a = "l"
        some_other_setting = "keep me"
        """;

    [Test, DisplayName("perDevice: only the keys the config lists are read, for the port asked for")]
    public void PerDeviceReadsOnlyListedKeys()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("retroarch");
        def.ConfigFolders = ["{dir}"];      // the test's own folder, whichever system's folders the config gives
        File.WriteAllText(Path.Combine(tmp.Path, "retroarch.cfg"), Lines(RetroArchCfg));
        var p1 = IniEmulator.Read(def, "retropad", tmp.Path, 1);
        Check.True(p1.File.StartsWith(tmp.Path, StringComparison.Ordinal), "the file is the one in the folder given: " + p1.File);
        Check.Equal("\"x\"", p1.Map["input_player1_a"]);
        Check.Equal("\"1\"", p1.Map["input_player1_a_btn"]);
        Check.Equal("\"h0up\"", p1.Map["input_player1_up_btn"]);
        Check.Equal(3, p1.Map.Count, string.Join(",", p1.Map.Keys));
        var p2 = IniEmulator.Read(def, "retropad", tmp.Path, 2);
        Check.Equal(1, p2.Map.Count);
        Check.Equal("\"l\"", p2.Map["input_player2_a"]);
    }

    [Test, DisplayName("perDevice: a write changes one line, keeps the rest and backs the file up")]
    public void PerDeviceWriteChangesOneLine()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("retroarch");
        def.ConfigFolders = ["{dir}"];      // the test's own folder, whichever system's folders the config gives
        var file = Path.Combine(tmp.Path, "retroarch.cfg");
        File.WriteAllText(file, Lines(RetroArchCfg));
        var original = File.ReadAllLines(file);
        Check.True(IniEmulator.Read(def, "retropad", tmp.Path, 1).File == file, "writing to the temp file only");

        var backup = IniEmulator.Write(def, "retropad", tmp.Path, 1, "input_player1_a", "\"s\"");      // a key that is there
        var now = File.ReadAllLines(file);
        Check.Equal(original.Length, now.Length);
        Check.Equal("input_player1_a = \"s\"", now[1]);
        for (var i = 0; i < now.Length; i++) if (i != 1) Check.Equal(original[i], now[i]);
        var copies = Directory.GetFiles(backup, "retroarch.*.cfg");
        Check.Equal(1, copies.Length);
        Check.True(File.ReadAllLines(copies[0]).SequenceEqual(original), "the backup is the file as it was");

        IniEmulator.Write(def, "retropad", tmp.Path, 1, "input_player1_b_btn", "\"3\"");                // a key that is not
        now = File.ReadAllLines(file);
        Check.Equal(original.Length + 1, now.Length);
        Check.Equal("input_player1_b_btn = \"3\"", now[^1]);
        Check.True(now.Contains("some_other_setting = \"keep me\""), "other settings are untouched");
    }

    [Test, DisplayName("a write keeps the line ending the settings file has")]
    public void WriteKeepsTheLineEnding()
    {
        var def = Config.Load(Shipped).Emulator("retroarch");
        def.ConfigFolders = ["{dir}"];
        // RetroArch ends its lines the Unix way on Windows too; other emulators there the Windows way
        foreach (var ending in new[] { "\n", "\r\n" })
        {
            using var tmp = new Temp();
            var file = Path.Combine(tmp.Path, "retroarch.cfg");
            var text = string.Concat(new[] { "input_player1_a = \"x\"", "input_player1_b = \"z\"", "some_other_setting = \"keep me\"" }.Select(l => l + ending));
            File.WriteAllText(file, text);
            IniEmulator.Write(def, "retropad", tmp.Path, 1, "input_player1_b", "\"k\"");
            Check.Equal(text.Replace("\"z\"", "\"k\""), File.ReadAllText(file), "one write");
            IniEmulator.WriteMany(def, "retropad", tmp.Path, [new(1, "input_player1_b", "\"z\"")]);
            Check.Equal(text, File.ReadAllText(file), "what waited for Update");
        }
    }

    [Test, DisplayName("perDevice: what waited for Update is written in one go with one backup, or not at all")]
    public void PerDeviceWritesManyAtOnce()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("retroarch");
        def.ConfigFolders = ["{dir}"];
        var file = Path.Combine(tmp.Path, "retroarch.cfg");
        File.WriteAllText(file, Lines(RetroArchCfg));
        var before = File.ReadAllText(file);
        Check.Throws<AppException>(() => IniEmulator.WriteMany(def, "retropad", tmp.Path,
            [new(1, "input_player1_a", "\"s\""), new(1, "video_driver", "\"d3d\"")]), "one bad change refuses them all");
        Check.Throws<AppException>(() => IniEmulator.WriteMany(def, "retropad", tmp.Path, [new(1, "input_player1_joypad_index", "\"1\"")]),
            "the controller number is a plain number");
        Check.Equal(before, File.ReadAllText(file));

        var backup = IniEmulator.WriteMany(def, "retropad", tmp.Path,
            [new(1, "input_player1_a", "\"s\""), new(2, "input_player2_b_btn", "\"3\""), new(2, "input_player2_joypad_index", "1")]);
        var now = File.ReadAllLines(file);
        Check.True(now.Contains("input_player1_a = \"s\"") && now.Contains("input_player2_b_btn = \"3\"") && now.Contains("input_player2_joypad_index = \"1\""),
            string.Join(" | ", now));
        Check.Equal(1, Directory.GetFiles(backup, "retroarch.*.cfg").Length);
        Check.Equal("1", IniEmulator.Read(def, "retropad", tmp.Path, 2).PadIndex);
    }

    [Test, DisplayName("perDevice: keys outside the config, bad values and bad ports are refused, and nothing is written")]
    public void PerDeviceRefusesBadRequests()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("retroarch");
        var file = Path.Combine(tmp.Path, "retroarch.cfg");
        File.WriteAllText(file, Lines(RetroArchCfg));
        var before = File.ReadAllText(file);
        Check.Throws<AppException>(() => IniEmulator.Write(def, "retropad", tmp.Path, 1, "video_driver", "\"d3d\""), "a setting that is not a control");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "retropad", tmp.Path, 1, "input_player2_a", "\"s\""), "another port's key");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "retropad", tmp.Path, 1, "input_player1_a", "\"s\"\nvideo_driver = \"x\""), "a value with a line break");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "retropad", tmp.Path, 9, "input_player9_a", "\"s\""), "a port that does not exist");
        Check.Throws<AppException>(() => IniEmulator.Read(def, "nosuchtype", tmp.Path, 1), "a type that does not exist");
        Check.Equal(before, File.ReadAllText(file));
        Check.True(!Directory.Exists(Path.Combine(tmp.Path, "padatlas_backup")), "no backup, because nothing was changed");
    }

    // ---- An emulator that keeps a port's controls in a section, all inputs in one value (Dolphin) ----
    [Test, DisplayName("expression: a first write makes the file, its section and the port's device")]
    public void ExpressionFirstWriteMakesTheFile()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("dolphin");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.txt"), "");       // portable mode: settings beside the program
        var empty = IniEmulator.Read(def, "gc", tmp.Path, 2);
        Check.True(empty.File.StartsWith(tmp.Path, StringComparison.Ordinal), "the file is under the folder given: " + empty.File);
        Check.Equal(0, empty.Map.Count);
        Check.Equal("", empty.Device);
        Check.True(!empty.Plugged, "port 2 has nothing plugged in by default");
        Check.True(IniEmulator.Read(def, "gc", tmp.Path, 1).Plugged, "port 1 does");

        IniEmulator.Write(def, "gc", tmp.Path, 2, "Buttons/A", "`Button 0`", "DInput/0/Test Pad");
        var lines = File.ReadAllLines(empty.File);
        Check.Equal("[GCPad2]", lines[0]);
        Check.Equal("Device = DInput/0/Test Pad", lines[1]);
        Check.Equal("Buttons/A = `Button 0`", lines[2]);
        var pad = IniEmulator.Read(def, "gc", tmp.Path, 2);
        Check.Equal("DInput/0/Test Pad", pad.Device);
        Check.Equal("`Button 0`", pad.Map["Buttons/A"]);
        Check.True(pad.KnownDevices.Contains("DInput/0/Test Pad"), "the device is known");
    }

    // The start of a WiimoteNew.ini that Dolphin 2609b made: some names are written bare and some in backticks,
    // the Nunchuk's controls are in the Wii Remote's own section, and only port 3 says what it is ("Source")
    const string WiimoteIni = """
        [Wiimote1]
        Device = DInput/0/Keyboard Mouse
        Buttons/A = `Click 0`
        Buttons/1 = `1`
        Buttons/- = Q
        Buttons/Home = RETURN
        D-Pad/Up = UP
        IR/Up = `Cursor Y-`
        Shake/X = `Click 2`
        Extension = Nunchuk
        Nunchuk/Buttons/C = LCONTROL
        Nunchuk/Stick/Up = W
        Nunchuk/Stick/Calibration = 100.00 141.42 100.00 141.42 100.00 141.42 100.00 141.42
        [Wiimote2]
        Device = DInput/0/Keyboard Mouse
        [Wiimote3]
        Device = DInput/0/Keyboard Mouse
        Source = 1
        [Wiimote4]
        Source = 0
        """;

    [Test, DisplayName("Dolphin's Wii Remote: its buttons and the Nunchuk's are read from the port's section, and nothing else")]
    public void WiiRemoteIsReadAndWritten()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("dolphin");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.txt"), "");
        var file = Path.Combine(tmp.Path, "User", "Config", "WiimoteNew.ini");
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, Lines(WiimoteIni));
        var original = File.ReadAllLines(file);

        var p1 = IniEmulator.Read(def, "wii", tmp.Path, 1);
        Check.Equal(file, p1.File);
        Check.Equal("DInput/0/Keyboard Mouse", p1.Device);
        Check.Equal("`Click 0`", p1.Map["Buttons/A"]);
        Check.Equal("Q", p1.Map["Buttons/-"]);
        Check.Equal("LCONTROL", p1.Map["Nunchuk/Buttons/C"]);
        Check.Equal("W", p1.Map["Nunchuk/Stick/Up"]);
        Check.Equal(7, p1.Map.Count, "motion, the extension and the calibration aren't controls: " + string.Join(", ", p1.Map.Keys));

        // Whether a port has a Wii Remote is "Source" in its own section, left out for Dolphin's defaults
        Check.True(p1.Plugged, "port 1 is emulated by default");
        Check.True(!IniEmulator.Read(def, "wii", tmp.Path, 2).Plugged, "port 2 is none by default");
        Check.True(IniEmulator.Read(def, "wii", tmp.Path, 3).Plugged, "port 3 says it is emulated");
        Check.True(!IniEmulator.Read(def, "wii", tmp.Path, 4).Plugged, "port 4 says it is none");
        Check.True(IniEmulator.Read(def, "wii", tmp.Path, 2).PluggedHint.Contains("Wii Remote 2"), "the hint names the port");

        IniEmulator.Write(def, "wii", tmp.Path, 1, "Buttons/+", "E");                          // a key that isn't there yet
        IniEmulator.Write(def, "wii", tmp.Path, 1, "Nunchuk/Stick/Up", "`Axis Y-`");            // one that is
        var now = File.ReadAllLines(file).ToList();
        Check.Equal("Nunchuk/Stick/Up = `Axis Y-`", now[11]);
        Check.Equal("Buttons/+ = E", now[13]);
        Check.Equal("[Wiimote2]", now[14]);
        now.RemoveAt(13); now[11] = original[11];
        Check.True(now.SequenceEqual(original), "nothing else in the file changed");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "wii", tmp.Path, 1, "Extension", "None"), "a setting that is not a control");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "wii", tmp.Path, 1, "IR/Up", "`Cursor Y-`"), "motion isn't offered yet");
    }

    [Test, DisplayName("expression: a later write keeps the device, replaces in place and fills the control's other keys")]
    public void ExpressionLaterWriteKeepsTheDevice()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("dolphin");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.txt"), "");
        var file = IniEmulator.Read(def, "gc", tmp.Path, 1).File;
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, Lines("""
            [GCPad1]
            Device = DInput/0/First Pad
            Buttons/A = `Button 0`
            Rumble/Motor = keep
            [GCPad2]
            Device = DInput/1/Second Pad
            Buttons/A = `Button 5`
            """));
        IniEmulator.Write(def, "gc", tmp.Path, 1, "Buttons/A", "`Button 3` | `DInput/0/Keyboard Mouse:X`", "DInput/9/Ignored");
        IniEmulator.Write(def, "gc", tmp.Path, 1, "Triggers/L", "`Button 4`");
        var lines = File.ReadAllLines(file);
        Check.Equal("Device = DInput/0/First Pad", lines[1]);
        Check.Equal("Buttons/A = `Button 3` | `DInput/0/Keyboard Mouse:X`", lines[2]);
        Check.Equal("Rumble/Motor = keep", lines[3]);
        Check.Equal("Triggers/L = `Button 4`", lines[4]);
        Check.Equal("Triggers/L-Analog = `Button 4`", lines[5]);
        Check.Equal("[GCPad2]", lines[6]);
        Check.Equal("Buttons/A = `Button 5`", lines[8]);
        Check.Equal(9, lines.Length);
        var pad = IniEmulator.Read(def, "gc", tmp.Path, 1);
        Check.True(!pad.Map.ContainsKey("Rumble/Motor"), "a line that is not a control is not passed on");
        Check.Equal(2, pad.KnownDevices.Count);
        Check.Equal(2, Directory.GetFiles(Path.Combine(Path.GetDirectoryName(file)!, "padatlas_backup")).Length);
    }

    [Test, DisplayName("folders in a config file are filled in with the system's own slashes")]
    public void FoldersUseTheSystemsSlashes()
    {
        var path = IniEmulator.Expand("{dir}/User\\Config", "X");
        Check.Equal(OperatingSystem.IsWindows() ? "X\\User\\Config" : "X/User/Config", path);
        Check.True(!IniEmulator.Expand("{home}/.mame", "X").Contains("{home}"), "{home} is filled in");
    }

    // ---- The MAME plugin: copied in, switched on, and taken out again --------------------------
    [Test, DisplayName("the overlay plugin installs into a MAME folder and comes out leaving it as it was")]
    public void PluginInstallsAndComesOut()
    {
        if (Process.GetProcessesByName("mame").Length > 0) Skip.Test("MAME is running on this computer");
        using var tmp = new Temp();
        Mame.ExeNames = ["mame.exe", "mame64.exe"]; Mame.HomeTemplate = null;
        var controllers = Config.Load(Shipped).Controllers;
        var ini = Path.Combine(tmp.Path, "plugin.ini");
        var folder = Path.Combine(tmp.Path, "plugins", "padatlas");

        Check.Throws<AppException>(() => Mame.SetPlugin(tmp.Path, true, controllers), "no plugins folder beside the program");
        Directory.CreateDirectory(Path.Combine(tmp.Path, "plugins"));
        var original = new[] { "#", "# PLUGINS OPTIONS", "#", "data                      1", "hiscore                   0" };
        File.WriteAllLines(ini, original);
        Check.True(!Mame.PluginInstalled(tmp.Path), "not installed to begin with");

        Mame.SetPlugin(tmp.Path, true, controllers);
        Mame.SetPlugin(tmp.Path, true, controllers);        // twice must not add a second line
        Check.True(Mame.PluginInstalled(tmp.Path), "installed");
        Check.True(File.Exists(Path.Combine(folder, "init.lua")) && File.Exists(Path.Combine(folder, "plugin.json")), "its files are there");
        Check.Equal(1, File.ReadAllLines(ini).Count(l => l.StartsWith("padatlas", StringComparison.Ordinal)));
        using (var layouts = JsonDocument.Parse(File.ReadAllText(Path.Combine(folder, "layouts.json"))))
        {
            Check.Equal(controllers.Count, layouts.RootElement.GetArrayLength());
            Check.True(layouts.RootElement[0].TryGetProperty("layout", out _) && layouts.RootElement[0].TryGetProperty("match", out _), "each has a layout and what to match");
        }
        using (var plugin = JsonDocument.Parse(File.ReadAllText(Path.Combine(folder, "plugin.json"))))
            Check.Equal("padatlas", plugin.RootElement.GetProperty("plugin").GetProperty("name").GetString());

        File.WriteAllText(Path.Combine(folder, "someone-elses.txt"), "not ours");
        Mame.SetPlugin(tmp.Path, false, controllers);
        Check.True(!Mame.PluginInstalled(tmp.Path), "removed");
        Check.True(File.ReadAllLines(ini).SequenceEqual(original), "plugin.ini is as it was");
        Check.True(!File.Exists(Path.Combine(folder, "init.lua")), "its files are gone");
        Check.True(File.Exists(Path.Combine(folder, "someone-elses.txt")), "a file it did not put there stays");
        Check.True(Directory.GetFiles(Path.Combine(tmp.Path, "cfg", "padatlas_backup"), "plugin.*.ini").Length >= 1, "plugin.ini was backed up");
    }

    [Test, DisplayName("the plugin's files beside the app are the ones MAME needs")]
    public void PluginFilesAreWhatMameNeeds()
    {
        var source = Path.Combine(AppContext.BaseDirectory, "plugins", "mame", "padatlas");
        var lua = File.ReadAllText(Path.Combine(source, "init.lua"));
        Check.True(lua.Contains("local exports = {") && lua.Contains(".startplugin()") && lua.TrimEnd().EndsWith("return exports", StringComparison.Ordinal), "init.lua has the entry points MAME calls");
        Check.Equal(lua.Count(c => c == '('), lua.Count(c => c == ')'));
        Check.Equal(lua.Count(c => c == '{'), lua.Count(c => c == '}'));
    }

    // ---- Settings, backups and the log -----------------------------------------------------------
    /// <summary>Runs with PadAtlas's own folder moved to an empty folder of the test's.</summary>
    static void InHome(Action<string> act)
    {
        using var home = new Temp();
        var was = Environment.GetEnvironmentVariable("PADATLAS_HOME");
        Environment.SetEnvironmentVariable("PADATLAS_HOME", home.Path);
        try { act(home.Path); }
        finally { Environment.SetEnvironmentVariable("PADATLAS_HOME", was); }
    }

    [Test, DisplayName("settings: saved with a version and in one step; a file from before versions still loads")]
    public void SettingsSaveAndLoad() => InHome(home =>
    {
        var file = Path.Combine(home, "settings.json");
        var s = new Settings();
        s.Use("mame", @"C:\mame");
        s.Save();
        Check.True(File.ReadAllText(file).Contains($"\"Version\": {Settings.CurrentVersion}"), "the version is written");
        Check.True(!File.Exists(file + ".tmp"), "no part-written file is left behind");
        var back = Settings.Load();
        Check.Equal(@"C:\mame", back.EmulatorPaths["mame"]);
        Check.True(back.Note is null, "nothing to tell the user: " + back.Note);

        File.WriteAllText(file, "{ \"EmulatorPaths\": { \"dolphin\": \"D:\\\\dolphin\" } }");
        back = Settings.Load();
        Check.Equal(1, back.Version);
        Check.Equal(50, back.BackupsKept);
        Check.True(back.Installs["dolphin"].Count == 1 && back.Note is null, "an older file is read as version 1");
    });

    [Test, DisplayName("settings: an unreadable file, or one from a newer version, is kept and the user is told")]
    public void SettingsFileIsNeverLost() => InHome(home =>
    {
        var file = Path.Combine(home, "settings.json");
        File.WriteAllText(file, "{ broken");
        var s = Settings.Load();
        Check.True(s.EmulatorPaths.Count == 0 && s.Note is not null && s.Note.Contains("couldn't be read"), "starts without it and says so: " + s.Note);
        var kept = Directory.GetFiles(home, "settings.unreadable-*.json");
        Check.Equal(1, kept.Length);
        Check.Equal("{ broken", File.ReadAllText(kept[0]));
        Check.True(Log.Tail(200).Any(l => l.Contains("WARN") && l.Contains("settings.json couldn't be read")), "and it is in the log");

        File.WriteAllText(file, "{ \"Version\": 9, \"EmulatorPaths\": { \"mame\": \"C:\\\\mame\" }, \"SomethingLater\": true }");
        s = Settings.Load();
        Check.True(s.EmulatorPaths["mame"] == @"C:\mame" && s.Note is not null && s.Note.Contains("newer PadAtlas"), "what is understood is used: " + s.Note);
        kept = Directory.GetFiles(home, "settings.v9-*.json");
        Check.Equal(1, kept.Length);
        Check.True(File.ReadAllText(kept[0]).Contains("SomethingLater"), "the newer file is kept whole");
    });

    [Test, DisplayName("settings: a device's own name and controller file are kept by key, and an empty one is forgotten")]
    public void DeviceSettingsAreKept() => InHome(home =>
    {
        var api = new Api();
        JsonElement Ask(object body, int status = 200)
        {
            var (got, json) = api.HandleAsync("/api/device/save", JsonSerializer.Serialize(body)).Result;
            Check.Equal(status, got, json);
            return JsonDocument.Parse(json).RootElement;
        }
        var devices = Ask(new { key = "1234:5678", name = "  Picade  ", controller = "", seen = "Picade Player X USB" }).GetProperty("devices");
        var picade = devices.GetProperty("1234:5678");
        Check.Equal("Picade", picade.GetProperty("name").GetString());
        Check.Equal(JsonValueKind.Null, picade.GetProperty("controller").ValueKind);
        Check.Equal("Picade Player X USB", picade.GetProperty("seen").GetString());

        Ask(new { key = "28de:1142", name = "", controller = "Steam Controller", seen = "Steam Controller" });
        var back = Settings.Load();
        Check.True(back.Devices.Count == 2 && back.Devices["28de:1142"].Controller == "Steam Controller" && back.Devices["28de:1142"].Name is null,
                   "both are in settings.json");
        Check.True(new Api().HandleAsync("/api/state", "").Result.Body.Contains("\"1234:5678\""), "and given to the page with the state");

        Ask(new { key = "1234:5678", name = "", controller = "" });
        Check.True(!Settings.Load().Devices.ContainsKey("1234:5678"), "nothing left to keep: the device is forgotten");

        Ask(new { key = "1234:5678", name = new string('x', Settings.MaxDeviceName + 1) }, 400);
        Ask(new { key = "1234:5678", name = "two\nlines" }, 400);
        Ask(new { key = "", name = "No key" }, 400);
        Check.True(!Settings.Load().Devices.ContainsKey("1234:5678"), "a refused name saves nothing");
        Check.True(Log.Tail(50).Any(l => l.Contains("/api/device/save")), "a change is in the log");

        // The keys a controller sends: kept when a save leaves them out, gone when saved empty
        Ask(new { key = "28de:1142", name = "", controller = "", seen = "Steam Controller", keys = new Dictionary<string, string> { ["b0"] = "KeyA", ["up"] = "KeyR" } });
        Check.True(Settings.Load().Devices["28de:1142"].Keys is { Count: 2 } k && k["b0"] == "KeyA" && k["up"] == "KeyR", "learnt keys are saved");
        Ask(new { key = "28de:1142", name = "Steam", controller = "" });
        Check.True(Settings.Load().Devices["28de:1142"] is { Name: "Steam", Keys.Count: 2 }, "a rename keeps the keys");
        Ask(new { key = "28de:1142", keys = new Dictionary<string, string> { ["stick"] = "KeyA" } }, 400);
        Ask(new { key = "28de:1142", keys = new Dictionary<string, string> { ["b0"] = "Key A" } }, 400);
        Ask(new { key = "28de:1142", name = "", controller = "", keys = new Dictionary<string, string>() });
        Check.True(!Settings.Load().Devices.ContainsKey("28de:1142"), "with no name, file or keys left, it is forgotten");
    });

    [Test, DisplayName("MAME: several general controls at once are all checked before MAME is started")]
    public void MameWriteGeneralRefusesBadWrites()
    {
        static Mame.GeneralWrite W(string token, string seq, string type = "standard") => new(token, type, seq);
        foreach (var (writes, why) in new (Mame.GeneralWrite[], string)[]
        {
            ([], "nothing to write"),
            ([W("P1_BUTTON1", "KEYCODE_A\") os.exit() --")], "a sequence that could end the Lua string"),
            ([W("P1_BUTTON1", "KEYCODE_A"), W("P1_BUTTON1", "KEYCODE_B")], "the same control twice"),
            ([W("P1_BUTTON1", "KEYCODE_A", "sideways")], "a sequence type MAME hasn't got"),
            ([.. Enumerable.Range(0, Mame.MaxWrites + 1).Select(i => W($"P1_BUTTON{i}", "KEYCODE_A"))], "too many"),
        })
            Check.Throws<AppException>(() => Mame.WriteGeneralAsync(Path.Combine(Path.GetTempPath(), "no-mame-here"), writes).GetAwaiter().GetResult(), why);
    }

    [Test, DisplayName("controllers: an ID is four hex digits, or nothing when the system gives none")]
    public void PadIdsAreHex()
    {
        Check.Equal("045e", HostPad.Hex(0x045E));
        Check.Equal("28de", HostPad.Hex(0x28DE));
        Check.True(HostPad.Hex(0) is null && HostPad.Hex(0x10000) is null, "none, or too big");
    }

    [Test, DisplayName("backups: the newest copies of a file are kept, and a restore can itself be undone")]
    public void BackupsArePrunedAndRestored()
    {
        using var tmp = new Temp();
        var file = Path.Combine(tmp.Path, "pad.ini");
        var folder = Path.Combine(tmp.Path, Backups.Folder);
        List<BackupInfo> Copies() => Backups.List(folder, (name, ext) => name + ext == "pad.ini" ? file : null);
        string Text(BackupInfo copy) => File.ReadAllText(Path.Combine(folder, copy.Name));
        var keep = Backups.Keep;
        try
        {
            Backups.Keep = 3;
            for (var i = 1; i <= 5; i++)
            {
                File.WriteAllText(file, $"v{i}");
                Backups.Take(file, folder);
                Thread.Sleep(5);      // a copy's name has the time to the millisecond
            }
            File.WriteAllText(file, "now");
            File.WriteAllText(Path.Combine(folder, "notes.txt"), "the user's own");
            File.WriteAllText(Path.Combine(folder, "other.20260101-000000-000.ini"), "another file's copy");

            var copies = Copies();
            Check.Equal(3, copies.Count);
            Check.Equal("v5 v4 v3", string.Join(' ', copies.Select(Text)));

            Backups.Restore(folder, copies[2]);      // the oldest, which taking a copy of "now" pushes out
            Check.Equal("v3", File.ReadAllText(file));
            copies = Copies();
            Check.Equal("now v5 v4", string.Join(' ', copies.Select(Text)));
            Backups.Restore(folder, copies[0]);
            Check.Equal("now", File.ReadAllText(file), "restoring the copy taken by a restore undoes it");
            Check.True(File.Exists(Path.Combine(folder, "notes.txt")) && File.Exists(Path.Combine(folder, "other.20260101-000000-000.ini")), "files that aren't this file's copies are left alone");
        }
        finally { Backups.Keep = keep; }
    }

    [Test, DisplayName("requests: backups are listed and restored, only from the list; changes are logged; diagnostics leave the user's folder out")]
    public void BackupAndDiagnosticsRequests() => InHome(home =>
    {
        using var tmp = new Temp();
        File.WriteAllText(Path.Combine(tmp.Path, "Dolphin.exe"), "");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.txt"), "");
        var settings = new Settings();
        settings.Use("dolphin", tmp.Path);
        settings.Save();
        var api = new Api();
        JsonElement Ask(string path, object body, int status = 200)
        {
            var (got, json) = api.HandleAsync(path, JsonSerializer.Serialize(body)).Result;
            Check.Equal(status, got, path + ": " + json);
            return JsonDocument.Parse(json).RootElement;
        }
        object Write(string value) => new { id = "dolphin", type = "gc", port = 1, key = "Buttons/A", value, device = "DInput/0/Test Pad" };

        var file = Ask("/api/ini/write", Write("`Button 0`")).GetProperty("file").GetString()!;      // makes the file: nothing to copy yet
        var first = File.ReadAllText(file);
        Ask("/api/ini/write", Write("`Button 5`"));
        var list = Ask("/api/backups", new { id = "dolphin" });
        Check.Equal(1, list.GetProperty("total").GetInt32());
        var copy = list.GetProperty("backups")[0];
        Check.Equal(file, copy.GetProperty("original").GetString());

        Ask("/api/backups/restore", new { id = "dolphin", name = "..\\GCPadNew.ini", path = file }, 400);
        Ask("/api/backups/restore", new { id = "dolphin", name = copy.GetProperty("name").GetString(), path = Path.Combine(tmp.Path, "Dolphin.exe") }, 400);
        Check.True(File.ReadAllText(file).Contains("Button 5"), "a copy that isn't in the list changes nothing");

        list = Ask("/api/backups/restore", new { id = "dolphin", name = copy.GetProperty("name").GetString(), path = file });
        Check.Equal(first, File.ReadAllText(file));
        Check.Equal(2, list.GetProperty("total").GetInt32(), "the file as it was before the restore was copied too");

        var about = Ask("/api/about", new { });
        Check.True(about.GetProperty("version").GetString()!.Length > 0 && about.GetProperty("logFolder").GetString() == Path.Combine(home, "logs"), "about says the version and where the log is");

        var log = string.Join('\n', Log.Tail(50));
        Check.True(log.Contains("/api/ini/write dolphin: done") && log.Contains("/api/backups/restore: refused") && log.Contains("restored " + file), "changes and refusals are in the log: " + log);
        Check.True(!log.Contains("/api/backups dolphin") && !log.Contains("/api/about"), "requests that change nothing are not");

        var text = Ask("/api/diagnostics", new { }).GetProperty("text").GetString()!;
        Check.True(text.StartsWith("PadAtlas ", StringComparison.Ordinal) && text.Contains("Dolphin: version") && text.Contains("MAME: not set up") && text.Contains("Recent log:"), text);
        var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        if (file.StartsWith(profile, StringComparison.OrdinalIgnoreCase))
            Check.True(!text.Contains(profile, StringComparison.OrdinalIgnoreCase) && text.Contains("restored ~"), "the user's folder is written as ~: " + text);
    });

    // ---- Requests from the page ------------------------------------------------------------------
    [Test, DisplayName("requests: unknown paths, broken JSON and unsafe values are turned away")]
    public void RequestsAreTurnedAway()
    {
        var api = new Api();
        Check.Equal(400, api.HandleAsync("/api/nosuch", "").Result.Status);
        Check.Equal(500, api.HandleAsync("/api/state", "{ not json").Result.Status);
        var config = api.HandleAsync("/api/config", "").Result;
        Check.Equal(200, config.Status);
        Check.True(config.Body.Contains("\"emulators\"") && config.Body.Contains("\"drawings\""), "the page gets the config");
        foreach (var game in new[] { "../x", "A B", "x;y", new string('a', 40) })
        {
            var r = api.HandleAsync("/api/mame/read", JsonSerializer.Serialize(new { game })).Result;
            Check.Equal(400, r.Status, $"game \"{game}\"");
        }
        var write = api.HandleAsync("/api/ini/write", JsonSerializer.Serialize(new { id = "retroarch", type = "retropad", port = 1, key = "video_driver", value = "\"x\"" })).Result;
        Check.Equal(400, write.Status);
        Check.Equal(400, api.HandleAsync("/api/ini/read", JsonSerializer.Serialize(new { id = "nosuchemulator", type = "x", port = 1 })).Result.Status);
        Check.Equal(400, api.HandleAsync("/api/setpath", JsonSerializer.Serialize(new { id = "mame", path = Path.Combine(Path.GetTempPath(), "padatlas-no-such-folder") })).Result.Status);
    }

    // ---- The schemas editors use: they must describe the files the code reads ----
    [Test, DisplayName("the schemas name the same properties as the code that reads the files")]
    public void SchemasAgreeWithTheModels()
    {
        foreach (var (file, type) in new (string, Type)[] { ("controller.schema.json", typeof(ControllerDef)), ("emulator.schema.json", typeof(EmulatorDef)), ("places.schema.json", typeof(PlacesFile)) })
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(Shipped, "schema", file)));
            SameProperties(doc.RootElement, doc.RootElement, type, file);
        }
    }

    static void SameProperties(JsonElement root, JsonElement node, Type type, string where)
    {
        JsonElement Resolve(JsonElement n) => n.TryGetProperty("$ref", out var r) ? root.GetProperty("$defs").GetProperty(r.GetString()!.Replace("#/$defs/", "")) : n;
        node = Resolve(node);
        var written = type.GetProperties().Where(p => p.CanWrite)
            .ToDictionary(p => p.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? char.ToLowerInvariant(p.Name[0]) + p.Name[1..]);
        var described = node.GetProperty("properties").EnumerateObject().ToDictionary(p => p.Name, p => p.Value);
        Check.Equal(string.Join(" ", written.Keys.Order(StringComparer.Ordinal)), string.Join(" ", described.Keys.Order(StringComparer.Ordinal)), where);
        Check.True(node.TryGetProperty("additionalProperties", out var more) && more.ValueKind == JsonValueKind.False, $"{where}: a misspelt property must be an error in the editor too");
        foreach (var (name, property) in written)
        {
            var (inner, schema) = (property.PropertyType, Resolve(described[name]));
            if (inner.IsGenericType && inner.GetGenericTypeDefinition() == typeof(List<>)) (inner, schema) = (inner.GetGenericArguments()[0], schema.GetProperty("items"));
            if (inner.Namespace == typeof(Config).Namespace) SameProperties(root, schema, inner, $"{where} {name}");
        }
    }

    [Test, DisplayName("every shipped file names its schema, and the schema is there")]
    public void ShippedFilesNameTheirSchema()
    {
        var files = Directory.GetFiles(Path.Combine(Shipped, "controllers"), "*.json").Concat(Directory.GetFiles(Path.Combine(Shipped, "emulators"), "*.json"))
            .Append(Path.Combine(Shipped, "keys.json")).Append(Path.Combine(Shipped, "places.json"));
        foreach (var file in files)
        {
            var named = Regex.Match(File.ReadAllText(file), "\"\\$schema\": \"([^\"]+)\"");
            Check.True(named.Success, $"{file} has no \"$schema\"");
            Check.True(File.Exists(Path.Combine(Path.GetDirectoryName(file)!, named.Groups[1].Value)), $"{file} names {named.Groups[1].Value}, which isn't there");
        }
        Check.True(!Config.Load(Shipped).Keys.ContainsKey("$schema"), "\"$schema\" in keys.json is not a key");
    }

    // ---- The Steam Controller's reports ----
    [Test, DisplayName("a Steam Controller report gives its buttons, stick and d-pad")]
    public void SteamControllerReportsAreRead()
    {
        var r = new byte[64];
        r[0] = 0x01; r[2] = 0x01; r[3] = 0x3C;
        r[8] = 0b1000_0001;                                  // A, and RT pulled all the way
        r[9] = 0b0010_0001;                                  // Steam, and the left pad clicked at its top
        r[10] = 0b0100_0000;                                 // the stick clicked
        BitConverter.TryWriteBytes(r.AsSpan(16), (short)32767);      // stick right
        BitConverter.TryWriteBytes(r.AsSpan(18), (short)32767);      // and up
        var s = SteamController.Parse(r) ?? throw new Failed("an input report wasn't read");
        Check.Equal(SteamController.Buttons.Length, s.Buttons.Length, "one value per named button");
        var pressed = string.Join(", ", s.Buttons.Select((b, i) => b ? SteamController.Buttons[i] : null).OfType<string>());
        Check.Equal("A, RT, Steam, Stick click", pressed);
        Check.Equal("1, -1", string.Join(", ", s.Axes), "up is negative");
        Check.Equal("0, -1", string.Join(", ", s.Hat));

        r[10] |= 0b0000_1000;                                // a thumb on the left pad: those bytes are the pad's, not the stick's
        Check.Equal("0, 0", string.Join(", ", (SteamController.Parse(r) ?? throw new Failed("an input report wasn't read")).Axes));
        r[2] = 0x04;                                         // a battery report
        Check.True(SteamController.Parse(r) is null, "only input reports are read");
    }

    [Test, DisplayName("a Steam Controller's state becomes an Xbox controller's, analog stick, pad and triggers included")]
    public void SteamControllerMapsToAnXboxController()
    {
        var r = new byte[64];
        r[0] = 0x01; r[2] = 0x01; r[3] = 0x3C;
        r[8] = 0b1000_1000;                                  // A and LB
        r[9] = 0b0110_0010;                                  // Start and Steam, and the left pad clicked at its right
        r[10] = 0b0101_0001;                                 // the stick clicked, a thumb on the right pad, and the right grip
        r[11] = 128; r[12] = 0;                              // LT half pulled
        BitConverter.TryWriteBytes(r.AsSpan(16), (short)-32767);     // stick left
        BitConverter.TryWriteBytes(r.AsSpan(18), (short)32767);      // and up
        BitConverter.TryWriteBytes(r.AsSpan(20), (short)16384);      // right pad: half right
        BitConverter.TryWriteBytes(r.AsSpan(22), (short)-32767);     // and at the bottom
        var s = SteamController.Parse(r) ?? throw new Failed("an input report wasn't read");
        var analog = SteamController.Analog(r) ?? throw new Failed("its analog parts weren't read");
        Check.Equal("0.5, 0, 0.5, -1", string.Join(", ", new[] { analog.LeftTrigger, analog.RightTrigger, analog.RightX, analog.RightY }.Select(v => Math.Round(v, 2))));

        var x = VirtualPad.Map(s.Buttons, s.Axes, s.Hat, analog);
        // A 0x1000, LB 0x0100, Start 0x0010, Guide 0x0400, left stick click 0x0040, d-pad right 0x0008; the grip has no Xbox button
        Check.Equal(0x1000 | 0x0100 | 0x0010 | 0x0400 | 0x0040 | 0x0008, x.Buttons, "buttons");
        Check.Equal("-32767, 32767", $"{x.LeftX}, {x.LeftY}", "up is positive for an Xbox controller");
        Check.Equal("16384, -32767", $"{x.RightX}, {x.RightY}", "the right pad is the right stick");
        Check.Equal("128, 0", $"{x.LeftTrigger}, {x.RightTrigger}", "triggers");

        r[10] = 0; r[8] = 0b0000_0001; r[12] = 250;          // thumb off the pad; RT pulled until it clicks
        analog = SteamController.Analog(r) ?? default;
        s = SteamController.Parse(r) ?? throw new Failed("an input report wasn't read");
        x = VirtualPad.Map(s.Buttons, s.Axes, s.Hat, analog);
        Check.Equal("0, 0, 255", $"{x.RightX}, {x.RightY}, {x.RightTrigger}", "an untouched pad is centred, and a clicked trigger is fully pulled");
        r[2] = 0x04;
        Check.True(SteamController.Analog(r) is null, "only input reports are read");
    }

    [Test, DisplayName("the commands that stop a Steam Controller typing by itself are the ones Linux's driver sends")]
    public void SteamControllerQuietCommands()
    {
        static string Start(byte[] b) => Convert.ToHexString(b.AsSpan(0, 5));
        var quiet = SteamController.QuietCommands(true);
        var back = SteamController.QuietCommands(false);
        Check.Equal("8100000000, 8703080700", string.Join(", ", quiet.Select(Start)), "forget the keys; right pad mouse off");
        Check.Equal("8500000000, 8E00000000", string.Join(", ", back.Select(Start)), "the default keys and settings again");
        Check.True(quiet.Concat(back).All(c => c.Length == 64), "each fills a 64-byte feature report");
        // On a computer without Windows, or with or without the driver and with no controller, nothing is on and nothing throws
        Check.True(VirtualPad.Status is "" or "nodriver" or "off" or "steam" or "on", VirtualPad.Status);
        Check.True(!VirtualPad.Live(@"\\?\hid#nothing"), "an interface never fed isn't live");

        // It is the user's choice, kept in the settings
        var api = new Api();
        string Choose(bool on)
        {
            var (status, json) = api.HandleAsync("/api/input/xbox", JsonSerializer.Serialize(new { on })).Result;
            Check.Equal(200, status, json);
            return JsonDocument.Parse(json).RootElement.GetProperty("xbox").GetString() ?? "";
        }
        Check.True(!Settings.Load().SteamAsXbox && !VirtualPad.Enabled, "off until it is chosen");
        var chosen = Choose(true);
        Check.True(Settings.Load().SteamAsXbox && VirtualPad.Enabled && chosen != "off", $"choosing it is kept ({chosen})");
        var given = Choose(false);
        Check.True(!Settings.Load().SteamAsXbox && !VirtualPad.Enabled && given is "off" or "nodriver" or "", $"and so is giving it back ({given})");
    }

    [Test, DisplayName("a Steam Controller with nothing pressed is still there: its status report says so")]
    public void SteamControllerStaysWhileIdle()
    {
        // The starts of reports from a real wireless receiver with Steam running: a status, then a state
        byte[] status = [0x01, 0x00, 0x04, 0x0B, 0x10, 0x07, 0, 0], state = [0x01, 0x00, 0x01, 0x3C, 0x96, 0x1A, 0, 0];
        Check.Equal(true, SteamController.Present(status), "status");
        Check.Equal(true, SteamController.Present(state), "state");
        Check.Equal(false, SteamController.Present([0x01, 0x00, 0x03, 0x01, 0x01]), "the receiver says it has gone");
        Check.Equal(true, SteamController.Present([0x01, 0x00, 0x03, 0x01, 0x02]), "and that it is back");
        Check.True(SteamController.Present([0x02, 0x00, 0x04, 0, 0]) is null && SteamController.Present([0x01]) is null, "anything else says nothing");
    }

    // ---- The page's wording: a line asked for must be in the language file, and none is left unused ----
    [Test, DisplayName("every line of wording the page asks for is in lang/en.js, and every line there is used")]
    public void WordingLinesMatchTheirUses()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "PadAtlas.slnx"))) root = root.Parent;
        Check.True(root is not null, "the repository's folder was not found above " + AppContext.BaseDirectory);
        var page = Path.Combine(root!.FullName, "src", "PadAtlas.App", "wwwroot");

        var lines = Regex.Matches(File.ReadAllText(Path.Combine(page, "lang", "en.js")), @"^\s*'([\w.]+)':", RegexOptions.Multiline)
            .Select(m => m.Groups[1].Value).ToList();
        Check.True(lines.Count > 0, "lang/en.js has no lines");
        Check.Equal(lines.Count, lines.Distinct().Count(), "a name is in lang/en.js twice");

        var asked = Directory.GetFiles(Path.Combine(page, "js"), "*.js")
            .SelectMany(f => Regex.Matches(File.ReadAllText(f), @"\bt\('([\w.]+)'").Select(m => m.Groups[1].Value)).Distinct().ToList();
        Check.Equal("", string.Join(", ", asked.Except(lines).Order(StringComparer.Ordinal)), "asked for but not in lang/en.js");
        Check.Equal("", string.Join(", ", lines.Except(asked).Order(StringComparer.Ordinal)), "in lang/en.js but never asked for");
    }

    [Test, DisplayName("a file written for a later format is left out and says why")]
    public void LaterFormatVersionIsRefused()
    {
        using var tmp = new Temp();
        Copy(Shipped, tmp.Path);
        var file = Path.Combine(tmp.Path, "controllers", "picade-player-x.json");
        File.WriteAllText(file, ReplaceFirst(File.ReadAllText(file), "{", "{ \"formatVersion\": 2,"));
        var c = Config.Load(tmp.Path);
        Check.True(c.Problems.Any(p => p.Contains("picade-player-x.json") && p.Contains("formatVersion")), string.Join(" | ", c.Problems));
        Check.True(!c.Controllers.Any(x => x.Name == "Picade Player X"), "so the controller is left out");
    }

    // ---- Helpers -----------------------------------------------------------------------------------
    // As Supermodel writes it: spaces inside the section's brackets, one pair of quotes round all a
    // control's inputs, a comment after some values, and player 1's keys with no number
    const string SupermodelIni = """
        ; Supermodel Configuration File
        [ Global ]
        New3DEngine = true
        InputStart1 = "KEY_1,JOY1_BUTTON9"
        InputStart2 = "KEY_2,JOY2_BUTTON9"
        InputCoin1 = "KEY_3,JOY1_BUTTON10"
        InputJoyUp = "KEY_UP,JOY1_UP"
        InputJoyUp2 = "JOY2_UP"
        InputPunch = "KEY_A,JOY1_BUTTON1"
        InputPunch2 = "JOY2_BUTTON1"
        InputSteeringLeft = "KEY_LEFT"      ; digital, turn wheel left
        InputSteering = "JOY1_XAXIS"        ; analog, full steering range
        InputGearShiftUp = "KEY_SEMICOLON"  ; a ; inside the quotes is not a comment
        InputGunLeft2 = "NONE"
        [ scud ]
        InputStart1 = "KEY_9"
        """;

    [Test, DisplayName("Supermodel: one quoted list for a control, a comment kept after it, and player 2's keys ending in 2")]
    public void SupermodelIsReadAndWritten()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("supermodel");
        var file = Path.Combine(tmp.Path, "Config", "Supermodel.ini");
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, Lines(SupermodelIni));
        var original = File.ReadAllLines(file);

        Check.Equal("InputPunch", IniEmulator.KeyAt("InputPunch{portAfter1}", 1));
        Check.Equal("InputPunch2", IniEmulator.KeyAt("InputPunch{portAfter1}", 2));
        Check.Equal("InputStart2", IniEmulator.KeyAt("InputStart{port}", 2));

        var p1 = IniEmulator.Read(def, "arcade", tmp.Path, 1);
        Check.Equal(file, p1.File);
        Check.Equal("\"KEY_A,JOY1_BUTTON1\"", p1.Map["InputPunch"]);
        Check.Equal("\"KEY_1,JOY1_BUTTON9\"", p1.Map["InputStart1"], "the [ Global ] section's, not a game's");
        Check.True(!p1.Map.ContainsKey("InputPunch2") && !p1.Map.ContainsKey("InputStart2"), "player 2's lines are not player 1's");
        var p2 = IniEmulator.Read(def, "arcade", tmp.Path, 2);
        Check.Equal("\"JOY2_BUTTON1\"", p2.Map["InputPunch2"]);
        Check.Equal("\"JOY2_UP\"", p2.Map["InputJoyUp2"]);
        Check.Equal("\"KEY_2,JOY2_BUTTON9\"", p2.Map["InputStart2"]);

        var wheel = IniEmulator.Read(def, "wheel", tmp.Path, 1);
        Check.Equal("\"KEY_LEFT\"", wheel.Map["InputSteeringLeft"], "the comment after the value is left off");
        Check.Equal("\"KEY_SEMICOLON\"", wheel.Map["InputGearShiftUp"]);
        Check.True(!wheel.Map.ContainsKey("InputSteering"), "the full steering axis isn't a control here");
        Check.Equal("\"NONE\"", IniEmulator.Read(def, "gun", tmp.Path, 2).Map["InputGunLeft2"]);

        IniEmulator.Write(def, "wheel", tmp.Path, 1, "InputSteeringLeft", "\"KEY_LEFT,JOY1_LEFT\"");
        IniEmulator.Write(def, "arcade", tmp.Path, 2, "InputPunch2", "\"NONE\"");
        IniEmulator.Write(def, "arcade", tmp.Path, 2, "InputKick2", "\"JOY2_BUTTON2\"");          // a key that isn't there yet
        var now = File.ReadAllLines(file).ToList();
        Check.Equal("InputSteeringLeft = \"KEY_LEFT,JOY1_LEFT\"      ; digital, turn wheel left", now[10], "the comment stays where it was");
        Check.Equal("InputPunch2 = \"NONE\"", now[9]);
        Check.Equal("InputKick2 = \"JOY2_BUTTON2\"", now[14], "a new line goes at the end of [ Global ], which is not added again");
        Check.Equal("[ scud ]", now[15]);
        Check.Equal("InputStart1 = \"KEY_9\"", now[16], "a game's own section is left alone");
        now.RemoveAt(14); now[10] = original[10]; now[9] = original[9];
        Check.True(now.SequenceEqual(original), "nothing else in the file changed");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "arcade", tmp.Path, 3, "InputPunch3", "\"KEY_A\""), "there are two players");
        Check.Throws<AppException>(() => IniEmulator.Write(def, "arcade", tmp.Path, 1, "New3DEngine", "false"), "a setting that is not a control");
    }

    [Test, DisplayName("PPSSPP: controls.ini is read and written, and the mark at the start of the file is kept, or not added")]
    public void PpssppIsReadAndWrittenWithItsMark()
    {
        var def = Config.Load(Shipped).Emulator("ppsspp");
        foreach (var bom in new[] { true, false })
        {
            using var tmp = new Temp();
            var file = Path.Combine(tmp.Path, "memstick", "PSP", "SYSTEM", "controls.ini");
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            File.WriteAllText(file, "[ControlMapping]\r\nUp = 1-19,20-19,10-19\r\nCross = 1-54,20-96,10-189\r\nPause = 1-111\r\n", new System.Text.UTF8Encoding(bom));

            // Beside the program is where PPSSPP keeps it on Windows. Elsewhere it is in the user's own folder, which a test leaves alone
            if (!OperatingSystem.IsWindows()) def.ConfigFolders = [Path.GetDirectoryName(file)!];

            var pad = IniEmulator.Read(def, "psp", tmp.Path, 1);
            Check.Equal(file, pad.File, OperatingSystem.IsWindows() ? "beside the program, in memstick" : "where the test said");
            Check.Equal("1-54,20-96,10-189", pad.Map["Cross"]);
            Check.True(!pad.Map.ContainsKey("Pause"), "PPSSPP's own controls aren't passed on");

            IniEmulator.WriteMany(def, "psp", tmp.Path, [new(1, "Cross", "1-54,2-1002"), new(1, "An.Up", "10-4003")]);
            Check.Equal("[ControlMapping]\r\nUp = 1-19,20-19,10-19\r\nCross = 1-54,2-1002\r\nPause = 1-111\r\nAn.Up = 10-4003\r\n", File.ReadAllText(file));
            Check.Equal(bom, File.ReadAllBytes(file) is [0xEF, 0xBB, 0xBF, ..], bom ? "the mark is kept" : "no mark is added");
        }
    }

    // As PCSX2 writes it: a line for each input of a control, the same key repeated, blank lines
    // between sections, and no line for a control with nothing
    const string Pcsx2Ini = """
        [UI]
        SetupWizardIncomplete = false

        [Pad1]
        Type = DualShock2
        Deadzone = 0
        Up = Keyboard/Up
        Cross = Keyboard/K
        Cross = SDL-0/FaceSouth
        Circle = Keyboard/L
        L2 = Keyboard/1


        [Pad2]
        Type = None


        [USB1]
        Type = None
        """;

    [Test, DisplayName("PCSX2 and DuckStation: a control's inputs are lines with the same key, read as one value and written back as lines")]
    public void RepeatedLinesAreReadAndWritten()
    {
        using var tmp = new Temp();
        var def = Config.Load(Shipped).Emulator("pcsx2");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.ini"), "");
        var file = Path.Combine(tmp.Path, "inis", "PCSX2.ini");
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, string.Join(Environment.NewLine, Pcsx2Ini.Split('\n').Select(l => l.Trim())) + Environment.NewLine);
        var original = File.ReadAllLines(file);

        var p1 = IniEmulator.Read(def, "dualshock2", tmp.Path, 1);
        Check.Equal(file, p1.File);
        Check.Equal("Keyboard/K | SDL-0/FaceSouth", p1.Map["Cross"], "both lines, in the file's order");
        Check.Equal("Keyboard/Up", p1.Map["Up"]);
        Check.True(!p1.Map.ContainsKey("Type") && !p1.Map.ContainsKey("Deadzone"), "only controls are read");
        Check.True(p1.Plugged, "port 1 has a DualShock 2");
        Check.True(!IniEmulator.Read(def, "dualshock2", tmp.Path, 2).Plugged, "port 2's Type is None");

        IniEmulator.WriteMany(def, "dualshock2", tmp.Path,
        [
            new(1, "Cross", "SDL-0/FaceSouth | Keyboard/Space | Pointer-0/LeftButton"),       // three lines where there were two
            new(1, "Circle", ""),                                                             // nothing: no line
            new(1, "Start", "Keyboard/Return"),                                               // a control with no line yet
            new(2, "Up", "SDL-1/DPadUp | Keyboard/Numpad8"),
        ]);
        var now = File.ReadAllLines(file).ToList();
        string[] want =
        [
            "[UI]", "SetupWizardIncomplete = false", "",
            "[Pad1]", "Type = DualShock2", "Deadzone = 0", "Up = Keyboard/Up",
            "Cross = SDL-0/FaceSouth", "Cross = Keyboard/Space", "Cross = Pointer-0/LeftButton",
            "L2 = Keyboard/1", "Start = Keyboard/Return", "", "",
            "[Pad2]", "Type = None", "Up = SDL-1/DPadUp", "Up = Keyboard/Numpad8", "", "",
            "[USB1]", "Type = None",
        ];
        Check.True(now.SequenceEqual(want), "the file is:\n          " + string.Join("\n          ", now));
        Check.Equal("SDL-1/DPadUp | Keyboard/Numpad8", IniEmulator.Read(def, "dualshock2", tmp.Path, 2).Map["Up"]);

        // DuckStation's file is the same form, in its own folder, with its own names
        var ds = Config.Load(Shipped).Emulator("duckstation");
        File.WriteAllText(Path.Combine(tmp.Path, "portable.txt"), "");
        File.WriteAllText(Path.Combine(tmp.Path, "settings.ini"), Lines("[Pad1]\nCross = Keyboard/K\nCross = SDL-0/A\nUp = Keyboard/UpArrow"));
        var d1 = IniEmulator.Read(ds, "analog", tmp.Path, 1);
        Check.Equal(Path.Combine(tmp.Path, "settings.ini"), d1.File);
        Check.Equal("Keyboard/K | SDL-0/A", d1.Map["Cross"]);
        Check.True(d1.Plugged && !IniEmulator.Read(ds, "analog", tmp.Path, 2).Plugged, "with no Type line, port 1 has a controller and port 2 none");
    }

    static string Lines(string text) => string.Join(Environment.NewLine, text.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0)) + Environment.NewLine;
    static string ReplaceFirst(string text, string old, string with)
    {
        var at = text.IndexOf(old, StringComparison.Ordinal);
        if (at < 0) throw new Failed($"the test expected to find {old} in a config file");
        return text[..at] + with + text[(at + old.Length)..];
    }
    static void Copy(string from, string to)
    {
        foreach (var file in Directory.EnumerateFiles(from, "*", SearchOption.AllDirectories))
        {
            var dest = Path.Combine(to, Path.GetRelativePath(from, file));
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            File.Copy(file, dest, true);
        }
    }
}
