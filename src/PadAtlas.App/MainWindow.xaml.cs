using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using PadAtlas.Core;

namespace PadAtlas.App;

/// <summary>
/// A window holding one web view. The page in wwwroot is the whole interface; its requests to
/// /api/... are answered here in-process by <see cref="Api"/>, so no network port is opened.
/// </summary>
public partial class MainWindow : Window
{
    const string Host = "padatlas.app";   // virtual host, only exists inside this web view
    readonly Api _api = new();

    public MainWindow()
    {
        InitializeComponent();
        _api.PickFolder = title =>
        {
            var dialog = new OpenFolderDialog { Title = title };
            return dialog.ShowDialog(this) == true ? dialog.FolderName : null;
        };
        SourceInitialized += (_, _) => SetTheme(SystemIsLight());      // until the page says which theme it is showing
        Loaded += async (_, _) => await InitAsync();
    }

    async Task InitAsync()
    {
        try
        {
            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PadAtlas", "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, data);
            await Web.EnsureCoreWebView2Async(env);
            var core = Web.CoreWebView2;
            // Every request to the virtual host is answered here: /api/... by the Api, the rest from wwwroot
            core.AddWebResourceRequestedFilter($"https://{Host}/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += OnRequest;
            // The page says which theme it is showing, so the title bar and the window behind it can match
            core.WebMessageReceived += (_, e) =>
            {
                try
                {
                    using var message = JsonDocument.Parse(e.WebMessageAsJson);
                    if (message.RootElement.ValueKind == JsonValueKind.Object && message.RootElement.TryGetProperty("theme", out var theme))
                        SetTheme(theme.ValueKind == JsonValueKind.String && theme.GetString() == "light");
                }
                catch (JsonException) { /* not a message of ours */ }
            };
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            // The page is local, and this window shows nothing else. The one page it asks to open, where
            // the Xbox controller driver comes from (xbox.js), goes to the user's browser.
            core.NavigationStarting += (_, e) => { if (new Uri(e.Uri).Host != Host) e.Cancel = true; };
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (e.Uri.StartsWith("https://github.com/nefarius/ViGEmBus/", StringComparison.Ordinal))
                    try { Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true })?.Dispose(); }
                    catch (Exception x) when (x is Win32Exception or InvalidOperationException) { Log.Error("The driver's page couldn't be opened", x); }
            };
            // "PadAtlas.exe sf2ce" opens straight on that MAME game
            var game = Environment.GetCommandLineArgs().Skip(1).FirstOrDefault(a => !a.StartsWith('-'));
            core.Navigate($"https://{Host}/index.html" + (game is null ? "" : "#game=" + Uri.EscapeDataString(game)));
        }
        catch (Exception e) when (e is WebView2RuntimeNotFoundException or IOException or UnauthorizedAccessException)
        {
            Log.Error("The web view couldn't be started", e);
            MessageBox.Show(this, "PadAtlas needs the Microsoft Edge WebView2 Runtime, which couldn't be started.\n\n" + e.Message,
                            "PadAtlas", MessageBoxButton.OK, MessageBoxImage.Error);
            Close();
        }
    }


    // ---- The window's own colours: the title bar, and what shows before the page has drawn ----
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
    const int UseImmersiveDarkMode = 20;      // DWMWA_USE_IMMERSIVE_DARK_MODE: Windows 10 2004 and later; ignored before

    /// <summary>Whether Windows is set to light apps. Dark is assumed when it doesn't say.</summary>
    static bool SystemIsLight() =>
        Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 0) is int light && light != 0;

    void SetTheme(bool light)
    {
        // The page's --bg in each theme (style.css)
        var background = light ? Color.FromRgb(0xf4, 0xf5, 0xf8) : Color.FromRgb(0x14, 0x16, 0x1b);
        Background = new SolidColorBrush(background);
        Web.DefaultBackgroundColor = System.Drawing.Color.FromArgb(background.R, background.G, background.B);
        var dark = light ? 0 : 1;
        var handle = new WindowInteropHelper(this).Handle;
        if (handle != IntPtr.Zero) _ = DwmSetWindowAttribute(handle, UseImmersiveDarkMode, ref dark, sizeof(int));
    }
    static readonly string WebRoot = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "wwwroot")) + Path.DirectorySeparatorChar;
    static readonly Dictionary<string, string> ContentTypes = new()
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json; charset=utf-8",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".ico"] = "image/x-icon",
    };

    CoreWebView2WebResourceResponse Respond(byte[] content, int status, string contentType) =>
        Web.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(content), status, status == 200 ? "OK" : "Error",
                                                               $"Content-Type: {contentType}\nCache-Control: no-store");

    async void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var deferral = e.GetDeferral();
        try
        {
            var path = new Uri(e.Request.Uri).AbsolutePath;
            if (!path.StartsWith("/api/", StringComparison.Ordinal))
            {
                // A page file. GetFullPath collapses any "..", so the check below keeps requests inside wwwroot
                var file = Path.GetFullPath(Path.Combine(WebRoot, Uri.UnescapeDataString(path).TrimStart('/')));
                e.Response = file.StartsWith(WebRoot, StringComparison.Ordinal) && File.Exists(file) && ContentTypes.TryGetValue(Path.GetExtension(file), out var type)
                    ? Respond(await File.ReadAllBytesAsync(file), 200, type)
                    : Respond("Not found"u8.ToArray(), 404, "text/plain");
                return;
            }
            var body = "";
            if (e.Request.Content is { } content)
            {
                using var reader = new StreamReader(content, Encoding.UTF8);
                body = await reader.ReadToEndAsync();
            }
            var (status, json) = await _api.HandleAsync(path, body);
            e.Response = Respond(Encoding.UTF8.GetBytes(json), status, ContentTypes[".json"]);
        }
        catch (Exception ex)
        {
            // Never leave the page waiting: report the failure as a normal API error
            Log.Error("A request from the page failed", ex);
            var json = System.Text.Json.JsonSerializer.Serialize(new { error = $"{ex.GetType().Name}: {ex.Message}" });
            e.Response = Respond(Encoding.UTF8.GetBytes(json), 500, ContentTypes[".json"]);
        }
        finally { deferral.Complete(); }
    }
}
