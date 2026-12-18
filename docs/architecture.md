# How PadAtlas is put together

One page for someone about to change the code. The README says what the app does; this says where
things live and which rules hold it together.

## The pieces

```
            the page (wwwroot: HTML, CSS, JavaScript)
                 |  POST /api/...   JSON in, JSON out
      +----------+-----------+
      |                      |
 PadAtlas.App           PadAtlas.Web            PadAtlas.Cli
 (WPF + WebView2)       (HTTP, needs a key)     (command line)
      |                      |                       |
      +----------+-----------+-----------------------+
                 |
            PadAtlas.Core  --  Api.HandleAsync(path, body)
                 |
     +-----------+------------+----------------+
     |           |            |                |
   Config     Emulators     Finder         HostInput
  (config/)  (Mame, Ini)  (looks for      (controllers on
                           emulators)      this computer)
```

- **`PadAtlas.Core`** is the whole behaviour. `Api.HandleAsync` takes a path such as
  `/api/ini/write` and a JSON body and returns a status and a JSON body. Everything else calls that.
- **`PadAtlas.App`** is a window holding a WebView2. It serves the page from `wwwroot` and passes
  `/api/` requests straight to the core in the same process. It opens no network port.
- **`PadAtlas.Web`** serves the same page and the same API over HTTP for systems without the
  Windows app. Every API request must carry the key the host printed when it started.
- **`PadAtlas.Cli`** calls the same API from the command line and checks config files.
- **The page** is one set of files used by both hosts: `index.html`, `style.css` and the ES modules
  in `js/`, which the browser loads as they are. It has no framework and no build step. `main.js`
  is where it starts; `render.js` draws everything from `state` (what the user chose) and `data`
  (what the app answered); `capture.js` changes a mapping; `mame.js` and `ini.js` know the two kinds
  of emulator; `text.js` looks up wording in `lang/en.js`.
- **`plugins/mame/padatlas`** is a Lua plugin that runs inside MAME and draws the controls overlay.
- **`config/`** is data: one JSON file per controller and per emulator, the drawings, the key
  names. It is copied beside whatever is built.

## The rules that hold it together

These are the ones a change is most likely to break without meaning to.

1. **The hosts are thin.** Behaviour goes in the core, so the app, the web host and the command
   line all get it and it can be tested without a window. A host only adds what is its own: a
   folder picker in the app, the key check in the web host.
2. **The core runs anywhere .NET does.** It has no UI. The few Windows-only calls (in `Finder`,
   `HostInput` and `VirtualPad`) are guarded and have an answer for other systems. A difference
   between systems that is only data, such as where an emulator keeps its files, goes in the
   config file.
3. **Config before code.** A controller, or an emulator that keeps its controls in an ini file, is
   added with a file and no code. Only an emulator that stores its controls some other way gets an
   adapter in `Core/Emulators`, as MAME has. No game is ever special-cased.
4. **PadAtlas never writes MAME's file format.** It runs MAME briefly with a Lua script that sets
   the mapping, MAME saves its own files, and the game is read back to confirm.
5. **Every write is safe to make.** The previous settings file is copied to a `padatlas_backup`
   folder first, and nothing is written while the emulator is running, because the emulator would
   overwrite it on exit.
6. **Only `AppException` messages reach the user.** They are written to be read. Anything else is
   a bug: it returns a general error and the details go in the log (`Log`), which also records
   every request that changes something. The log is a local file and is never sent anywhere.
7. **The Windows app sends nothing anywhere**, and the web host listens only on this computer
   unless `--lan` is given. A change that makes a network request needs to be discussed first.
8. **A bad config file is left out, not fatal.** It is reported in the app with the reason, and
   everything else still loads.

## Where a user's own files are

`%AppData%\PadAtlas` (or the folder named by the `PADATLAS_HOME` environment variable, which the
tests use): `settings.json` (which carries a `Version`; raise `Settings.CurrentVersion` when a
change would lose something in an older app; `Devices` there holds the user's names for their
controllers and the keys each sends (`sends.js`), by the key `devices.js` makes from each one's USB IDs), a `logs` folder, and a `config` folder whose files are
loaded on top of the built-in
ones.

## Tests

`tests/PadAtlas.Tests` uses TUnit and is run as a program. `CoreTests.cs` tests the core through the same API the
page uses. `PageTests.cs` starts the web host on a spare port with pretend emulator folders and
drives a headless browser through the scripts in `page/`; MAME's answers there come from fixtures
recorded from a real MAME.
