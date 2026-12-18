# Proposal: an Emulators page

Move everything about *which* emulators are set up off the main screen, so the main screen is only
about mapping. All five steps of "Order to build it" are built; what is still open is listed under them.

## Before step 1

- The main page ([index.html](../src/PadAtlas.App/wwwroot/index.html)) has an **Emulators** card
  under the mappings. Per emulator it shows a found / not set badge, the folder, a
  "Choose folder…" / "Add another copy…" button and, for MAME, the in-game overlay button. Config
  file problems and the note about the user's config folder are shown there too.
- Folders come from a native folder picker in the Windows app (`Api.PickFolder`) or a typed path
  in the web host (`canBrowse` is false there).
- `Settings` keeps `EmulatorPaths` (the copy in use) and `Installs` (every copy added), per
  emulator id. A copy can be added but never removed.
- The emulator dropdown lists every emulator in the config folder, installed or not.
- Config files are read once, when the app starts.
- Nothing looks for emulators: the user must know where each one is.

## Where it should live

| Option | For | Against |
|---|---|---|
| **A. A second view in the same page** (recommended) | One code path for the Windows app and the web host; room for lists and scan results; the main view keeps its state underneath | A little view-switching code |
| B. A modal dialog over the main page | Least work | Cramped once there are scan results, several copies per emulator and config problems |
| C. A native WPF menu and window | Looks like a desktop app | Doesn't exist in the web host, so everything is built twice |

