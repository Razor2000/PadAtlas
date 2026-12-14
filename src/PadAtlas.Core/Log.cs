using System.Globalization;

namespace PadAtlas.Core;

/// <summary>
/// The app's log: one text file a day in the logs folder beside the settings, the last fortnight
/// kept. It records what was changed and what went wrong, on this computer only; nothing is sent
/// anywhere. Writing to it never fails the thing being logged.
/// </summary>
public static class Log
{
    const int DaysKept = 14;
    static readonly Lock Gate = new();
    static string? _prunedFor;

    public static string Folder => Path.Combine(Settings.Home, "logs");
    static string FileFor(DateTime day) => Path.Combine(Folder, $"padatlas-{day.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.log");

    public static void Info(string message) => Write("INFO ", message, null);
    public static void Warn(string message, Exception? error = null) => Write("WARN ", message, error);
    public static void Error(string message, Exception? error = null) => Write("ERROR", message, error);

    static void Write(string level, string message, Exception? error)
    {
        var now = DateTime.Now;
        var text = $"{now.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture)} {level} {message.ReplaceLineEndings(" ")}{Environment.NewLine}";
        if (error is not null)
            text += string.Concat(error.ToString().ReplaceLineEndings("\n").Split('\n').Select(l => "    " + l + Environment.NewLine));
        try
        {
            lock (Gate)
            {
                var file = FileFor(now);
                if (_prunedFor != file)
                {
                    Directory.CreateDirectory(Folder);
                    foreach (var old in Files().Skip(DaysKept - 1)) File.Delete(old);
                    _prunedFor = file;
                }
                File.AppendAllText(file, text);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* a log that can't be written must not stop the app */ }
    }

    /// <summary>The log files, newest first.</summary>
    static IEnumerable<string> Files() => Directory.Exists(Folder)
        ? Directory.GetFiles(Folder, "padatlas-*.log").OrderByDescending(f => f, StringComparer.OrdinalIgnoreCase)
        : [];

    /// <summary>The last lines of the newest log file, oldest first.</summary>
    public static IReadOnlyList<string> Tail(int lines)
    {
        try
        {
            lock (Gate)
                return Files().FirstOrDefault() is { } file ? [.. File.ReadAllLines(file).TakeLast(lines)] : [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
    }
}
