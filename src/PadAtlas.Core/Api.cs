using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using PadAtlas.Core.Emulators;

namespace PadAtlas.Core;

/// <summary>
/// The app's whole behaviour as a small JSON API. The window's page calls it; the command-line
/// tool calls the same methods, so everything can be tested without the window.
/// </summary>
public class Api
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    readonly Settings _settings = Settings.Load();
    Config _config = null!;

    public Api()
    {
        Backups.Keep = Math.Clamp(_settings.BackupsKept, 5, 1000);
        VirtualPad.Enabled = _settings.SteamAsXbox;
        LoadConfig();
    }

    /// <summary>This app's version, as the build stamped it.</summary>
    public static string AppVersion { get; } =
        typeof(Api).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "unknown";

    /// <summary>What is running this: "Windows app" or "web host". Shown on the About card and in the diagnostics.</summary>
    public string Host { get; set; } = "Windows app";

    /// <summary>
    /// The key a browser must send to use the web host, kept in the user's settings so the address
    /// stays the same between runs. Made the first time it is asked for.
    /// </summary>
    public string WebKey()
    {
        if (string.IsNullOrEmpty(_settings.WebKey))
        {
            _settings.WebKey = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            _settings.Save();
        }
        return _settings.WebKey;
    }

    /// <summary>Shows a folder picker and returns the chosen folder, or null if cancelled. Set by the window.</summary>
    public Func<string, string?>? PickFolder { get; set; }

    sealed record Install(string Path, string Version, bool Found);
    sealed record EmulatorInfo(string Id, string Name, string Path, bool Found, string Version, List<Install> Installs);
    sealed record Request
    {
        public string? Id { get; init; }
        public bool On { get; init; }
        public string? Path { get; init; }
        public string? Game { get; init; }
        public string? Tag { get; init; }
        public long Mask { get; init; }
        public string? Token { get; init; }
        public string? SeqType { get; init; }
        public string? Seq { get; init; }
        public string? Scope { get; init; }
        public string? Type { get; init; }
        public int Port { get; init; } = 1;
        public string? Key { get; init; }
        public string? Value { get; init; }
        public string? Device { get; init; }
        public string? Mode { get; init; }
        public bool Install { get; init; }
        public string? Name { get; init; }
        public string? Text { get; init; }
        public int Buttons { get; init; }
        public Dictionary<string, double[]>? Layout { get; init; }
        public string? Controller { get; init; }
        public string? Seen { get; init; }
        public Dictionary<string, string>? Keys { get; init; }
        public List<Mame.GeneralWrite>? Writes { get; init; }
        public List<IniEmulator.Change>? Changes { get; init; }
    }

    /// <summary>The requests that change something. These are the ones the log records.</summary>
    static readonly HashSet<string> Changes =
    [
        "/api/setpath", "/api/browse", "/api/install/remove", "/api/install/add", "/api/config/import", "/api/mame/write",
        "/api/mame/mouse", "/api/mame/plugin", "/api/mame/writegeneral", "/api/ini/write", "/api/ini/writemany", "/api/controller/save", "/api/backups/restore",
        "/api/device/save", "/api/input/xbox",
    ];

    public async Task<(int Status, string Body)> HandleAsync(string path, string body)
    {
        var route = path.TrimEnd('/');
        static (int, string) Failure(int status, string error) => (status, JsonSerializer.Serialize(new { error }, Json));
        try
        {
            var req = string.IsNullOrWhiteSpace(body) ? new Request() : JsonSerializer.Deserialize<Request>(body, Json)!;
            object result = route switch
            {
                "/api/config" => ConfigForPage(),
                "/api/state" => State(),
                "/api/browse" => Browse(req),
                "/api/setpath" => SetPath(req.Id, req.Path),
                "/api/install/remove" => RemoveInstall(req.Id, req.Path),
                "/api/install/add" => AddInstall(req.Id, req.Path),
                "/api/scan" => await Scan(req),
                "/api/config/reload" => ReloadConfig(),
                "/api/config/import" => ImportConfig(req),
                "/api/mame/read" => await MameRead(req.Game),
                "/api/mame/write" => await MameWrite(req),
                "/api/mame/writegeneral" => await MameWriteGeneral(req),
                "/api/mame/mouse" => await MameMouse(req),
                "/api/mame/plugin" => MamePlugin(req),
                "/api/ini/read" => IniEmulator.Read(Ini(req.Id), req.Type, Dir(req.Id), req.Port),
                "/api/ini/write" => IniWrite(req),
                "/api/ini/writemany" => IniWriteMany(req),
                "/api/controller/save" => SaveController(req),
                "/api/device/save" => SaveDevice(req),
                "/api/backups" => BackupList(req.Id),
                "/api/backups/restore" => RestoreBackup(req),
                "/api/about" => About(),
                "/api/diagnostics" => new { text = Diagnostics() },
                "/api/input" => Input(),
                "/api/input/direct" => InputDirect(),
                "/api/input/xbox" => SetXbox(req.On),
                _ => throw new AppException("Unknown request."),
            };
            if (Changes.Contains(route)) Log.Info($"{route} {req.Id ?? req.Game ?? req.Name}: done");
            return (200, JsonSerializer.Serialize(result, Json));
        }
        catch (AppException e)
        {
            if (Changes.Contains(route)) Log.Info($"{route}: refused: {e.Message}");
            return Failure(400, e.Message);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            Log.Warn($"{route}: {e.Message}", e);
            return Failure(500, e.Message);
        }
        catch (Exception e)
        {
            // Not expected, so a bug: the user is told where the details are, and the details go in the log
            Log.Error($"{route}: {e.GetType().Name}", e);
            return Failure(500, $"Something went wrong ({e.GetType().Name}). The details are in the log, in {Log.Folder}.");
        }
    }

    void LoadConfig()
    {
        _config = Config.Load();
        if (_config.Emulators.FirstOrDefault(e => e.Adapter == "mame") is { } mame)
        {
            Mame.ExeNames = [.. mame.Exe];
            Mame.HomeTemplate = mame.ConfigFolders.FirstOrDefault();
        }
    }

    /// <summary>The controllers plugged into this computer and what is pressed on them now. Changes nothing, so it needs no turn-taking.</summary>
    public static object Input() => new { pads = HostInput.Read() };

    /// <summary>Only the controllers PadAtlas reads itself (a Steam Controller), which the browser beside it can't see.</summary>
    /// xbox: whether a Steam Controller is showing as an Xbox controller instead, or why not (VirtualPad.Status).
    public static object InputDirect() => new { pads = HostInput.ReadDirect(), xbox = VirtualPad.Status };

    /// <summary>Everything in the config folder, for the page: it draws both sides from this.</summary>
    object ConfigForPage() => new
    {
        _config.Keys,
        _config.Controllers,
        _config.Emulators,
        _config.Drawings,
        _config.Problems,
        folders = new { app = Config.AppFolder, user = Config.UserFolder },
    };

    static string? Exe(EmulatorDef def, string dir) => def.Adapter == "mame" ? Mame.FindExe(dir) : IniEmulator.FindExe(def, dir);
    static string Version(EmulatorDef def, string dir) => def.Adapter == "mame" ? Mame.Version(dir) : IniEmulator.Version(def, dir);

    EmulatorDef Ini(string? id)
    {
        var def = _config.Emulator(id);
        return def.Adapter == "ini" ? def : throw new AppException("Unknown request.");
    }

    string Dir(string? id)
    {
        var def = _config.Emulator(id);
        if (!_settings.EmulatorPaths.TryGetValue(def.Id, out var dir) || Exe(def, dir) is null)
            throw new AppException($"Choose the folder where {def.Name} is installed first.");
        return dir;
    }

    object State()
    {
        EmulatorInfo Info(EmulatorDef def)
        {
            _settings.EmulatorPaths.TryGetValue(def.Id, out var dir);
            var installs = _settings.Installs.GetValueOrDefault(def.Id, []).Select(p => new Install(p, Version(def, p), Exe(def, p) is not null)).ToList();
            return new EmulatorInfo(def.Id, def.Name, dir ?? "", dir is not null && Exe(def, dir) is not null, dir is null ? "" : Version(def, dir), installs);
        }
        var emulators = _config.Emulators.Select(Info).ToList();
        var mame = emulators.FirstOrDefault(e => e.Id == Mame.Id);
        // canBrowse: whether this host can show a folder picker (the window can; a browser has to be told the folder)
        return new
        {
            emulators,
            mameGames = mame is { Found: true } ? Mame.GamesWithSettings(mame.Path) : [],
            canBrowse = PickFolder is not null,
            canImport = CanImport,
            system = Config.SystemName,
            hostInput = HostInput.Available,
            hostName = Environment.MachineName,
            settingsNote = _settings.Note,
            devices = _settings.Devices,
            mamePlugin = mame is { Found: true } && Mame.PluginInstalled(mame.Path)
        };
    }

    object Browse(Request req)
    {
        var def = _config.Emulator(req.Id);
        var dir = PickFolder?.Invoke($"Choose the folder that contains {def.Exe[0]}");
        return dir is null ? State() : SetPath(def.Id, dir);
    }

    object SetPath(string? id, string? dir)
    {
        var def = _config.Emulator(id);
        if (string.IsNullOrWhiteSpace(dir)) throw new AppException("Unknown emulator.");
        if (Exe(def, dir) is null) throw new AppException($"{def.Exe[0]} isn't in that folder.");
        _settings.Use(def.Id, dir);
        _settings.Save();
        return State();
    }

    /// <summary>
    /// Forgets one copy of an emulator. Nothing on disk is touched. If it was the copy in use, the
    /// next one that is still there takes over; with none left the emulator is no longer set up.
    /// </summary>
    object RemoveInstall(string? id, string? dir)
    {
        var def = _config.Emulator(id);
        if (string.IsNullOrWhiteSpace(dir)) throw new AppException("Unknown request.");
        _settings.Forget(def.Id, dir, p => Exe(def, p) is not null);
        _settings.Save();
        return State();
    }

    /// <summary>Adds a copy without disturbing the one in use, unless there is none that works.</summary>
    object AddInstall(string? id, string? dir)
    {
        var def = _config.Emulator(id);
        if (string.IsNullOrWhiteSpace(dir)) throw new AppException("Unknown request.");
        if (Exe(def, dir) is null) throw new AppException($"{def.Exe[0]} isn't in that folder.");
        var use = !_settings.EmulatorPaths.TryGetValue(def.Id, out var now) || Exe(def, now) is null;
        _settings.Add(def.Id, dir, use);
        _settings.Save();
        return State();
    }

    /// <summary>
    /// Whether config files may be added through the API. A config file says which files an
    /// emulator's settings are in, so the web host turns this off when other devices can reach it.
    /// </summary>
    public bool CanImport { get; set; } = true;

    /// <summary>Reads the config folders again, so a file added or changed by hand is picked up without a restart.</summary>
    object ReloadConfig()
    {
        LoadConfig();
        return new { config = ConfigForPage(), state = State() };
    }

    /// <summary>Adds an emulator, controller or drawing file to the user's config folder and loads it.</summary>
    object ImportConfig(Request r)
    {
        if (!CanImport) throw new AppException("A config file can only be added on the computer PadAtlas is running on.");
        var (file, replaced) = Config.Import(r.Name ?? "", r.Text ?? "");
        LoadConfig();
        return new { file, replaced, config = ConfigForPage(), state = State() };
    }

    sealed record FoundInfo(string Id, string Name, string Path, string Version, string Source, string? Via);

    /// <summary>
    /// Looks for emulators and says what was found; nothing is added. With no folder it looks at
    /// what is running and in the usual places. "path" is a folder to look in instead, and the mode
    /// "pick" asks the user for that folder (the window can; a browser sends the path).
    /// </summary>
    async Task<object> Scan(Request r)
    {
        string? folder = null;
        if (r.Mode == "pick")
        {
            folder = PickFolder?.Invoke("Choose a folder to look in for emulators");
            if (folder is null) return new { found = Array.Empty<FoundInfo>(), cancelled = true };
        }
        else if (!string.IsNullOrWhiteSpace(r.Path)) folder = r.Path.Trim();
        if (folder is not null && !(Path.IsPathFullyQualified(folder) && Directory.Exists(folder)))
            throw new AppException("That folder wasn't found on the computer PadAtlas is running on.");

        var (defs, places) = (_config.Emulators.ToList(), _config.Places.ToList());
        // Off the caller's thread: a big folder takes a while, and MAME is run to ask its version
        return await Task.Run(() =>
        {
            var (found, cut) = Finder.Scan(defs, folder, places);
            return new { found = found.Select(f => new FoundInfo(f.Def.Id, f.Def.Name, f.Path, Version(f.Def, f.Path), f.Source, f.Via)).ToList(), folder, cut, depth = Finder.MaxDepth };
        });
    }

    async Task<object> MameRead(string? game)
    {
        var now = await Mame.ReadAsync(Dir(Mame.Id), game ?? "");
        return new { game, now.Fields, now.Devices };
    }

    async Task<object> MameWrite(Request r)
    {
        var dir = Dir(Mame.Id);
        var (backup, now) = await Mame.WriteAsync(dir, r.Game ?? "", r.Tag ?? "", r.Mask, r.Token ?? "",
                                                  r.SeqType ?? "", r.Seq ?? "", r.Scope ?? "game");
        return new { game = r.Game, now.Fields, now.Devices, backup };
    }

    /// <summary>Several changes to MAME's general controls in one go (Mame.WriteGeneralAsync).</summary>
    async Task<object> MameWriteGeneral(Request r)
    {
        var (backup, now) = await Mame.WriteGeneralAsync(Dir(Mame.Id), r.Writes ?? []);
        return new { game = "", now.Fields, now.Devices, backup };
    }

    /// <summary>Turns the mouse off or on in MAME, for one game or (with no game) for all, then reads the result back.</summary>
    async Task<object> MameMouse(Request r)
    {
        var dir = Dir(Mame.Id);
        var file = Mame.SetMouse(dir, r.Game ?? "", r.Mode ?? "");
        var now = await Mame.ReadAsync(dir, r.Game ?? "");
        return new { game = r.Game, now.Fields, now.Devices, file };
    }

    /// <summary>Adds the in-game controls overlay to MAME, or takes it out.</summary>
    object MamePlugin(Request r)
    {
        Mame.SetPlugin(Dir(Mame.Id), r.Install, _config.Controllers);
        return State();
    }

    // ---- Backups: the copies kept before each change, and putting one back ----------------------
    static List<(string Folder, BackupInfo Copy)> CopiesKept(EmulatorDef def, string dir) => def.Adapter == "mame"
        ? [.. Mame.CopiesKept(dir).Select(c => (Mame.BackupFolder(dir), c))]
        : IniEmulator.CopiesKept(def, dir);

    /// <summary>The copies kept of one emulator's files, newest first.</summary>
    object BackupList(string? id)
    {
        var def = _config.Emulator(id);
        var copies = CopiesKept(def, Dir(def.Id));
        return new
        {
            id = def.Id,
            kept = Backups.Keep,
            total = copies.Count,
            backups = copies.Take(200).Select(c => new { c.Copy.Name, c.Copy.Original, when = c.Copy.When.ToString("s", CultureInfo.InvariantCulture), c.Copy.Size }),
        };
    }

    /// <summary>
    /// Puts one of an emulator's files back as it was in a copy. The copy is found in the list by
    /// its name and the file it belongs to, so nothing outside that list can be named.
    /// </summary>
    object RestoreBackup(Request r)
    {
        var def = _config.Emulator(r.Id);
        var (folder, copy) = CopiesKept(def, Dir(def.Id)).FirstOrDefault(c => c.Copy.Name == r.Name && c.Copy.Original == r.Path);
        if (copy is null) throw new AppException("That backup isn't there any more.");
        if (def.Adapter == "mame") Mame.RefuseIfRunning(); else IniEmulator.RefuseIfRunning(def);
        Backups.Restore(folder, copy);
        Log.Info($"restored {copy.Original} from {copy.Name}");
        return BackupList(def.Id);
    }

    // ---- About this app, and what to paste into a bug report -------------------------------------
    object About() => new { version = AppVersion, host = Host, licence = "MIT", logFolder = Log.Folder, settingsNote = _settings.Note };

    /// <summary>
    /// What a bug report needs, as text to copy: versions, what is set up, config problems and the
    /// end of the log. The user's own folder is written as "~", so their name isn't in it.
    /// </summary>
    public string Diagnostics()
    {
        var text = new StringBuilder();
        text.AppendLine(CultureInfo.InvariantCulture, $"PadAtlas {AppVersion} ({Host})");
        text.AppendLine(CultureInfo.InvariantCulture, $"System: {RuntimeInformation.OSDescription}, {RuntimeInformation.OSArchitecture}");
        text.AppendLine(CultureInfo.InvariantCulture, $"Runtime: {RuntimeInformation.FrameworkDescription}");
        text.AppendLine(CultureInfo.InvariantCulture, $"Settings: version {_settings.Version}{(_settings.Note is null ? "" : ", " + _settings.Note)}");
        text.AppendLine(CultureInfo.InvariantCulture, $"Config: {_config.Controllers.Count} controllers, {_config.Emulators.Count} emulators, {_config.Drawings.Count} drawings, {_config.Problems.Count} problems");
        foreach (var problem in _config.Problems) text.AppendLine(CultureInfo.InvariantCulture, $"  {problem}");
        text.AppendLine("Emulators:");
        foreach (var def in _config.Emulators)
        {
            var found = _settings.EmulatorPaths.TryGetValue(def.Id, out var dir) && Exe(def, dir) is not null;
            text.AppendLine(CultureInfo.InvariantCulture, $"  {def.Name}: {(found ? "version " + (Version(def, dir!) is { Length: > 0 } version ? version : "unknown") : dir is null ? "not set up" : "folder set, program not found")}");
        }
        text.AppendLine("Recent log:");
        foreach (var line in Log.Tail(40)) text.AppendLine(CultureInfo.InvariantCulture, $"  {line}");
        var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        return profile.Length > 3 ? text.ToString().Replace(profile, "~", StringComparison.OrdinalIgnoreCase) : text.ToString();
    }

    IniPad IniWrite(Request r)
    {
        var def = Ini(r.Id);
        var dir = Dir(r.Id);
        IniEmulator.Write(def, r.Type, dir, r.Port, r.Key ?? "", r.Value ?? "", string.IsNullOrWhiteSpace(r.Device) ? null : r.Device);
        return IniEmulator.Read(def, r.Type, dir, r.Port);
    }

    /// <summary>Writes what waited for Update in one go, then reads back every port it touched.</summary>
    List<IniPad> IniWriteMany(Request r)
    {
        var def = Ini(r.Id);
        var dir = Dir(r.Id);
        var changes = r.Changes ?? [];
        IniEmulator.WriteMany(def, r.Type, dir, changes);
        return [.. changes.Select(c => c.Port).Distinct().Order().Select(p => IniEmulator.Read(def, r.Type, dir, p))];
    }

    /// <summary>The user's choice to show a Steam Controller to Windows as an Xbox controller (VirtualPad.cs), kept in the settings.</summary>
    object SetXbox(bool on)
    {
        _settings.SteamAsXbox = on;
        _settings.Save();
        VirtualPad.Enabled = on;
        return new { xbox = VirtualPad.Status };
    }

    /// <summary>Keeps the user's name for a device and the controller file chosen for it, and returns them all.</summary>
    object SaveDevice(Request r)
    {
        _settings.SetDevice(r.Key, r.Name, r.Controller, r.Seen, r.Keys);
        _settings.Save();
        return new { devices = _settings.Devices };
    }

    /// <summary>Saves a controller's layout as a config file of the user's, and loads the config again so it is in use.</summary>
    object SaveController(Request r)
    {
        var file = Config.SaveController(r.Name ?? "", r.Buttons, r.Layout ?? []);
        LoadConfig();
        // The overlay in MAME draws from a copy of the layouts, so that copy is brought up to date
        if (_settings.EmulatorPaths.TryGetValue(Mame.Id, out var mame) && Mame.PluginInstalled(mame))
            try { Mame.SetPlugin(mame, true, _config.Controllers); } catch (AppException) { /* MAME is running: it is refreshed next time */ }
        return new { file, config = ConfigForPage() };
    }
}
