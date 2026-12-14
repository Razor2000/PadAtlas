// Calls the same API the window uses, for testing and diagnostics, and checks config files.
//   padatlas-cli validate [config folder]          (exit code 1 if any file has a problem)
//   padatlas-cli /api/state
//   padatlas-cli /api/setpath "{\"id\":\"mame\",\"path\":\"C:\\\\MAME\"}"
//   padatlas-cli /api/mame/read @request.json      (read the JSON body from a file)
using PadAtlas.Core;

if (args.Length < 1)
{
    Console.Error.WriteLine("usage: padatlas-cli validate [config folder]\n       padatlas-cli <api path> [json body | @file]");
    return 2;
}
if (args[0] == "validate")
{
    var folder = Path.GetFullPath(args.Length > 1 ? args[1] : Config.AppFolder);
    var config = Config.Load(folder);
    foreach (var problem in config.Problems) Console.Error.WriteLine("PROBLEM  " + problem);
    Console.WriteLine($"{folder}: {config.Controllers.Count} controllers, {config.Emulators.Count} emulators " +
                      $"({config.Emulators.Sum(e => e.Types.Count)} controller types), {config.Drawings.Count} drawings, {config.Keys.Count} keys, " +
                      $"{config.Problems.Count} problems.");
    return config.Problems.Count == 0 ? 0 : 1;
}
var body = args.Length < 2 ? "" : args[1].StartsWith('@') ? File.ReadAllText(args[1][1..]) : args[1];
var (status, json) = await new Api().HandleAsync(args[0], body);
Console.WriteLine(json);
return status == 200 ? 0 : 1;
