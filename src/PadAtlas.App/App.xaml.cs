using System.Runtime.InteropServices;
using System.Windows;
using PadAtlas.Core;

namespace PadAtlas.App;

public partial class App : System.Windows.Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        Log.Info($"PadAtlas {Api.AppVersion} started (Windows app) on {RuntimeInformation.OSDescription}");
        // Anything that gets this far is a bug. It goes in the log, and the user is told where that is
        DispatcherUnhandledException += (_, a) =>
        {
            Log.Error("Unhandled error in the window", a.Exception);
            MessageBox.Show($"PadAtlas ran into a problem and has to close.\n\n{a.Exception.Message}\n\nThe details are in the log, in {Log.Folder}",
                            "PadAtlas", MessageBoxButton.OK, MessageBoxImage.Error);
            a.Handled = true;
            Shutdown(1);
        };
        AppDomain.CurrentDomain.UnhandledException += (_, a) => Log.Error("Unhandled error", a.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, a) => { Log.Error("Unhandled error in a background task", a.Exception); a.SetObserved(); };
        base.OnStartup(e);
    }

    protected override void OnExit(ExitEventArgs e)
    {
        Log.Info("PadAtlas closed");
        base.OnExit(e);
    }
}
