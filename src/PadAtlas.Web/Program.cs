// PadAtlas without a window: serves the same page and API over HTTP, for any system with a browser
// (Linux, a Raspberry Pi) or for reaching this computer's emulators from another device.
//
//   padatlas-web                 this computer only, http://localhost:8377
//   padatlas-web --lan           also from other devices on the network
//   padatlas-web --port 9000
//
// The API can change emulator settings, so every request to it must carry the key printed at
// start-up. Without that, any web page open in a browser on this computer could call it.
using System.Security.Cryptography;
using System.Text;
using PadAtlas.Core;

var lan = args.Contains("--lan");
var port = 8377;
var at = Array.IndexOf(args, "--port");
if (args.Contains("--help") || (at >= 0 && (at + 1 >= args.Length || !int.TryParse(args[at + 1], out port) || port is < 1024 or > 65535)))
{
    Console.Error.WriteLine("usage: padatlas-web [--lan] [--port <1024 to 65535>]");
    return 2;
}

var api = new Api { CanImport = !lan, Host = "web host" };      // a config file says which files an emulator's settings are in, so only this computer may add one
var key = Encoding.UTF8.GetBytes(api.WebKey());
var oneAtATime = new SemaphoreSlim(1, 1);      // the API changes files; requests take turns

var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = AppContext.BaseDirectory, WebRootPath = "wwwroot" });
builder.Logging.SetMinimumLevel(LogLevel.Warning);
builder.WebHost.UseUrls(lan ? $"http://*:{port}" : $"http://localhost:{port}");
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 512 * 1024);
var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-store" });

app.MapPost("/api/{**rest}", async (HttpContext http) =>
{
    static IResult Refuse(int status, string error) => Results.Json(new { error }, statusCode: status);

    var given = Encoding.UTF8.GetBytes(http.Request.Headers["X-PadAtlas-Key"].ToString());
    if (!CryptographicOperations.FixedTimeEquals(given, key))
        return Refuse(401, "This address needs its key. Open the full address that padatlas-web printed when it started.");
    if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) != true)
        return Refuse(415, "Requests must be JSON.");

    // What is pressed right now is asked for many times a second and must not wait behind a change being saved
    if (http.Request.Path == "/api/input" || http.Request.Path == "/api/input/direct")
        return Results.Json(http.Request.Path == "/api/input" ? Api.Input() : Api.InputDirect(), new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));

    using var reader = new StreamReader(http.Request.Body, Encoding.UTF8);
    var body = await reader.ReadToEndAsync();
    await oneAtATime.WaitAsync();
    try
    {
        var (status, json) = await api.HandleAsync(http.Request.Path, body);
        return Results.Content(json, "application/json; charset=utf-8", Encoding.UTF8, status);
    }
    catch (Exception e)
    {
        Log.Error("A request from the page failed", e);
        return Refuse(500, $"{e.GetType().Name}: {e.Message}");
    }
    finally { oneAtATime.Release(); }
});

app.Lifetime.ApplicationStarted.Register(() =>
{
    Log.Info($"PadAtlas {Api.AppVersion} started (web host, port {port}{(lan ? ", open to the network" : "")}) on {System.Runtime.InteropServices.RuntimeInformation.OSDescription}");
    var hash = "#key=" + Encoding.UTF8.GetString(key);
    Console.WriteLine("PadAtlas is running. Open this address in a browser on this computer:");
    Console.WriteLine($"  http://localhost:{port}/{hash}");
    if (lan)
    {
        Console.WriteLine("or from another device on your network:");
        Console.WriteLine($"  http://{Environment.MachineName}:{port}/{hash}");
        Console.WriteLine("Anyone with that address can change your emulator settings, and it is not encrypted on the network.");
    }
    Console.WriteLine("Press Ctrl+C to stop.");
});
app.Run();
return 0;
