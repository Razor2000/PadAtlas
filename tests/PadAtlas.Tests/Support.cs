// What the tests share: a way to fail with a sentence, and a folder of a test's own.
namespace PadAtlas.Tests;

/// <summary>A check that did not hold. Its message is what the test report shows.</summary>
sealed class Failed(string message) : Exception(message);

/// <summary>A folder of the test's own, deleted afterwards.</summary>
sealed class Temp : IDisposable
{
    public string Path { get; } = Directory.CreateDirectory(System.IO.Path.Combine(System.IO.Path.GetTempPath(), "padatlas-test-" + Guid.NewGuid().ToString("N"))).FullName;
    public void Dispose() { try { Directory.Delete(Path, true); } catch (IOException) { } }
}

static class Check
{
    public static void True(bool ok, string what) { if (!ok) throw new Failed(what); }
    public static void Equal<T>(T expected, T actual, string what = "")
    {
        if (!EqualityComparer<T>.Default.Equals(expected, actual)) throw new Failed($"expected {expected} but got {actual}{(what.Length > 0 ? ": " + what : "")}");
    }
    public static void Throws<T>(Action act, string what) where T : Exception
    {
        try { act(); } catch (T) { return; }
        throw new Failed($"should have been refused: {what}");
    }
}

/// <summary>
/// Moves PadAtlas's own folder (settings, user config, logs) to a folder of the test run's, so that
/// no test reads or writes the real one. A test that needs its own moves it again and puts this back.
/// </summary>
public static class OwnHome
{
    static Temp? _home;

    [Before(Assembly)]
    public static void Use()
    {
        _home = new Temp();
        Environment.SetEnvironmentVariable("PADATLAS_HOME", _home.Path);
    }

    [After(Assembly)]
    public static void Remove() => _home?.Dispose();
}
