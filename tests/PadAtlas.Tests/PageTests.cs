// Tests of the page itself, in a real browser. The web host is started on a spare port with a
// settings folder of the test's own (PADATLAS_HOME), pointing at pretend Dolphin, RetroArch and Supermodel
// folders, and a headless Edge or Chrome is driven over its debugging connection. The tests are
// the page/*.test.js files. MAME can't be pretended with a folder, so for those tests the page's
// MAME requests are answered from what a real MAME reported (page/mame-mock.js, page/fixtures).
//
// No browser, or no built web host: the tests that need one are skipped, and say so.
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;

namespace PadAtlas.Tests;

public sealed class PageTests
{
    const string Key = "page-test-key";

    // One web host and one browser for the whole class: started before its first test, stopped after its last
    static Sandbox? _box;
    static Process? _web, _browser;
    static Cdp? _cdp;
    static HttpClient? _http;
    static string _origin = "", _helpers = "", _mock = "";
    static string? _noHost, _noBrowser, _injected;
    static int _visit, _debugPort;

    [Before(Class)]
    public static void Start()
    {
        var host = FindWebHost();
        if (host is null) { _noHost = _noBrowser = "the web host isn't built: build src/PadAtlas.Web first"; return; }
        try
        {
            _box = new Sandbox();
            var port = FreePort();
            _origin = $"http://localhost:{port}";
            _web = StartWebHost(host, port, _box);
            _http = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };

            var browser = FindBrowser();
            if (browser is null) { _noBrowser = "no Edge or Chrome was found: set PADATLAS_BROWSER to one"; return; }
            _browser = StartBrowser(browser, _box, out _debugPort);
            _cdp = Cdp.Connect(_debugPort);
            _cdp.Send("Emulation.setDeviceMetricsOverride", new { width = 1500, height = 1100, deviceScaleFactor = 1, mobile = false });

            var page = Path.Combine(AppContext.BaseDirectory, "page");
            _helpers = File.ReadAllText(Path.Combine(page, "helpers.js"));
            string Fixture(string name) => File.ReadAllText(Path.Combine(page, "fixtures", name));
            _mock = $"const KEY = {JsonSerializer.Serialize(Key)}; const FIXTURES = {{ general: {Fixture("mame-general.json")}, sf2ce: {Fixture("mame-sf2ce.json")}, vr: {Fixture("mame-vr.json")} }};\n"
                    + File.ReadAllText(Path.Combine(page, "mame-mock.js"));
        }
        catch { Stop(); throw; }
    }

    [After(Class)]
    public static void Stop()
    {
        _cdp?.Dispose();
        // The process that was started can hand over to another and exit, so killing it is not enough:
        // the browser is asked to close itself first
        if (_debugPort != 0) Cdp.CloseBrowser(_debugPort);
        _debugPort = 0;
        _http?.Dispose();
        foreach (var p in new[] { _browser, _web })
            try { if (p is { HasExited: false }) { p.Kill(true); p.WaitForExit(5000); } } catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
        _box?.Dispose();
        (_cdp, _http, _browser, _web, _box) = (null, null, null, null, null);
    }

    // ---- The web host on its own -------------------------------------------------------------
    static HttpClient Http()
    {
        if (_noHost is not null) Skip.Test(_noHost);
        return _http!;
    }

    static HttpResponseMessage Post(string path, string? key, string type = "application/json", string body = "{}")
    {
        var req = new HttpRequestMessage(HttpMethod.Post, _origin + path) { Content = new StringContent(body, Encoding.UTF8, type) };
        if (key is not null) req.Headers.Add("X-PadAtlas-Key", key);
        return Http().Send(req);
    }

    [Test, DisplayName("web host: serves the page and its files")]
    public async Task WebHostServesThePage()
    {
        var http = Http();
        var index = await http.GetAsync(_origin + "/");
        Check.Equal(HttpStatusCode.OK, index.StatusCode);
        Check.True((await index.Content.ReadAsStringAsync()).Contains("<title>PadAtlas</title>"), "index.html");
        Check.Equal(HttpStatusCode.OK, (await http.GetAsync(_origin + "/js/main.js")).StatusCode);
        Check.Equal(HttpStatusCode.OK, (await http.GetAsync(_origin + "/style.css")).StatusCode);
    }

    [Test, DisplayName("web host: the API needs the key, JSON and POST")]
    public async Task WebHostApiNeedsKeyJsonAndPost()
    {
        var http = Http();
        Check.Equal(HttpStatusCode.Unauthorized, Post("/api/state", null).StatusCode);
        Check.Equal(HttpStatusCode.Unauthorized, Post("/api/state", "wrong").StatusCode);
        Check.Equal(HttpStatusCode.UnsupportedMediaType, Post("/api/state", Key, "text/plain").StatusCode);
        Check.Equal(HttpStatusCode.MethodNotAllowed, (await http.GetAsync(_origin + "/api/state")).StatusCode);
        var ok = Post("/api/state", Key);
        Check.Equal(HttpStatusCode.OK, ok.StatusCode);
        var state = await ok.Content.ReadAsStringAsync();
        Check.True(state.Contains("\"canBrowse\":false"), "a browser can't show a folder picker: " + state);
        Check.Equal(HttpStatusCode.BadRequest, Post("/api/nosuch", Key).StatusCode);
    }

    [Test, DisplayName("web host: nothing outside the page can be fetched")]
    public async Task WebHostServesNothingElse()
    {
        var http = Http();
        foreach (var path in new[] { "/../settings.json", "/..%2f..%2fsettings.json", "/config/keys.json", "/padatlas-web.dll" })
            Check.Equal(HttpStatusCode.NotFound, (await http.GetAsync(_origin + path)).StatusCode, path);
    }

    // ---- The page: each test is a script in the page folder, and reports every check it made ----
    [Test, DisplayName("page: MAME's general controls")]
    public void MameGeneral() => RunPage("mame-general.test.js", "", mockMame: true);

    [Test, DisplayName("page: one MAME game")]
    public void MameGame() => RunPage("mame-game.test.js", "game=sf2ce&", mockMame: true);

    [Test, DisplayName("page: the players screen, which device each player plays with")]
    public void Players() => RunPage("players.test.js", "", mockMame: true);

    [Test, DisplayName("page: themes, and names for a keyboard or screen reader")]
    public void ThemesAndNames() => RunPage("theme.test.js", "", mockMame: true);

    [Test, DisplayName("page: devices known by their IDs, named by you, found by pressing")]
    public void Devices()
    {
        var box = RunPage("devices.test.js", "", mockMame: true);
        var settings = File.ReadAllText(Path.Combine(box.Home, "settings.json"));
        Check.True(settings.Contains("\"1234:5678\"") && settings.Contains("\"Picade\"") && settings.Contains("\"Picade Player X USB\""),
                   "the name is saved under the key, with the name it reports: " + settings);
    }

    [Test, DisplayName("page: a controller that sends keys")]
    public void KeysFromControllers()
    {
        var box = RunPage("keys.test.js", "", mockMame: true);
        var settings = File.ReadAllText(Path.Combine(box.Home, "settings.json"));
        Check.True(settings.Contains("\"28de:1142\"") && settings.Contains("\"b0\": \"KeyA\"") && settings.Contains("\"b3\": \"KeyY\""),
                   "the keys learnt are saved with the controller: " + settings);
    }

    [Test, DisplayName("page: Dolphin, and what it wrote to GCPadNew.ini")]
    public void Dolphin()
    {
        var box = RunPage("dolphin.test.js", "", mockMame: false);

        // What must be in the files afterwards: the page said it saved, this is what was written
        var lines = File.ReadAllLines(Path.Combine(box.Dolphin, "User", "Config", "GCPadNew.ini"));
        Check.Equal("[GCPad1]", lines[0]);
        Check.Equal("Device = DInput/0/Keyboard Mouse", lines[1]);
        foreach (var want in new[] { "Buttons/A = ", "Buttons/B = `DInput/0/Test Pad:Button 2`", "Buttons/X = `X`", "Main Stick/Up = `DInput/0/Test Pad:Axis Y-`" })
            Check.True(lines.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", lines)}");
        Check.True(!lines.Any(l => l.StartsWith("[GCPad2]", StringComparison.Ordinal)), "port 2 was only read, so it has no section");
        Check.True(Directory.GetFiles(Path.Combine(box.Dolphin, "User", "Config", "padatlas_backup")).Length >= 4, "a backup for each change after the first");

        // The Wii Remote's two changes went to its own file
        var wii = File.ReadAllLines(Path.Combine(box.Dolphin, "User", "Config", "WiimoteNew.ini"));
        Check.Equal("[Wiimote1]", wii[0]);
        foreach (var want in new[] { "Device = DInput/0/Keyboard Mouse", "Buttons/- = `Q`", "Nunchuk/Buttons/Z = `DInput/0/Test Pad:Button 6`" })
            Check.True(wii.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", wii)}");

        // The saved layout is a controller file in the user's config folder
        var file = Path.Combine(box.Home, "config", "controllers", "test-pad.json");
        Check.True(File.Exists(file), "no " + file);
        using var doc = JsonDocument.Parse(File.ReadAllText(file), new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true });
        Check.Equal(16, doc.RootElement.GetProperty("buttons").GetInt32());
        Check.True(doc.RootElement.GetProperty("layout").TryGetProperty("stick", out _), "it places the stick");
    }

    [Test, DisplayName("page: RetroArch, and what it wrote to retroarch.cfg")]
    public void RetroArch()
    {
        var box = RunPage("retroarch.test.js", "", mockMame: false);
        var lines = File.ReadAllLines(Path.Combine(box.RetroArch, "retroarch.cfg"));
        foreach (var want in new[] { "input_player1_b = \"s\"", "input_player1_b_btn = \"3\"", "input_player1_l_x_minus_axis = \"-0\"",
                                     "video_driver = \"gl\"", "input_player1_a = \"x\"", "input_player2_a = \"l\"", "some_other_setting = \"keep me\"" })
            Check.True(lines.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", lines)}");
        Check.True(!lines.Any(l => l.StartsWith("input_player1_y", StringComparison.Ordinal)), "refused and cancelled choices wrote nothing");
        Check.Equal(Sandbox.RetroArchLines.Length + 3, lines.Length);
    }

    [Test, DisplayName("page: Supermodel, and what it wrote to Supermodel.ini")]
    public void Supermodel()
    {
        var box = RunPage("supermodel.test.js", "", mockMame: false);
        var lines = File.ReadAllLines(box.SupermodelIni);
        foreach (var want in new[] { "InputGuard = \"JOY1_BUTTON4\"", "InputEscape = \"KEY_Q\"", "InputPunch = \"KEY_A,JOY1_BUTTON1,MOUSE_LEFT_BUTTON\"", "InputJoyLeft = \"JOY1_LEFT\"",
                                     "[ Global ]", "InputPunch2 = \"JOY2_BUTTON1\"", "InputKick = \"KEY_ALT+KEY_S\"", "InputSteeringLeft = \"KEY_LEFT\"      ; digital, turn wheel left" })
            Check.True(lines.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", lines)}");
        Check.Equal(Sandbox.SupermodelLines.Length + 1, lines.Length);
        Check.Equal("InputStart1 = \"KEY_9\"", lines[^1], "a game's own section is left alone, and the new line went into [ Global ]");
    }

    [Test, DisplayName("page: PPSSPP, and what it wrote to controls.ini")]
    public void Ppsspp()
    {
        var box = RunPage("ppsspp.test.js", "", mockMame: false);
        var bytes = File.ReadAllBytes(box.PpssppIni);
        Check.True(bytes is [0xEF, 0xBB, 0xBF, ..], "the mark at the start of the file is kept");
        var text = File.ReadAllText(box.PpssppIni);
        Check.True(text.Contains("\r\n") && !text.Replace("\r\n", "").Contains('\n'), "and its line endings");
        var lines = File.ReadAllLines(box.PpssppIni).ToList();
        foreach (var want in new[] { "Triangle = 1-47,20-100,10-191", "Start = 20-108,10-197,1-66", "R = 1-51,20-103,10-195,2-1003", "Circle = 1-52,10-190,20-99",
                                     "Cross = 1-54,20-96,10-189", "Pause = 1-111,20-4034,20-3" })
            Check.True(lines.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", lines)}");
        Check.Equal(Sandbox.PpssppLines.Length, lines.Count);
    }

    [Test, DisplayName("page: PCSX2, and what it wrote to PCSX2.ini")]
    public void Pcsx2()
    {
        var box = RunPage("pcsx2.test.js", "", mockMame: false);
        var lines = File.ReadAllLines(box.Pcsx2Ini).ToList();
        foreach (var want in new[] { "Triangle = SDL-0/FaceNorth", "Circle = Keyboard/L", "Circle = SDL-0/FaceEast", "Start = Keyboard/Return", "R1 = Pointer-0/RightButton",
                                     "Cross = Keyboard/K", "Cross = SDL-0/FaceSouth", "Select = SDL-030000005e040000/Back", "Type = DualShock2" })
            Check.True(lines.Contains(want), $"missing line: {want}\n        the file:\n          {string.Join("\n          ", lines)}");
        Check.Equal(Sandbox.Pcsx2Lines.Length + 4, lines.Count);
        Check.True(lines.IndexOf("R1 = Pointer-0/RightButton") < lines.IndexOf("[Pad2]"), "the new lines went into [Pad1]");
        Check.Equal("Type = None", lines[^1], "the sections after it are as they were");
    }

    /// <summary>
    /// Drops the names, controller files and keys the web host keeps for devices. One host serves
    /// every page test, so what one test saved (the pretend controller renamed) was still there for
    /// whichever test ran next, and the tests run in no set order.
    /// </summary>
    static void ForgetDevices()
    {
        using var state = JsonDocument.Parse(Post("/api/state", Key).Content.ReadAsStringAsync().GetAwaiter().GetResult());
        if (!state.RootElement.TryGetProperty("devices", out var devices)) return;
        foreach (var d in devices.EnumerateObject().Select(d => d.Name).ToList())
            Post("/api/device/save", Key, body: JsonSerializer.Serialize(new { key = d, name = "", controller = "", keys = new Dictionary<string, string>() })).EnsureSuccessStatusCode();
    }

    /// <summary>
    /// Opens the page afresh, runs one test script in it and fails if any of its checks did. Every
    /// check is written to the test's output, so a report shows what was covered.
    /// </summary>
    static Sandbox RunPage(string script, string address, bool mockMame)
    {
        if (_noBrowser is not null) Skip.Test(_noBrowser);
        var (cdp, box) = (_cdp!, _box!);
        box.Reset();
        ForgetDevices();
        if (_injected is not null) cdp.Send("Page.removeScriptToEvaluateOnNewDocument", new { identifier = _injected });
        // Before the page's own script: a clean start, the helpers and, where wanted, the pretend MAME
        var first = "try { localStorage.clear(); } catch { }\n" + _helpers + (mockMame ? "\n{\n" + _mock + "\n}" : "");
        _injected = cdp.Send("Page.addScriptToEvaluateOnNewDocument", new { source = first }).GetProperty("identifier").GetString();
        var visit = ++_visit;
        cdp.Send("Page.navigate", new { url = $"{_origin}/?visit={visit}&input=browser#{address}key={Key}" });
        var loaded = false;
        for (var i = 0; i < 150 && !loaded; i++)
        {
            Thread.Sleep(100);
            loaded = cdp.Evaluate("document.readyState === 'complete' && typeof T === 'object' && typeof rows === 'object' && location.search.includes('visit=" + visit + "')") == "true";
        }
        if (!loaded) throw new Failed("the page didn't load");

        var body = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "page", script));
        var json = cdp.Evaluate("(async () => { try {\n" + body + "\n} catch (e) { T.check('ran to the end', false, e.message + ' ' + ((e.stack || '').split('\\n')[1] || '').trim()); }\n"
                                + "return JSON.stringify(T.results); })()", timeoutSeconds: 120);
        using var results = JsonDocument.Parse(json);
        if (results.RootElement.GetArrayLength() == 0) throw new Failed("the test checked nothing");
        var failed = new List<string>();
        foreach (var r in results.RootElement.EnumerateArray())
        {
            var (ok, name, detail) = (r.GetProperty("ok").GetBoolean(), r.GetProperty("name").GetString(), r.GetProperty("detail").GetString() ?? "");
            Console.WriteLine($"  {(ok ? "ok  " : "FAIL")}  {name}");
            if (!ok) failed.Add($"{name}: {detail}");
        }
        if (failed.Count > 0) throw new Failed($"{failed.Count} of {results.RootElement.GetArrayLength()} checks failed\n  " + string.Join("\n  ", failed));
        return box;
    }

    // ---- Starting things -----------------------------------------------------------------------
    static string? FindWebHost()
    {
        // tests/PadAtlas.Tests/bin/<Debug|Release>/net10.0/ -> src/PadAtlas.Web/bin/<the same>/net10.0/
        var here = new DirectoryInfo(AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        var configuration = here.Parent?.Name ?? "Debug";
        for (var dir = here; dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "PadAtlas.slnx")))
            {
                var dll = Path.Combine(dir.FullName, "src", "PadAtlas.Web", "bin", configuration, here.Name, "padatlas-web.dll");
                return File.Exists(dll) ? dll : null;
            }
        return null;
    }

    static string? FindBrowser()
    {
        if (Environment.GetEnvironmentVariable("PADATLAS_BROWSER") is { Length: > 0 } chosen) return File.Exists(chosen) ? chosen : null;
        var roots = new[] { "ProgramFiles(x86)", "ProgramFiles", "LocalAppData" }.Select(Environment.GetEnvironmentVariable).Where(r => !string.IsNullOrEmpty(r));
        var windows = roots.SelectMany(r => new[] { Path.Combine(r!, "Microsoft", "Edge", "Application", "msedge.exe"), Path.Combine(r!, "Google", "Chrome", "Application", "chrome.exe") });
        var others = new[] { "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
                             "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" };
        return windows.Concat(others).FirstOrDefault(File.Exists);
    }

    static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    static Process StartWebHost(string dll, int port, Sandbox box)
    {
        var psi = new ProcessStartInfo("dotnet") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        foreach (var a in new[] { dll, "--port", port.ToString(System.Globalization.CultureInfo.InvariantCulture) }) psi.ArgumentList.Add(a);
        psi.Environment["PADATLAS_HOME"] = box.Home;
        psi.Environment["PADATLAS_SYSTEM"] = "windows";     // the pretend emulators are laid out as Windows ones (retroarch.exe, settings beside it)
        var p = Process.Start(psi) ?? throw new Failed("the web host couldn't be started");
        var ready = new ManualResetEventSlim();
        var said = new StringBuilder();
        p.OutputDataReceived += (_, e) => { if (e.Data is null) return; lock (said) said.AppendLine(e.Data); if (e.Data.Contains("PadAtlas is running")) ready.Set(); };
        p.ErrorDataReceived += (_, e) => { if (e.Data is not null) lock (said) said.AppendLine(e.Data); };
        p.BeginOutputReadLine(); p.BeginErrorReadLine();
        if (!ready.Wait(TimeSpan.FromSeconds(40))) { try { p.Kill(true); } catch (InvalidOperationException) { } throw new Failed("the web host didn't start: " + said); }
        return p;
    }

    static Process StartBrowser(string exe, Sandbox box, out int debugPort)
    {
        var psi = new ProcessStartInfo(exe) { UseShellExecute = false, CreateNoWindow = true };
        foreach (var a in new[] { "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
                                  "--remote-debugging-port=0", $"--user-data-dir={box.BrowserData}", "--window-size=1500,1100" })
            psi.ArgumentList.Add(a);
        if (!OperatingSystem.IsWindows()) psi.ArgumentList.Add("--no-sandbox");
        psi.ArgumentList.Add("about:blank");
        var p = Process.Start(psi) ?? throw new Failed("the browser couldn't be started");
        // With port 0 the browser picks a spare one and writes it here
        var file = Path.Combine(box.BrowserData, "DevToolsActivePort");
        for (var i = 0; i < 300; i++)
        {
            Thread.Sleep(100);
            try { if (File.Exists(file) && int.TryParse(File.ReadLines(file).FirstOrDefault(), out debugPort)) return p; }
            catch (IOException) { /* still being written */ }
        }
        try { p.Kill(true); } catch (InvalidOperationException) { }
        throw new Failed("the browser didn't open its debugging port");
    }
}

