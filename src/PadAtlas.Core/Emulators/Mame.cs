using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;

namespace PadAtlas.Core.Emulators;

/// <summary>
/// One player input, with what it is mapped to now. For a game it is one of the game's inputs
/// (Tag and Mask identify it); for MAME's general controls Tag is "*" and Token alone identifies it.
/// </summary>
public record MameField(
    string Tag, long Mask, string Token, string Name, bool Analog,
    Dictionary<string, string> Seq, Dictionary<string, string> Def);

/// <summary>
/// An input device as MAME numbers it: class is joystick, keyboard, mouse or lightgun; index starts at 1.
/// Items are its buttons and axes (BUTTON1, XAXIS, ...), left empty for keyboards.
/// </summary>
public record MameDevice(string Class, int Index, string Name, bool Enabled, List<string> Items);

public record MameSnapshot(List<MameField> Fields, List<MameDevice> Devices);

/// <summary>
/// Reads and changes MAME input mappings by running MAME itself with a small Lua script.
/// MAME reports the real inputs (including its built-in defaults, which are not in any file)
/// and writes its own cfg files on exit, so this never has to produce MAME's file format.
/// </summary>
public static partial class Mame
{
    public const string Id = "mame";
    static readonly System.Text.Json.JsonSerializerOptions Indented = new() { WriteIndented = true };
    /// <summary>The program's file names, from the emulator's config file.</summary>
    public static string[] ExeNames { get; set; } = ["mame.exe", "mame64.exe"];
    /// <summary>
    /// Where MAME keeps its cfg folder and mame.ini, from the emulator's config file ("configFolders").
    /// Null means beside the program, which is how MAME is used on Windows.
    /// </summary>
    public static string? HomeTemplate { get; set; }
    static string Home(string dir) => HomeTemplate is null ? dir : IniEmulator.Expand(HomeTemplate, dir);

    static readonly string[] SeqTypes = ["standard", "increment", "decrement"];
    /// <summary>A machine built into MAME that needs no ROMs, run when only the general controls are wanted.</summary>
    const string Carrier = "pong";

    [GeneratedRegex("^[a-z0-9_]{1,24}$")] private static partial Regex GameRx();
    [GeneratedRegex("^[A-Z0-9_ ]{0,400}$")] private static partial Regex SeqRx();
    [GeneratedRegex(@"^[A-Z]+CODE_\d+_UNKNOWN\w*$")] private static partial Regex UnknownRx();
    [GeneratedRegex(@"^[:A-Za-z0-9_.\-]{1,80}$")] private static partial Regex TagRx();
    [GeneratedRegex("^[A-Z0-9_]{1,40}$")] private static partial Regex TokenRx();

    public static string? FindExe(string dir) =>
        ExeNames.Select(n => Path.Combine(dir, n)).FirstOrDefault(File.Exists);

