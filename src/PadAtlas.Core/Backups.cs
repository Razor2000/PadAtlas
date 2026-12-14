using System.Globalization;
using System.Text.RegularExpressions;

namespace PadAtlas.Core;

/// <summary>One copy kept before a change: the copy's file name, the file it is a copy of, and when it was taken.</summary>
public sealed record BackupInfo(string Name, string Original, DateTime When, long Size);

/// <summary>
/// The copies kept before every change to an emulator's file. A copy sits in a padatlas_backup
/// folder near the file and is named after it, with the time in the middle: GCPadNew.20261214-101500-123.ini.
/// </summary>
public static partial class Backups
{
    public const string Folder = "padatlas_backup";
    const string Stamp = "yyyyMMdd-HHmmss-fff";

    /// <summary>How many copies of each file are kept; older ones are deleted when a new one is taken.</summary>
    public static int Keep { get; set; } = 50;

    [GeneratedRegex(@"^(?<name>.+)\.(?<stamp>\d{8}-\d{6}-\d{3})(?<ext>\.[A-Za-z0-9]+)$")]
    private static partial Regex NameRx();

    static (string Name, DateTime When, string Ext)? Parse(string file)
    {
        var m = NameRx().Match(Path.GetFileName(file));
        return m.Success && DateTime.TryParseExact(m.Groups["stamp"].Value, Stamp, CultureInfo.InvariantCulture, DateTimeStyles.None, out var when)
            ? (m.Groups["name"].Value, when, m.Groups["ext"].Value) : null;
    }

    /// <summary>Copies a file into its backup folder, if the file is there, and deletes the copies of it beyond <see cref="Keep"/>.</summary>
    public static void Take(string file, string folder)
    {
        Directory.CreateDirectory(folder);
        if (!File.Exists(file)) return;
        var (name, ext) = (Path.GetFileNameWithoutExtension(file), Path.GetExtension(file));
        File.Copy(file, Path.Combine(folder, $"{name}.{DateTime.Now.ToString(Stamp, CultureInfo.InvariantCulture)}{ext}"), true);

        var copies = Directory.GetFiles(folder).Select(f => (File: f, Parsed: Parse(f)))
            .Where(c => c.Parsed is { } p && p.Name.Equals(name, StringComparison.OrdinalIgnoreCase) && p.Ext.Equals(ext, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(c => c.Parsed!.Value.When);
        foreach (var old in copies.Skip(Math.Max(Keep, 1)))
            try { File.Delete(old.File); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* in use: it goes next time */ }
    }

    /// <summary>
    /// The copies in a backup folder, newest first. <paramref name="original"/> says which file a
    /// copy of that name and extension belongs to, or null for a file that isn't one of ours.
    /// </summary>
    public static List<BackupInfo> List(string folder, Func<string, string, string?> original)
    {
        if (!Directory.Exists(folder)) return [];
        var list = new List<BackupInfo>();
        foreach (var file in Directory.GetFiles(folder))
            if (Parse(file) is { } p && original(p.Name, p.Ext) is { } target)
                list.Add(new BackupInfo(Path.GetFileName(file), target, p.When, new FileInfo(file).Length));
        return [.. list.OrderByDescending(b => b.When)];
    }

    /// <summary>
    /// Puts a file back as it was in a copy. The file as it is now is copied first, so a restore
    /// can itself be undone.
    /// </summary>
    public static void Restore(string folder, BackupInfo copy)
    {
        var content = File.ReadAllBytes(Path.Combine(folder, copy.Name));      // read first: taking a copy may delete the oldest
        Take(copy.Original, folder);
        Directory.CreateDirectory(Path.GetDirectoryName(copy.Original)!);
        File.WriteAllBytes(copy.Original, content);
    }
}