/// <summary>The folders a page test run uses: PadAtlas's own settings, a pretend Dolphin, RetroArch and Supermodel, and the browser's data.</summary>
sealed class Sandbox : IDisposable
{
    public static readonly string[] RetroArchLines =
    [
        "video_driver = \"gl\"", "input_player1_a = \"x\"", "input_player1_a_btn = \"1\"", "input_player1_up_btn = \"h0up\"",
        "input_player2_a = \"l\"", "some_other_setting = \"keep me\"",
    ];

    public static readonly string[] PpssppLines =
    [
        "[ControlMapping]", "Up = 1-19,20-19,10-19", "Circle = 1-52,20-97,10-190", "Cross = 1-54,20-96,10-189", "Triangle = 1-47,20-100",
        "Start = 1-62,20-108,10-197", "R = 1-51,20-103,10-195", "An.Up = 1-37,20-4002,10-4003", "Pause = 1-111,20-4034,20-3",
    ];

    public static readonly string[] Pcsx2Lines =
    [
        "[UI]", "SetupWizardIncomplete = false", "",
        "[Pad1]", "Type = DualShock2", "Up = Keyboard/Up", "Cross = Keyboard/K", "Cross = SDL-0/FaceSouth", "Circle = Keyboard/L",
        "L2 = SDL-0/+LeftTrigger", "LUp = SDL-0/-LeftY", "Select = SDL-030000005e040000/Back", "", "",
        "[Pad2]", "Type = None", "", "",
        "[USB1]", "Type = None",
    ];