**A**: `index.html` gets a second top-level block, `<div id="manage" hidden>`, beside `#wrap`. A
header button, **Emulators…**, swaps which of the two is shown; **Back to mapping** swaps back.
(Since then the button has moved into the header's **Menu**, and the page has a **← Back** button.)
Keep which view is open in the page's `state`, not in the address: the web host already uses the
address's `#…` part for its key and reloads when it changes.

Other ways in, so the user never has to hunt for it:

- The last entry in the emulator dropdown: **Manage emulators…**
- The message shown on the right when the chosen emulator has no folder becomes a button that
  opens the page ("Choose the folder where MAME is installed" today).
- First run with nothing set up: the right column shows one button, **Find my emulators**.

## What the main screen keeps

- The three dropdowns (emulator, installed version, controller type), game and player.
- The emulator dropdown lists only emulators that have a working copy, plus "Manage emulators…".
- The **Emulators** card goes. **About this setup** takes the full width of that column.

## What the page has

### 1. Set up

One row per emulator that has at least one copy. Under it, one line per copy:

- version, folder, whether its program is still there, and where its settings were found
  (portable or the user profile), which today is invisible;
- **Use this one**, **Remove from PadAtlas** (forgets the folder, deletes nothing), **Open folder**
  (Windows app only);
- **Add another copy…**
- extras that belong to the emulator rather than to a mapping: MAME's **Add / Remove in-game
  overlay**; later, **Open backups** for the `padatlas_backup` folder.

### 2. Find on this computer

A **Find emulators** button runs a scan and lists what it found, each with a tick box, already
ticked unless that folder is set up already. **Add ticked** saves them. Nothing is added silently.

Where the scan looks, cheapest and most certain first:

| Source | How | Notes |
|---|---|---|
| Emulators running now | Match each config's `process` name to a running program and take its folder | Exact. "Start the emulator, then click Find" works for anything |
| Known places | A new optional `find` list in each emulator's config file, e.g. `{programfiles}\Dolphin-x64`, with the same `{…}` placeholders as `configFolders` | Needs `{programfiles}` and `{programfilesx86}` added |
| Windows' list of installed programs | The Uninstall keys in the registry (machine and user), matching the display name, reading the install location | Windows only: keep it out of the shared core path behind a system check |
| Package managers | Scoop (`{home}\scoop\apps`), WinGet's portable packages folder | Confirm paths |
| Frontends that bundle emulators | RetroBat (`emulators\`), EmuDeck, LaunchBox (`Emulators\`), Steam libraries (RetroArch) | Confirm paths; add as people ask |
| A folder the user chooses | **Look in a folder…**: search it a few levels deep for any known program name | One pick finds a whole `D:\Emulators` folder. Cap the depth and the time |

On Linux the same list becomes: the `PATH`, Flatpak folders under `{home}/.var/app`, and RetroPie's
folders, from each config's `linux` block.

The scan only reads folder and file names and runs nothing, except that a found copy's version is
read the way it is now. It should run off the turn-taking the settings changes use, report as it
goes, and be cancellable.

### 3. Add an emulator PadAtlas doesn't know

- **Not set up**: the emulators in the config folder with no copy yet, each with
  **Choose folder…**. This is where the long tail lives once the roadmap adds a dozen more.
- **Add a config file…**: pick or drop a `.json` file; it is checked, copied to the user's config
  folder and loaded straight away. Needs config reloading (below).
- **Config problems**: the list shown in the Emulators card today, with the file name, plus
  **Reload config files** and the path of the user's config folder.
- A link to [the roadmap](emulator-roadmap.md) for what is planned.

## Changes behind the page

| Where | Change |
|---|---|
| `Api.cs` | `/api/scan` (optional folder to look in), `/api/install/remove`, `/api/config/reload`, `/api/config/import`, `/api/open` (Windows app only). `/api/setpath` already covers "use this one" and "add" |
| `Settings.cs` | `Forget(id, dir)`: removes a copy; if it was the one in use, the next working copy takes over |
| `Config.cs` | Optional `find` list per emulator, and per `linux` / `macos` block; the two new placeholders; make loading repeatable so a reload replaces the whole set |
| New `Finder.cs` in Core | The scan, one small method per source, each returning (emulator id, folder, source). Shared by every adapter through the existing `Exe(def, dir)` check |
| `State()` | Per copy, also return where its settings folder was resolved |
| `js/`, `index.html`, `style.css` | The `#manage` view, the header button, the dropdown entry, and removing the Emulators card |
| Web host | Scan and import need the key like every other call. "Look in a folder" takes a typed path, as choosing a folder does now. No **Open folder** |
| README | "Limits": drop "picked up when the app starts" once reload exists; describe the page |

## Order to build it

1. **Done.** The view switch, with the current Emulators card moved into it unchanged. The header
   button and the "choose the folder" messages open it; Esc or the same button goes back. The
   dropdown entry and the first-run button are in step 2.
2. **Done.** Each copy is listed with **Use this one** and **Remove**; the dropdown lists only
   emulators that are set up, then "Manage emulators…"; with none set up the right column says so
   with a **Find my emulators** button, which opens the page and starts the scan.
3. **Done.** Scan: running programs, `find` hints, the `PATH` and "Look in a folder…" (no
   Windows-only code). `Finder.cs`, `/api/scan`, `/api/install/add`. Not built: progress as it
   goes and cancelling; a folder search just stops after 12 seconds and says so.
4. **Done.** Scan: Windows' installed programs and "App Paths" (the registry, read only, behind a
   system check), Steam's libraries (from `libraryfolders.vdf`), and a new `config/places.json`
   for package managers, frontends and an `Emulators` folder on any drive. The folders in
   `places.json` are from memory of each tool's defaults and still need confirming on real installs.
   Not done: Start-menu shortcuts.
5. **Done.** Reload and import of config files: a **Config files** section with **Add a config
   file…** (pick or drop; an emulator, controller or drawing) and **Reload config files**.
   An imported file is kept only if the config then loads with no new problem. Importing is off
   in the web host's `--lan` mode. `places.json` and `keys.json` can't be imported, only reloaded.

Still open from this proposal: **Open folder** and **Open backups**, where each copy's settings
were found, progress and cancel for a scan, and Start-menu shortcuts.

## To decide

- Should the main dropdown hide emulators with no copy, or show them greyed with "set up…"?
  (Built as: hidden.)
- Is a header button enough, or should the Windows app also have a real menu bar?
- Should a scan run by itself on first start, or only when the button is clicked?