    static readonly ConcurrentDictionary<string, string> Versions = new();
    /// <summary>MAME's version, for example "0.289", or "" if it couldn't be read.</summary>
    public static string Version(string dir)
    {
        var exe = FindExe(dir);
        if (exe is null) return "";
        return Versions.GetOrAdd($"{exe}|{File.GetLastWriteTimeUtc(exe).Ticks}", _ =>
        {
            try
            {
                var psi = new ProcessStartInfo(exe, "-version")
                { WorkingDirectory = Home(dir), UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                using var p = Process.Start(psi);
                if (p is null) return "";
                var read = p.StandardOutput.ReadToEndAsync();
                if (!p.WaitForExit(10000)) { p.Kill(true); return ""; }
                return read.Result.Split([' ', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "";
            }
            catch (Exception e) when (e is System.ComponentModel.Win32Exception or IOException or InvalidOperationException) { return ""; }
        });
    }

    /// <summary>Games that already have their own settings file, as suggestions.</summary>
    public static List<string> GamesWithSettings(string dir)
    {
        var cfg = Path.Combine(Home(dir), "cfg");
        if (!Directory.Exists(cfg)) return [];
        return Directory.GetFiles(cfg, "*.cfg").Select(f => Path.GetFileNameWithoutExtension(f)!)
            .Where(n => n != "default" && n != Carrier && GameRx().IsMatch(n)).OrderBy(n => n).ToList();
    }

    const string LuaCommon = """
        local io = manager.machine.ioport
        local inp = manager.machine.input
        local function player_of(tok) return tonumber(tok:match("^P(%d+)_") or tok:match("^START(%d+)$") or tok:match("^COIN(%d+)$")) end
        local function each_field(fn)
          for tag, port in pairs(io.ports) do
            for name, f in pairs(port.fields) do
              local tok = io:input_type_to_token(f.type, f.player)
              if player_of(tok) then fn(tag, name, f, tok) end
            end
          end
        end
        -- MAME's general controls: one entry per input type and player, whatever the game
        local function each_type(fn)
          for _, t in pairs(io.types) do
            local tok = io:input_type_to_token(t.type, t.player)
            local p = player_of(tok)
            -- only the ordinary player controls: asking MAME about some of its other types crashes it
            local g = tok:gsub("^P%d+_", ""):gsub("%d+$", "")
            local ordinary = g == "START" or g == "COIN" or g == "BUTTON" or g == "PEDAL" or g:match("^JOYSTICK") or g:match("^PADDLE") or g:match("^DIAL")
              or g:match("^POSITIONAL") or g:match("^TRACKBALL_") or g:match("^AD_STICK_") or g:match("^LIGHTGUN_") or g:match("^MOUSE_")
            if p and p <= 4 and ordinary then fn(t, tok) end
          end
        end
        local function seqs(parts, get)
          for _, s in ipairs({ "standard", "increment", "decrement" }) do parts[#parts + 1] = get(s) end
        end
        local function print_devices()
          pcall(function()
            for cname, class in pairs(inp.device_classes) do
              for _, dev in pairs(class.devices) do
                local items = {}
                if cname ~= "keyboard" then
                  for _, item in pairs(dev.items) do items[#items + 1] = (inp:code_to_token(item.code):gsub("^%u+_%d+_", "")) end
                end
                print(table.concat({ "PADATLAS", "DEVICE", cname, tostring(dev.devindex + 1), dev.name, class.enabled and "1" or "0", table.concat(items, ",") }, "\t"))
              end
            end
          end)
        end

        """;

    // One line per input: tag, mask, token, name, analog, 3 current seqs, 3 default seqs
    const string LuaReadGame = """
        local done = false
        padatlas_sub = emu.add_machine_frame_notifier(function()
          if done then return end
          done = true

        """ + LuaCommon + """
          each_field(function(tag, name, f, tok)
            local parts = { "PADATLAS", "FIELD", tag, tostring(f.mask), tok, name, f.is_analog and "1" or "0" }
            seqs(parts, function(s) return inp:seq_to_tokens(f:input_seq(s)) end)
            seqs(parts, function(s) return inp:seq_to_tokens(f:default_input_seq(s)) end)
            print(table.concat(parts, "\t"))
          end)
          print_devices()
          print("PADATLAS\tDONE")
          manager.machine:exit()
        end)
        """;

    const string LuaReadGeneral = LuaCommon + """
        each_type(function(t, tok)
          local parts = { "PADATLAS", "FIELD", "*", "0", tok, tostring(t.name), t.is_analog and "1" or "0" }
          seqs(parts, function(s) return inp:seq_to_tokens(io:type_seq(t.type, t.player, s)) end)
          seqs(parts, function(s) return "" end)
          print(table.concat(parts, "\t"))
        end)
        print_devices()
        print("PADATLAS\tDONE")
        manager.machine:exit()
        """;

    // {0} tag, {1} mask, {2} token, {3} seq type, {4} seq tokens, {5} scope ("game" or "all"), {6} the common functions
    const string LuaWriteGame = """
        local W = {{ tag = "{0}", mask = {1}, tok = "{2}", seqtype = "{3}", seq = "{4}", scope = "{5}" }}
        local done = false
        padatlas_sub = emu.add_machine_frame_notifier(function()
          if done then return end
          done = true
        {6}
          local found = false
          each_field(function(tag, name, f, tok)
            if found or tag ~= W.tag or f.mask ~= W.mask or tok ~= W.tok then return end
            found = true
            local ok, err = pcall(function()
              local seq = inp:seq_from_tokens(W.seq)
              if W.scope == "all" then io:set_type_seq(f.type, f.player, W.seqtype, seq)
              else f:set_input_seq(W.seqtype, seq) end
            end)
            print("PADATLAS\tSET\t" .. tostring(ok) .. "\t" .. tostring(err))
          end)
          if not found then print("PADATLAS\tSET\tfalse\tinput not found") end
          print("PADATLAS\tDONE")
          manager.machine:exit()
        end)
        """;

    // {0} token, {1} seq type, {2} seq tokens, {3} the common functions
    const string LuaWriteGeneral = """
        local W = {{ tok = "{0}", seqtype = "{1}", seq = "{2}" }}
        {3}
        local found = false
        each_type(function(t, tok)
          if found or tok ~= W.tok then return end
          found = true
          local ok, err = pcall(function() io:set_type_seq(t.type, t.player, W.seqtype, inp:seq_from_tokens(W.seq)) end)
          print("PADATLAS\tSET\t" .. tostring(ok) .. "\t" .. tostring(err))
        end)
        if not found then print("PADATLAS\tSET\tfalse\tinput not found") end
        print("PADATLAS\tDONE")
        manager.machine:exit()
        """;

    /// <summary>Reads a game's inputs, or MAME's general controls (players 1 to 4) when game is empty.</summary>
    public static async Task<MameSnapshot> ReadAsync(string dir, string game)
    {
        var lines = game.Length == 0 ? await RunLuaAsync(dir, Carrier, LuaReadGeneral) : await RunLuaAsync(dir, game, LuaReadGame);
        var fields = new List<MameField>();
        var devices = new List<MameDevice>();
        foreach (var line in lines)
        {
            var p = line.Split('\t');
            if (p.Length >= 7 && p[1] == "DEVICE" && int.TryParse(p[3], out var index))
                devices.Add(new MameDevice(p[2], index, p[4], p[5] == "1", [.. p[6].Split(',', StringSplitOptions.RemoveEmptyEntries)]));
            if (p.Length < 13 || p[1] != "FIELD") continue;
            fields.Add(new MameField(p[2], long.Parse(p[3], CultureInfo.InvariantCulture), p[4], p[5], p[6] == "1",
                new() { ["standard"] = p[7], ["increment"] = p[8], ["decrement"] = p[9] },
                new() { ["standard"] = p[10], ["increment"] = p[11], ["decrement"] = p[12] }));
        }
        return new MameSnapshot(fields, devices);
    }

    /// <summary>
    /// Changes one mapping, then re-reads to confirm MAME kept it. With an empty game it changes the
    /// general control named by token. Returns the backup folder and the new state.
    /// </summary>
    public static async Task<(string Backup, MameSnapshot Now)> WriteAsync(string dir, string game, string tag, long mask, string token,
        string seqType, string seq, string scope)
    {
        var general = game.Length == 0;
        if ((!general && !TagRx().IsMatch(tag)) || !TokenRx().IsMatch(token) || !SeqRx().IsMatch(seq) ||
            !SeqTypes.Contains(seqType) || scope is not ("game" or "all"))
            throw new AppException("That mapping isn't valid.");
        RefuseIfRunning();

        var backup = Backup(dir, general ? Carrier : game);
        var lines = general
            ? await RunLuaAsync(dir, Carrier, string.Format(CultureInfo.InvariantCulture, LuaWriteGeneral, token, seqType, seq.Trim(), LuaCommon))
            : await RunLuaAsync(dir, game, string.Format(CultureInfo.InvariantCulture, LuaWriteGame, tag, mask, token, seqType, seq.Trim(), scope, LuaCommon));
        var set = lines.Select(l => l.Split('\t')).FirstOrDefault(p => p.Length >= 4 && p[1] == "SET");
        if (set is null || set[2] != "true")
            throw new AppException("MAME rejected the change" + (set is { Length: > 3 } ? $": {set[3]}" : "."));

        var now = await ReadAsync(dir, game);
        var after = general ? now.Fields.FirstOrDefault(f => f.Token == token)
                            : now.Fields.FirstOrDefault(f => f.Tag == tag && f.Mask == mask && f.Token == token);
        if (after is null || Normalise(after.Seq[seqType]) != Normalise(seq))
            throw new AppException(scope == "all" && !general
                ? "Saved for all games, but this game has its own setting for that control, which still applies here."
                : "MAME didn't keep the change, which usually means that device isn't connected. The previous settings are in the backup folder.");
        return (backup, now);
    }

    /// <summary>One change to MAME's general controls, for <see cref="WriteGeneralAsync"/>.</summary>
    public record GeneralWrite(string Token, string SeqType, string Seq);
    public const int MaxWrites = 64;

    /// <summary>
    /// Several changes to MAME's general controls (all games) at once: MAME is run once to make them
    /// all and once to read them back, instead of twice for each. Refuses the lot if any is invalid;
    /// says which MAME didn't keep.
    /// </summary>
    public static async Task<(string Backup, MameSnapshot Now)> WriteGeneralAsync(string dir, IReadOnlyList<GeneralWrite> writes)
    {
        if (writes.Count is 0 or > MaxWrites || writes.Any(w => !TokenRx().IsMatch(w.Token) || !SeqRx().IsMatch(w.Seq) || !SeqTypes.Contains(w.SeqType))
            || writes.DistinctBy(w => (w.Token, w.SeqType)).Count() != writes.Count)
            throw new AppException("Those mappings aren't valid.");
        RefuseIfRunning();

        var backup = Backup(dir, Carrier);
        // Checked against the patterns above, so nothing in them can end a Lua string
        var list = string.Concat(writes.Select(w => $"{{ tok = \"{w.Token}\", seqtype = \"{w.SeqType}\", seq = \"{w.Seq.Trim()}\" }}, "));
        var lines = await RunLuaAsync(dir, Carrier, string.Format(CultureInfo.InvariantCulture, LuaWriteMany, list, LuaCommon));
        var refused = lines.Select(l => l.Split('\t')).Where(p => p.Length >= 5 && p[1] == "SET" && p[3] != "true").Select(p => $"{p[2]} ({p[4]})").ToList();
        if (refused.Count > 0) throw new AppException("MAME rejected some of the changes: " + string.Join(", ", refused));

        var now = await ReadAsync(dir, "");
        var lost = writes.Where(w => now.Fields.FirstOrDefault(f => f.Token == w.Token) is not { } f || Normalise(f.Seq[w.SeqType]) != Normalise(w.Seq))
                         .Select(w => w.Token).ToList();
        // What was asked for and what MAME answered, for whoever reads the log
        foreach (var w in writes.Where(w => lost.Contains(w.Token)))
            Log.Info($"MAME didn't keep {w.Token}: asked for \"{w.Seq}\", it has \"{now.Fields.FirstOrDefault(f => f.Token == w.Token)?.Seq[w.SeqType]}\".");
        if (lost.Count > 0)
            throw new AppException($"MAME didn't keep {string.Join(", ", lost)}, which usually means a device isn't connected. The previous settings are in the backup folder.");
        return (backup, now);
    }

    const string LuaWriteMany = """
        local W = {{ {0} }}
        {1}
        local done = {{}}
        each_type(function(t, tok)
          for i, w in ipairs(W) do
            if not done[i] and tok == w.tok then
              done[i] = true
              local ok, err = pcall(function() io:set_type_seq(t.type, t.player, w.seqtype, inp:seq_from_tokens(w.seq)) end)
              print("PADATLAS\tSET\t" .. w.tok .. "\t" .. tostring(ok) .. "\t" .. tostring(err))
            end
          end
        end)
        for i, w in ipairs(W) do
          if not done[i] then print("PADATLAS\tSET\t" .. w.tok .. "\tfalse\tinput not found") end
        end
        print("PADATLAS\tDONE")
        manager.machine:exit()
        """;

    static string Normalise(string seq)
    {
        // An input of a device that isn't connected reads as "unknown", and MAME drops it when it is
        // written back: asking for it again isn't a change MAME failed to keep
        var codes = seq.Split(" OR ").Select(c => string.Join(' ', c.Split(' ', StringSplitOptions.RemoveEmptyEntries))).Where(c => c.Length > 0 && !UnknownRx().IsMatch(c));
        var s = string.Join(" OR ", codes);
        return s == "NONE" ? "" : s;
    }

    /// <summary>
    /// Turns the mouse off, on as a mouse (trackballs, spinners) or on as a light gun (aims at the
    /// pointer), for one game (ini\game.ini) or for every game (mame.ini). Returns the file changed.
    /// </summary>
    public static string SetMouse(string dir, string game, string mode)
    {
        if (game.Length > 0 && !GameRx().IsMatch(game)) throw new AppException("That game name isn't valid.");
        var options = mode switch
        {
            "off" => new[] { ("mouse", "0"), ("lightgun", "0") },
            "mouse" => [("mouse", "1"), ("lightgun", "0")],
            // On Windows the mouse only acts as a gun through the "win32" provider; elsewhere MAME's own choice is left alone
            "gun" => OperatingSystem.IsWindows()
                ? [("mouse", "0"), ("lightgun", "1"), ("lightgunprovider", "win32"), ("lightgun_device", "lightgun")]
                : [("mouse", "0"), ("lightgun", "1"), ("lightgun_device", "lightgun")],
            _ => throw new AppException("Unknown mouse setting."),
        };
        var file = game.Length == 0 ? Path.Combine(Home(dir), "mame.ini") : Path.Combine(Home(dir), "ini", game + ".ini");
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var lines = File.Exists(file) ? File.ReadAllLines(file).ToList() : [];
        if (File.Exists(file))
        {
            Backups.Take(file, BackupFolder(dir));
        }
        foreach (var (key, value) in options)
        {
            // An ini line is the option's name, spaces, then its value
            var at = lines.FindIndex(l => l.TrimStart().StartsWith(key, StringComparison.Ordinal) && l.TrimStart().Length > key.Length && char.IsWhiteSpace(l.TrimStart()[key.Length]));
            var text = $"{key,-25} {value}";
            if (at >= 0) lines[at] = text; else lines.Add(text);
        }
        File.WriteAllLines(file, lines);
        return file;
    }

    // ---- The in-game overlay: a MAME plugin, kept in plugins\mame\padatlas beside the app ----
    static string PluginFolder(string dir) => Path.Combine(dir, "plugins", "padatlas");
    static string PluginIni(string dir) => Path.Combine(Home(dir), "plugin.ini");

    /// <summary>Whether the plugin's files are in MAME's plugins folder and plugin.ini turns it on.</summary>
    public static bool PluginInstalled(string dir) =>
        File.Exists(Path.Combine(PluginFolder(dir), "init.lua")) && File.Exists(PluginIni(dir))
        && File.ReadLines(PluginIni(dir)).Any(l => Regex.IsMatch(l, @"^\s*padatlas\s+1\s*$"));

    /// <summary>
    /// Copies the plugin into MAME's plugins folder, with where each known controller's buttons go,
    /// and turns it on in plugin.ini (or, with <paramref name="install"/> false, takes all that out again).
    /// </summary>
    public static void SetPlugin(string dir, bool install, IEnumerable<ControllerDef> controllers)
    {
        var source = Path.Combine(AppContext.BaseDirectory, "plugins", "mame", "padatlas");
        var target = PluginFolder(dir);
        if (install && !File.Exists(Path.Combine(source, "init.lua"))) throw new AppException("The plugin's files aren't beside the app.");
        if (!Directory.Exists(Path.Combine(dir, "plugins")))
            throw new AppException("MAME's plugins folder isn't beside the program here, so the plugin has to be copied by hand. See the README.");
        if (ExeNames.SelectMany(n => Process.GetProcessesByName(Path.GetFileNameWithoutExtension(n))).Any())
            throw new AppException("MAME is running. Close it first.");

        if (install)
        {
            Directory.CreateDirectory(target);
            foreach (var name in new[] { "plugin.json", "init.lua" }) File.Copy(Path.Combine(source, name), Path.Combine(target, name), true);
            var layouts = controllers.Select(c => new { name = c.Name, match = c.Match, buttons = c.Buttons, layout = c.Layout, labels = c.Labels });
            File.WriteAllText(Path.Combine(target, "layouts.json"),
                System.Text.Json.JsonSerializer.Serialize(layouts, Indented));
        }
        else if (Directory.Exists(target))
        {
            // Only the files this put there; the folder goes too if nothing else is in it
            foreach (var name in new[] { "plugin.json", "init.lua", "layouts.json" }) File.Delete(Path.Combine(target, name));
            if (!Directory.EnumerateFileSystemEntries(target).Any()) Directory.Delete(target);
        }

        var ini = PluginIni(dir);
        var lines = File.Exists(ini) ? File.ReadAllLines(ini).ToList() : [];
        if (File.Exists(ini))
        {
            Backups.Take(ini, BackupFolder(dir));
        }
        lines.RemoveAll(l => Regex.IsMatch(l, @"^\s*padatlas\s"));
        if (install) lines.Add($"{"padatlas",-25} 1");
        if (install || File.Exists(ini)) File.WriteAllLines(ini, lines);
    }

    /// <summary>Where the copies of MAME's files are kept: cfg\padatlas_backup.</summary>
    public static string BackupFolder(string dir) => Path.Combine(Home(dir), "cfg", Backups.Folder);

    /// <summary>MAME overwrites its settings when it exits, so nothing of its is changed while it runs.</summary>
    public static void RefuseIfRunning()
    {
        if (ExeNames.SelectMany(n => Process.GetProcessesByName(Path.GetFileNameWithoutExtension(n)))
                    // Our own background runs have no window; elsewhere a window can't be told apart, so any running copy counts
                    .Any(p => !OperatingSystem.IsWindows() || p.MainWindowHandle != IntPtr.Zero))
            throw new AppException("MAME is running. Close it first, because it overwrites its settings when it exits.");
    }

    /// <summary>
    /// The copies kept of MAME's files, newest first. A .cfg is a game's (or "default") in cfg; an
    /// .ini is mame.ini or plugin.ini beside it, or a game's in ini.
    /// </summary>
    public static List<BackupInfo> CopiesKept(string dir) => Backups.List(BackupFolder(dir), (name, ext) =>
        !GameRx().IsMatch(name) ? null
        : ext == ".cfg" ? Path.Combine(Home(dir), "cfg", name + ".cfg")
        : ext != ".ini" ? null
        : name is "mame" or "plugin" ? Path.Combine(Home(dir), name + ".ini")
        : Path.Combine(Home(dir), "ini", name + ".ini"));

    /// <summary>Copies the game's and the general settings files to cfg\padatlas_backup before a change.</summary>
    static string Backup(string dir, string game)
    {
        var cfg = Path.Combine(Home(dir), "cfg");
        var backup = BackupFolder(dir);
        Directory.CreateDirectory(backup);
        foreach (var name in new[] { game, "default" })
            if (name != Carrier) Backups.Take(Path.Combine(cfg, name + ".cfg"), backup);
        return backup;
    }

    static async Task<List<string>> RunLuaAsync(string dir, string game, string lua)
    {
        if (!GameRx().IsMatch(game)) throw new AppException("A MAME game name is short, lower-case letters and numbers, for example sf2ce.");
        var exe = FindExe(dir) ?? throw new AppException("MAME wasn't found in that folder.");
        var script = Path.Combine(Path.GetTempPath(), $"padatlas_{Guid.NewGuid():N}.lua");
        // MAME writes a settings file for whatever it runs; don't leave one behind for the stand-in machine
        var carrierCfg = Path.Combine(Home(dir), "cfg", Carrier + ".cfg");
        var tidy = game == Carrier && !File.Exists(carrierCfg);
        await File.WriteAllTextAsync(script, lua);
        try
        {
            var psi = new ProcessStartInfo(exe)
            {
                WorkingDirectory = Home(dir),
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            foreach (var a in new[] { game, "-video", "none", "-sound", "none", "-nothrottle", "-skip_gameinfo",
                                      "-seconds_to_run", "30", "-autoboot_script", script })
                psi.ArgumentList.Add(a);
            // These background runs draw nothing, and the overlay plugin running alongside the script can crash MAME
            if (PluginInstalled(dir)) { psi.ArgumentList.Add("-noplugin"); psi.ArgumentList.Add("padatlas"); }
            using var p = Process.Start(psi) ?? throw new AppException("MAME couldn't be started.");
            var outTask = p.StandardOutput.ReadToEndAsync();
            var errTask = p.StandardError.ReadToEndAsync();
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(90));
            try { await p.WaitForExitAsync(cts.Token); }
            catch (OperationCanceledException) { p.Kill(true); throw new AppException("MAME took too long to respond."); }

            var lines = (await outTask).Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.StartsWith("PADATLAS\t", StringComparison.Ordinal)).ToList();
            if (!lines.Any(l => l == "PADATLAS\tDONE"))
            {
                var said = (await errTask).Split('\n').Select(l => l.Trim()).Where(l => l.Trim('-', '=', ' ').Length > 0).Take(4).ToList();
                var why = said.Count == 0 ? null : string.Join(" ", said);      // rule lines say nothing
                throw new AppException(game == Carrier
                    ? "MAME couldn't report its general controls." + (why is null ? "" : $" It said: {why}")
                    : $"MAME couldn't start \"{game}\"." + (why is null ? "" : $" It said: {why}"));
            }
            return lines;
        }
        finally
        {
            File.Delete(script);
            if (tidy && File.Exists(carrierCfg)) File.Delete(carrierCfg);
        }
    }
}