    public static readonly string[] SupermodelLines =
    [
        "; Supermodel Configuration File", "[ Global ]", "New3DEngine = true",
        "InputStart1 = \"KEY_1,JOY1_BUTTON9\"", "InputStart2 = \"KEY_2,JOY2_BUTTON9\"", "InputCoin1 = \"KEY_3,JOY1_BUTTON10\"",
        "InputJoyUp = \"KEY_UP,JOY1_UP\"", "InputJoyLeft = \"JOY1_POV1_LEFT\"", "InputPunch = \"KEY_A,JOY1_BUTTON1\"", "InputPunch2 = \"JOY2_BUTTON1\"",
        "InputKick = \"KEY_ALT+KEY_S\"", "InputGuard = \"NONE\"",
        "InputSteeringLeft = \"KEY_LEFT\"      ; digital, turn wheel left", "InputTrigger = \"KEY_A,JOY1_BUTTON1,MOUSE_LEFT_BUTTON\"",
        "[ scud ]", "InputStart1 = \"KEY_9\"",
    ];

    readonly string _root = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "padatlas-page-" + Guid.NewGuid().ToString("N"))).FullName;
    public string Home => Path.Combine(_root, "home");
    public string Dolphin => Path.Combine(_root, "dolphin");
    public string RetroArch => Path.Combine(_root, "retroarch");
    // Beside the others' folder, not in it, and not set up: its own test adds it, so the tests that count emulators see two
    public string Supermodel => _root + "-supermodel";
    public string SupermodelIni => Path.Combine(Supermodel, "Config", "Supermodel.ini");
    public string Pcsx2 => _root + "-pcsx2";
    public string Pcsx2Ini => Path.Combine(Pcsx2, "inis", "PCSX2.ini");
    public string Ppsspp => _root + "-ppsspp";
    public string PpssppIni => Path.Combine(Ppsspp, "memstick", "PSP", "SYSTEM", "controls.ini");
    public string BrowserData => Path.Combine(_root, "browser");

    public Sandbox()
    {
        Directory.CreateDirectory(BrowserData);
        Directory.CreateDirectory(Home);
        // No MAME: the page tests that need one pretend it in the page
        File.WriteAllText(Path.Combine(Home, "settings.json"), JsonSerializer.Serialize(new
        {
            EmulatorPaths = new Dictionary<string, string> { ["dolphin"] = Dolphin, ["retroarch"] = RetroArch },
            Installs = new Dictionary<string, List<string>>(),
            WebKey = "page-test-key",
        }));
        Reset();
    }

    /// <summary>Puts the pretend emulators back as a test expects to find them.</summary>
    public void Reset()
    {
        foreach (var dir in new[] { Dolphin, RetroArch, Supermodel, Pcsx2, Ppsspp, Path.Combine(Home, "config") }) if (Directory.Exists(dir)) Directory.Delete(dir, true);
        Directory.CreateDirectory(Dolphin);
        File.WriteAllText(Path.Combine(Dolphin, "Dolphin.exe"), "");
        File.WriteAllText(Path.Combine(Dolphin, "portable.txt"), "");         // settings beside the program
        Directory.CreateDirectory(RetroArch);
        File.WriteAllText(Path.Combine(RetroArch, "retroarch.exe"), "");
        File.WriteAllLines(Path.Combine(RetroArch, "retroarch.cfg"), RetroArchLines);
        Directory.CreateDirectory(Path.Combine(Supermodel, "Config"));
        File.WriteAllText(Path.Combine(Supermodel, "supermodel.exe"), "");
        File.WriteAllLines(SupermodelIni, SupermodelLines);
        Directory.CreateDirectory(Path.Combine(Pcsx2, "inis"));
        File.WriteAllText(Path.Combine(Pcsx2, "pcsx2-qt.exe"), "");
        File.WriteAllText(Path.Combine(Pcsx2, "portable.ini"), "");      // settings beside the program
        File.WriteAllLines(Pcsx2Ini, Pcsx2Lines);
        Directory.CreateDirectory(Path.GetDirectoryName(PpssppIni)!);
        File.WriteAllText(Path.Combine(Ppsspp, "PPSSPPWindows64.exe"), "");
        // As PPSSPP writes it: a mark at the start of the file (a BOM) and Windows line endings
        File.WriteAllText(PpssppIni, string.Concat(PpssppLines.Select(l => l + "\r\n")), new System.Text.UTF8Encoding(true));
    }

    public void Dispose()
    {
        for (var i = 0; i < 10; i++)      // the browser can take a moment to let go of its files
            try { foreach (var dir in new[] { Supermodel, Pcsx2, Ppsspp, _root }) if (Directory.Exists(dir)) Directory.Delete(dir, true); return; } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Thread.Sleep(300); }
    }
}

