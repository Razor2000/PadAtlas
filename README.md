# PadAtlas

[![Build](https://github.com/Razor2000/PadAtlas/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/Razor2000/PadAtlas/actions/workflows/build.yml)
[![CodeQL](https://github.com/Razor2000/PadAtlas/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Razor2000/PadAtlas/actions/workflows/codeql.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

**Controller mapping for emulators.** See, and change, how your controller is mapped in your
emulators.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshot-dark.png">
  <img src="docs/images/screenshot-light.png" alt="PadAtlas showing a controller on the left joined by lines to a RetroArch RetroPad on the right" width="100%">
</picture>

PadAtlas is a controller mapper: it shows and edits the button mapping (also called input mapping,
remapping, key bindings or binds) between a gamepad, joypad, arcade stick, keyboard or mouse and
the controls of MAME, Dolphin, RetroArch, Supermodel, PCSX2, DuckStation and PPSSPP. The name is "pad", the short word for a game
controller in much of the world, and "atlas", a book of maps.

PadAtlas opens on your controllers and the players they play as. Click one to open its own page: the
device is on the left (a game controller, the keyboard or the mouse). The
controller the emulator thinks it has (an arcade panel, a steering wheel and pedals, a light gun, a
GameCube pad) is on the right, for the player it plays as. Lines join each of your buttons and keys to the
control it drives, and both ends light up when you press it. The mappings are read live from each
emulator's own settings. Click a control to change it, then press the input you want or click it in
the picture of your device; "Set all controls…" asks for each of a player's controls in turn.

> Early version. It currently supports MAME, Dolphin, RetroArch, Supermodel, PCSX2, DuckStation and PPSSPP on Windows.

## Installing

On Windows, download `PadAtlas-setup.exe` from the
[latest release](https://github.com/Razor2000/PadAtlas/releases/latest) and run it, or take
`PadAtlas.zip` and unpack it anywhere. Either needs the
[.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0); Windows offers the
download the first time PadAtlas starts without it. The installer is not signed yet, so Windows
SmartScreen asks before running it: choose "More info", then "Run anyway".

PadAtlas is applying to [SignPath Foundation](https://signpath.org) for free code signing. The
[code signing policy](#code-signing-policy) says what will be signed, who approves it, and how to
check a download today.

Elsewhere, `PadAtlas-web.zip` is the [web host](#without-a-window-the-web-host).

## What it does

- **Starts from the players.** The first screen lists your controllers, each with the player it
  plays as, and the players with their controllers. Pick a player on a controller's row or drag it
  onto a player, and swap players 1 and 2 in one click. Its buttons are set up for that player and
  taken off the others. Click a controller to open its own page and change its buttons.
- **Proves your buttons.** Press each button and move the stick; the ones that respond are marked,
  and you can drag them to where they sit on your real controller.
- **Shows the real mapping.** For MAME it asks MAME itself for a game's controls, so it sees the
  built-in defaults as well as anything you have changed. For Dolphin it reads `GCPadNew.ini` (GameCube controllers) and `WiimoteNew.ini` (Wii Remotes).
- **Uses several devices at once.** A player can have a controller, the keyboard and the mouse, for
  example mouse and keyboard for a light-gun game. Each of its devices has its own page.
- **Changes one mapping.** On a device's page, click a control in the right-hand picture or in the list. A bar docks at
  the bottom and the control pulses. Then either use the input on that device (press a button, move the stick,
  press a key, click a mouse button) or click it in the left-hand picture of your device. It
  replaces what that one device does for the control and leaves the others alone. For MAME you can
  apply it to one game or to all games. A control with several parts, such as the stick, asks for
  each part in turn.
- **Writes when you say so.** Changes to an emulator's controls (MAME's general ones, Dolphin's,
  RetroArch's and the others') wait in a bar under the header, which says what will change. "Update" writes
  them all in one go, and the bar notices when the emulator's own settings no longer match what
  PadAtlas wrote.
- **Sets a whole player in one go.** "Set all controls…" walks through every control for the
  player being shown, one at a time. Choose the input for each, Skip to leave one as it is, or
  Stop. Each choice is saved as you make it.
- **Warns when an input is used twice.** Choosing an input that already drives another control,
  for this player or another, shows which one and saves nothing until you pick a different input
  or choose "Use it for both". Controls that already share an input are marked in the list.
  MAME's general controls give some inputs to controls that no game has together (a pedal and
  Button 1, a paddle and a dial); those are not flagged.
- **Starts simple.** Pick an emulator, the installed copy of it (by version), and a controller type:
  for MAME an arcade stick and buttons, a steering wheel and pedals, or a light gun. Those are
  MAME's general controls, used by every game without settings of its own, so no game has to be
  named. "One game…" is there for a game that needs something different.
- **Players 1 to 4**, on any device: player 2 can be set up on the keyboard with no second
  controller connected. Dolphin has its four controller ports.
- **Lists your devices.** Controllers, keyboards and the mouse as MAME reports them, including
  how many buttons each has (all five mouse buttons can be mapped). A controller's row lights up
  while you press it, ✎ gives it a name of your own, and "Looks like" over its picture picks the
  controller file that draws it when it isn't recognised. A controller is remembered by its USB IDs,
  so its name and layout stay with it whichever order the controllers are plugged in.
- **Maps a Steam Controller through Steam's keys.** Emulators started outside Steam get a Steam
  Controller as the keys Steam's desktop layout sends. PadAtlas learns which key each button sends
  as you press it, draws the lines from the button, maps a control when you press the button,
  and fills a player's controls with the keys its buttons send when it is linked to that player.
- **Or takes a Steam Controller over and shows it to emulators as an Xbox controller.** With the
  [ViGEmBus driver](https://github.com/nefarius/ViGEmBus/releases) installed, a bar on the players
  screen offers it when a Steam Controller is found; without the driver, the bar's button opens
  that page. If Steam is running it asks for Steam to be
  closed, and switches once it has gone. Then
  PadAtlas reads the controller itself and feeds an Xbox 360 controller that Windows, and so every
  emulator, sees: analog stick and triggers, the right pad as the right stick, the left pad as the
  d-pad, and no keys to learn. The same bar gives it back. It lasts while PadAtlas is open, the
  two grips at the back have no Xbox button, and the driver is no longer being updated by its
  author (1.22.0 is the last release).
- **Turns the mouse on in MAME**: off, as a mouse (trackballs, spinners) or as a light gun (aims
  at the pointer), for every game (`mame.ini`) or for one (`ini\game.ini`).
- **Draws the right controller.** No game is special-cased. MAME labels every input with a generic
  type (joystick, button, pedal, paddle, dial, light gun, trackball), and the drawing is chosen
  from the types the player has.
- **Light and dark.** The page follows your system's theme, or the one you pick from the Theme
  list. Pictures of devices are drawn dark in both.
- **Keeps backups, and puts them back.** The previous settings file is copied to a `padatlas_backup`
  folder before every change, and the Emulators page lists those copies with a **Restore** button.
  The newest 50 of each file are kept.
- **Keeps set-up out of the way.** Where each emulator is installed is on a page of its own,
  under **Menu**, **Emulators…**, so the main screen is only about mapping. There you add a
  copy, choose which copy is in use, or remove one (PadAtlas forgets the folder; nothing is
  deleted). The main screen's list offers only the emulators that are set up.
- **Finds your emulators.** On that page, **Find emulators** looks at the ones running now, the
  programs installed on the computer, Steam's libraries, package managers (Scoop, WinGet,
  Chocolatey), frontends that bring their own (RetroBat, LaunchBox, EmuDeck) and an `Emulators`
  folder on any drive. **Look in a folder…** searches a folder you choose four levels down. It
  reads folder and file names and, on Windows, the list of installed programs; it runs nothing,
  and lists what it found with tick boxes: nothing is added until you click **Add ticked**.
  The places are a file, [`config/places.json`](config/places.json), so more can be added.
- **Extends with a file.** Every controller, emulator and drawing is a file in the [`config`](config)
  folder. Add one to support something new; see [Adding a controller or an emulator](#adding-a-controller-or-an-emulator).

## How changes are made

| Emulator | Read | Write |
|---|---|---|
| MAME | Runs MAME briefly, with no window, and a small Lua script that lists the inputs and what they are mapped to. For the general controls it runs `pong`, a machine built into MAME that needs no ROMs. | The same way: the script sets the mapping and MAME saves its own `cfg` files on exit, so PadAtlas never writes MAME's file format. The game is then re-read to confirm the change was kept. |
| Dolphin (and any ini-file emulator) | Reads `[GCPad1]` to `[GCPad4]` in `GCPadNew.ini`, or `[Wiimote1]` to `[Wiimote4]` in `WiimoteNew.ini` for a Wii Remote (beside the exe in portable mode, otherwise in your user profile). | Edits that one line in place. A control on the port's own device is written as `` `Button 0` ``, one on another device in full, as `` `DInput/0/Keyboard Mouse:Q` ``. |
| Supermodel | Reads the `[ Global ]` section of `Config\Supermodel.ini`, beside the program. Player 1's controls have no number in their names and player 2's end in 2. | Edits that one line in place, keeping any comment after the value. All a control's inputs go in one pair of quotes, each naming its device: `"KEY_A,JOY1_BUTTON1,MOUSE_LEFT_BUTTON"`, or `"NONE"`. |
| PCSX2 and DuckStation | Read `[Pad1]` and `[Pad2]` in `inis\PCSX2.ini` or `settings.ini` (beside the program in portable mode, otherwise in your user profile). A control has a line for each of its inputs. | Replace that control's lines, one for each input, each naming its device: `Cross = Keyboard/K` and `Cross = SDL-0/FaceSouth`. A control with nothing has no line. |
| PPSSPP | Reads `[ControlMapping]` in `controls.ini` (in `memstick\PSP\SYSTEM` beside the program, or in `Documents\PPSSPP` for an installed copy). | Replace that control's line: `Cross = 1-54,20-96`, a device number and a code for each input. |

PadAtlas refuses to change an emulator's settings while that emulator is running, because both
overwrite their settings when they exit.

The Windows app opens no network port and sends nothing anywhere. The interface is a local page
inside the app's own window.

## Without a window: the web host

`padatlas-web` serves the same page and the same core over HTTP, so PadAtlas can run where there
is no Windows desktop (Linux, a Raspberry Pi) and be used from any browser.

```powershell
dotnet run --project src\PadAtlas.Web
```

It prints an address such as `http://localhost:8377/#key=…`. Open that address: the key in it is
what lets a browser change emulator settings, so a web page you happen to have open can't. The key
is kept in your settings, so the address stays the same between runs.

- `--lan` also listens to other devices on your network, and prints the address for them. Anyone
  with that address can change your emulator settings, and it isn't encrypted, so use it only on a
  network you trust.
- `--port 9000` uses another port.
- A browser has no folder picker on the computer the emulators are on, so an emulator's folder is typed.
- Opened from another device, the page shows the controllers plugged into the computer running
  `padatlas-web`, which is where the emulators are. Opened on that computer itself, it uses the
  browser's own view of them. Adding `?input=host` or `?input=browser` to the address chooses.
  Keys and mouse clicks always come from the device the browser is on.

The core's Windows-only parts (reading controllers, and the list of installed programs when
finding emulators) are skipped on other systems, and a config file can give other values for another system
(see `"linux"` in `config/emulators/mame.json`). It has only been run on Windows so far.

## Inside MAME: the controls overlay

PadAtlas can add a small plugin to MAME that draws your controller over the game, each button
labelled with what it does in the game that is running. Click **Menu**, then **Emulators…**, at the top of the
window, then **Add in-game overlay** beside MAME; **Remove in-game overlay** takes it out again.

- It shows when a game starts and stays until someone holds Left and Button 1, or Buttons 1 and 2,
  for two seconds; its top line says so. A game with neither closes it after 10 seconds. To change
  when it shows, press Tab in a game and open
  Plugin Options, PadAtlas controls: when a game starts, always or off, those seconds, and
  "Show now".
- The labels are asked of MAME as the game runs, so they are the mappings in use, including a
  game's own. It shows the controller that drives the most of the game, player 1's controls first.
- The stick's box is named after what it moves in the game ("Stick", "Lightgun", "Paddle") and
  has the same line a player, saying what they move it with: "Mouse", "Arrow keys", "R F D G keys".
  Anything else the stick does, such as a pedal on up, is listed under it. A "Mouse" line lights
  up while the mouse is moving.
- A button lights up while it is held, and the stick shows which way it is pushed, so you can
  find a button by pressing it. Buttons the game doesn't use light up too.
- A button also lights up when anything else mapped to the same game input is pressed, such as
  the mouse in a light gun game. The top line then says what was pressed and everything that
  does the same, for example "Button 1 = Left Ctrl = Mouse left click = Pad button 1".
- The names are MAME's own for the game. Under each name is a line for every player who has that
  input, player 1 at the top, saying what they press for it: the mouse if MAME is listening to
  it, otherwise another controller, otherwise a key, or a dash where nothing they can press is
  mapped. Only the game's players get a line, so a one-player game with several coin slots shows
  one. Each player has a colour, and their line
  fills with it while they press. The panel grows taller to fit a game with more players.
- Where the buttons are drawn comes from the same controller files as the app. Saving a layout in
  the app updates the plugin's copy.
- Adding it copies `plugins/mame/padatlas` into MAME's `plugins` folder and adds `padatlas 1` to
  `plugin.ini` (the previous file is copied to `cfg\padatlas_backup`). Where MAME's plugins folder
  isn't beside the program, copy the folder there by hand, start MAME with `-plugin padatlas`, and
  put a `layouts.json` beside `init.lua` (a list of controller files' contents).

## Limits (for now)

- Controllers are numbered as MAME numbers them. A second controller that only the browser can see
  is matched to MAME's list in order, which can be wrong when two are the same model.
- MAME drops a mapping for a device that isn't connected, so connect a controller before mapping it.
- Dolphin: GameCube controllers, and a Wii Remote with a Nunchuk (its buttons, d-pad, and the
  Nunchuk's stick and buttons; not pointing, shaking or tilting, and not the Classic Controller or
  other extensions). DirectInput device names only (not XInput or SDL). A port still has to be
  plugged in inside Dolphin (Controllers: Port n as Standard Controller, or Wii Remote n as Emulated
  Wii Remote), and the Nunchuk chosen as the Wii Remote's extension there. Checked against Dolphin
  2609b's own settings file; not yet by playing a Wii game.
- The mouse is one device; MAME's second mouse or second light gun can't be mapped.
- A game with its own settings file ignores the general controls for whatever it overrides.
- RetroArch: the settings every core shares (`retroarch.cfg`), players 1 to 4, keys and controller
  buttons, d-pad and stick; not the mouse, and not per-core or per-game overrides. A control with
  nothing set uses RetroArch's own default or the controller's autoconfig profile, which PadAtlas
  doesn't read. Buttons are numbered as RetroArch's controller driver numbers them, which can differ
  from the numbers PadAtlas sees: for an Xbox controller on Windows, RetroArch's numbers for Start
  and Back are 6 and 7 and its triggers are axes, where PadAtlas would write 9 and 8, and buttons 6
  and 7 for the triggers. Checked
  against RetroArch 1.22.2 on Windows: it reads and keeps everything PadAtlas writes to its file.
  Not yet checked by playing a game with a controller.
- Supermodel: the fighting games' stick and buttons for players 1 and 2, the driving games' wheel,
  pedals, gears and view buttons, and The Lost World's light guns (trigger, off-screen, and aiming
  by keys). Not yet: steering, pedals or gun aiming on an axis (a real wheel, a stick pushed part
  way, the mouse as the gun's aim), which stay as Supermodel has them; Spikeout's and Virtua
  Striker's own buttons; the analog joystick, twin sticks, analog guns, ski, fishing and Magical
  Truck controls; and settings a game has in a section of its own. Controllers are numbered in
  PadAtlas's order, which may not be the order Supermodel's input system lists them in, and buttons
  as PadAtlas sees them: for an Xbox controller Supermodel's DirectInput numbers Back and Start 7
  and 8 and sees the triggers as an axis, where PadAtlas would write 9 and 10, and buttons 7 and 8
  for the triggers. Checked against Supermodel 0.4 (the 18 December 2026 build) on Windows: PadAtlas
  reads its settings file, a write changes only its own lines, and Supermodel reads them back
  (`-print-inputs`). Not yet checked by playing a game.
- PCSX2 and DuckStation: the standard two-stick controller (DualShock 2, Analog Controller) on ports
  1 and 2; not the multitap's ports or the other controller types. A port still has to have that
  controller chosen inside the emulator. A controller's buttons are written by the part they play
  (`FaceSouth`, `LeftShoulder`), so a button PadAtlas doesn't know the part of is refused: say what
  it is in the controller's file. Only the left stick of your controller can be chosen for a stick,
  and a stick or trigger is written as on or off at the emulator's own threshold. The controller is
  written as SDL's number for it (`SDL-0`), taken to be PadAtlas's own order; DuckStation's own
  screens write a longer identifier instead, which it also reads, and which PadAtlas shows as it is
  written without knowing whose it is. PCSX2 has one name for the left and right Ctrl, Shift and
  Alt, so only the left ones can be chosen. Checked against PCSX2 2.8.2 and DuckStation 0.1-13282 on
  Windows: PadAtlas reads their settings files, and each emulator loaded what PadAtlas wrote and
  saved it again with every line kept. Not yet checked by playing a game with a controller.
- PPSSPP: the PSP's own buttons and stick, for its one player. PPSSPP's own controls (pause,
  fast-forward, save states) and the right stick stay in PPSSPP. It reads Xbox controllers one way
  (devices 20 to 23) and every other controller another (10 up), with different codes for their
  buttons; PadAtlas takes a controller to be an Xbox one when the browser reports it as numbered the
  standard way, and numbers each sort in PadAtlas's own order. An input for a controller that isn't
  connected is shown as it is written. Only the left stick of your controller can be chosen for the
  stick, as on or off. Windows only for now: on Linux PPSSPP reads controllers through SDL and
  numbers them differently. Checked against PPSSPP 2.0.1: PadAtlas reads its settings file, and
  PPSSPP loaded what PadAtlas wrote and saved it again with every input kept. Not yet checked by
  playing a game with a controller.
- An emulator that doesn't keep its controls in an ini file needs code as well as a config file.
- A config file changed by hand is picked up when the app starts, or when you click **Reload
  config files** on the Emulators page; the app doesn't watch the folder.
- With `padatlas-web --lan`, config files can't be added from the page, because a config file
  says which files an emulator's settings are in. Put the file in the config folder and reload.

## Planned

- [Players and controllers](docs/players-and-controllers-plan.md): naming your devices, a device for each player, and mapping a whole controller in one click.
- [Emulator roadmap](docs/emulator-roadmap.md): which emulators could be added, and in what order.
- [An Emulators page](docs/emulator-management.md): finding, adding and removing emulators away from the main screen.

## Building

Needs the [.NET 10 SDK](https://dotnet.microsoft.com/download) and the Microsoft Edge WebView2
Runtime (already present on Windows 10 and 11).

```powershell
dotnet build src\PadAtlas.App
```

```powershell
dotnet run --project src\PadAtlas.App -- sf2ce
```

The optional argument is a MAME game's short name to open on.

## Tests

```
dotnet run --project tests/PadAtlas.Tests
```

About a hundred checks, in under a minute, run by [TUnit](https://tunit.dev) (restored with the build):

- **The core** (`CoreTests.cs`): loading and checking the config folder, reading and writing both
  kinds of settings file, installing and removing the MAME plugin, and turning away bad requests.
- **The web host**: the key, JSON and POST rules, and that nothing outside the page can be fetched.
- **The page, in a real browser** (`PageTests.cs` and `page/*.test.js`): a headless Edge or Chrome
  opens the page from the web host and uses it. Changing one control by key, by clicking a drawn
  button and by pressing a controller button; "Set all controls"; the shared-input warning;
  players and ports; analog controls; saving a layout. For Dolphin, RetroArch, Supermodel, PCSX2 and PPSSPP the page talks to
  the real web host and the test then reads the settings file to see what was written. MAME can't
  be stood in for by a folder, so its requests are answered from what a real MAME reported
  (`page/fixtures`), and the test checks what the page asked MAME to do.

Everything runs in temporary folders: `PADATLAS_HOME` points PadAtlas at a settings folder of the
test's own, so no real settings, and no real emulator, are touched. The browser tests are skipped,
with a message, where no Edge or Chrome is found (`PADATLAS_BROWSER` names one), and
`-- --treenode-filter "/*/*/CoreTests/*"` runs the core tests alone. The build workflow runs all of
them on every push, on Windows and on Linux.

Not covered: a running MAME (reading its controls and saving through it), the Windows app's own
window, and real controllers.

## Layout

| Folder | What it is |
|---|---|
| `config` | What the app knows: one JSON file per controller and per emulator, the drawings (SVG) and the key names. |
| `src/PadAtlas.Core` | The logic: loading and checking the config, the two adapters (`ini` for any ini-file emulator, `mame`), reading the controllers plugged into this computer, and the small JSON API the page calls. No UI. |
| `src/PadAtlas.App` | The window (WPF + WebView2) and the page in `wwwroot` (plain HTML, CSS and JavaScript). |
| `src/PadAtlas.Web` | The web host: the same page and API over HTTP, for systems without the Windows app. |
| `src/PadAtlas.Cli` | Calls the same API from the command line, and checks config files: `padatlas-cli validate config`. |
| `plugins/mame/padatlas` | The MAME plugin (Lua): the in-game controls overlay. |
| `.github/workflows` | Checks the config and builds the app on every push; a version tag publishes a release. |
| `packaging` | The Windows installer's script and the winget manifest for each release. |

## Adding a controller or an emulator

No code is needed for a controller, or for an emulator that keeps its controls in an ini file.
[config/README.md](config/README.md) has the details; in short:

- **A controller:** connect it, drag its buttons into place in the app and click **Save layout as a
  file**. Add the file it writes to `config/controllers`.
- **An emulator:** copy `config/emulators/dolphin.json`, and change the file names, the keys of its
  controls and how it writes a button or a key. Add a drawing to `config/drawings` if none fits.
- **Try it first:** on the Emulators page, **Add a config file…** takes the file (and its drawing)
  and loads it straight away; nothing has to be rebuilt or restarted. A file with a mistake is
  refused and the reason is shown. Files you put in `%AppData%\PadAtlas\config` yourself are
  loaded when the app starts, or when you click **Reload config files**.

An emulator that stores its controls some other way needs a new adapter in
`src/PadAtlas.Core/Emulators`, as MAME has.

## Contributing

Changes are welcome: a config file for a controller or an emulator is the easiest place to start.
[CONTRIBUTING.md](CONTRIBUTING.md) says how to build, test and send a change,
[docs/architecture.md](docs/architecture.md) how the code is put together, and
[docs/coding-standards.md](docs/coding-standards.md) the rules it follows and
[docs/releasing.md](docs/releasing.md) how a version is published. Security problems go
through [SECURITY.md](SECURITY.md), not a public issue.

## Code signing policy

Releases are not signed yet. PadAtlas is applying for free code signing for open source projects;
once that is in place this section describes how signed releases are made.

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org).

- **What is signed:** `PadAtlas.exe` and the installer `PadAtlas-setup.exe`, built from this
  repository's source by its [Build workflow](.github/workflows/build.yml) on GitHub's runners
  when a version tag is pushed. Nothing built on a contributor's own computer is signed.
- **Committers and reviewers:** changes reach `main` only through a pull request that passes the
  checks. The people who can merge are the
  [repository's maintainers](https://github.com/Razor2000/PadAtlas/graphs/contributors); at
  present that is [Razor2000](https://github.com/Razor2000).
- **Approvers:** each release is approved for signing by a maintainer:
  [Razor2000](https://github.com/Razor2000).
- **Checking a release:** every release also carries SHA-256 checksums and a build provenance
  attestation. [docs/releasing.md](docs/releasing.md#checking-a-download) says how to check them.

### Privacy policy

This program will not transfer any information to other networked systems unless specifically
requested by the user or the person installing or operating it. The Windows app opens no network
port. The web host listens only on the computer it runs on unless it is started with `--lan`.

## Trademarks

PadAtlas is not affiliated with or endorsed by the MAME team, the Dolphin Emulator Project,
Nintendo, or any controller maker. Names are used only to say what the app works with. It contains
no emulator, game or BIOS code.

## Licence

MIT. See [LICENSE](LICENSE).