/// <summary>Just enough of the browser's debugging protocol: send a command, wait for its answer.</summary>
sealed class Cdp : IDisposable
{
    readonly ClientWebSocket _socket = new();
    int _id;

    public static Cdp Connect(int port)
    {
        using var http = new HttpClient();
        string? url = null;
        for (var i = 0; i < 50 && url is null; i++)
        {
            try
            {
                using var list = JsonDocument.Parse(http.GetStringAsync($"http://127.0.0.1:{port}/json").Result);
                url = list.RootElement.EnumerateArray().Where(x => x.GetProperty("type").GetString() == "page")
                    .Select(x => x.GetProperty("webSocketDebuggerUrl").GetString()).FirstOrDefault();
            }
            catch (AggregateException) { /* not listening yet */ }
            if (url is null) Thread.Sleep(200);
        }
        var cdp = new Cdp();
        cdp._socket.ConnectAsync(new Uri(url ?? throw new Failed("the browser has no page to drive")), CancellationToken.None).Wait();
        cdp.Send("Page.enable");
        return cdp;
    }

    public JsonElement Send(string method, object? parameters = null, int timeoutSeconds = 30)
    {
        var id = ++_id;
        var message = JsonSerializer.SerializeToUtf8Bytes(new { id, method, @params = parameters ?? new { } });
        _socket.SendAsync(message, WebSocketMessageType.Text, true, CancellationToken.None).Wait();
        using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(timeoutSeconds));
        var buffer = new byte[1 << 16];
        try
        {
            for (; ; )      // events arrive in between and are passed over
            {
                using var text = new MemoryStream();
                WebSocketReceiveResult part;
                do { part = _socket.ReceiveAsync(buffer, cancel.Token).Result; text.Write(buffer, 0, part.Count); } while (!part.EndOfMessage);
                using var doc = JsonDocument.Parse(text.ToArray());
                if (!doc.RootElement.TryGetProperty("id", out var got) || got.GetInt32() != id) continue;
                if (doc.RootElement.TryGetProperty("error", out var error)) throw new Failed($"{method}: {error.GetProperty("message").GetString()}");
                return doc.RootElement.GetProperty("result").Clone();
            }
        }
        catch (AggregateException e) when (e.InnerException is OperationCanceledException) { throw new Failed($"{method} took longer than {timeoutSeconds} seconds"); }
    }

    /// <summary>Asks the whole browser to close, however many processes it has become. Best effort.</summary>
    public static void CloseBrowser(int port)
    {
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
            using var version = JsonDocument.Parse(http.GetStringAsync($"http://127.0.0.1:{port}/json/version").Result);
            using var socket = new ClientWebSocket();
            using var cancel = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            socket.ConnectAsync(new Uri(version.RootElement.GetProperty("webSocketDebuggerUrl").GetString()!), cancel.Token).Wait();
            socket.SendAsync(JsonSerializer.SerializeToUtf8Bytes(new { id = 1, method = "Browser.close" }), WebSocketMessageType.Text, true, cancel.Token).Wait();
            try { socket.ReceiveAsync(new byte[4096], cancel.Token).Wait(); } catch (AggregateException) { /* it closed before answering */ }
        }
        catch (Exception e) when (e is AggregateException or InvalidOperationException or JsonException or KeyNotFoundException) { /* already gone */ }
    }

    /// <summary>Runs JavaScript in the page, waiting for a promise, and gives its value as text.</summary>
    public string Evaluate(string expression, int timeoutSeconds = 30)
    {
        var r = Send("Runtime.evaluate", new { expression, awaitPromise = true, returnByValue = true }, timeoutSeconds);
        if (r.TryGetProperty("exceptionDetails", out var x))
            throw new Failed("the page's script failed: " + (x.TryGetProperty("exception", out var ex) && ex.TryGetProperty("description", out var d) ? d.GetString() : x.GetProperty("text").GetString()));
        var value = r.GetProperty("result");
        return !value.TryGetProperty("value", out var v) ? "" : v.ValueKind == JsonValueKind.String ? v.GetString()! : v.GetRawText();
    }

    public void Dispose() => _socket.Dispose();
}
