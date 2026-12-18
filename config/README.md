# The config folder

PadAtlas is controller mapping for emulators: it shows and changes how a gamepad, arcade stick,
keyboard or mouse is mapped to an emulator's controls. Everything PadAtlas knows about a controller or an emulator is a file in this folder. To support a
new one, add a file. No code changes.

| Folder | One file per | Side of the app |
|---|---|---|
| `controllers/` | physical controller | left: "My devices" |
| `emulators/` | emulator, with the controller types it offers | right: "Acts as" |
| `drawings/` | picture of an emulated controller (SVG) | right |
| `keys.json` | — the keyboard keys the app knows, with their labels | both |
| `places.json` | — where **Find emulators** looks for programs | the Emulators page |
| `schema/` | — what each kind of file may contain, for your editor | none |

## Try a file without rebuilding

PadAtlas loads two folders when it starts:

1. the `config` folder beside `PadAtlas.exe` (this folder, as built), then
2. your own: `%AppData%\PadAtlas\config`, with the same sub-folders.

A file in your own folder is added, or replaces the built-in file of the same name. There are two
ways to try a new controller or emulator, both on the **Emulators** page and neither needing a restart:

- **Add a config file…** (or drop the files on that section): an emulator or controller `.json`,
  with its drawing `.svg` if it has one of its own. The file is checked first. One with a mistake is
  refused, the reason is shown and nothing is kept; a good one is copied to your own folder and loaded.
- Put the file in your own folder yourself, then click **Reload config files**. A file with a
  mistake is left out and the reason is listed there (the page's button at the top turns red).

To check files from the command line:

```powershell
dotnet run --project src\PadAtlas.Cli -- validate config
```

## Let your editor check the file

The `schema` folder holds a JSON Schema for each kind of file. A file that names its schema on its
first line gets completion, descriptions and red underlines for mistakes in editors that understand
JSON Schema (VS Code does, with nothing to install):

```json
{
  "$schema": "../schema/controller.schema.json",
  "name": "My controller",
```

Use `emulator.schema.json` for an emulator. The path is from the file to the schema, so a file in
your own folder needs the full path to the `schema` folder beside `PadAtlas.exe`. The line is for
the editor only: PadAtlas reads the file the same with or without it, and its own check
(`padatlas-cli validate`) finds more than a schema can, such as a control that points at a part its
drawing doesn't have. An editor may complain about comments in a `.json` file; PadAtlas allows them.

`"formatVersion": 1` may also be given. It is 1 when left out, and is there so that a later change
to the format can tell old files from new.

## Share it

Add the file to this folder in the project and open a pull request. GitHub checks every config file
and builds the app (`.github/workflows/build.yml`); the built app is attached to the run, and a
version tag (`v1.2.3`) publishes it as a release.

---

## Add a controller

**The easy way:** connect it, open PadAtlas, press its buttons, drag them to where they sit on the
real controller, then click **Save layout as a file**. The file is written to
`%AppData%\PadAtlas\config\controllers`. Copy it here to share it.

**By hand:**

```json
{
  "name": "Picade Player X",
  "match": ["Picade Player X"],
  "buttons": 12,
  "layout": {
    "stick": [20, 56],
    "1": [48, 44], "2": [63, 38]
  },
  "labels": { "11": "Start", "12": "Coin" },
  "roles": { "west": 1, "north": 2, "r1": 3, "south": 4, "east": 5, "r2": 6, "start": 11, "back": 12, "dpad": "stick" }
}
```

| Property | Meaning |
|---|---|
| `name` | What to call it. |
| `match` | Pieces of the name the controller reports (shown in the device list). Case is ignored. The file matching the most of the name wins; `"*"` matches anything. |
| `buttons` | How many buttons to draw before the controller is connected. |
| `layout` | Where each control is drawn: `[x, y]` in percent of the board, from the top left. `"stick"`, or a button number counted from 1. Buttons left out are placed in rows along the bottom. |
| `labels` | Optional. What is printed on a button, by button number, if not its number. |
| `roles` | Optional. What each button is for, so linking the controller to a player can fill that player's controls: `south east west north` (the face buttons, by where they sit), `l1 r1 l2 r2`, `back start guide l3 r3`, each a button number, and `"dpad": "stick"`. An emulator type's `defaults` says which role drives each of its controls. |

---

## Add an emulator

Most emulators keep their controller settings as `key = value` lines in sections of an `.ini` file.
For those, `"adapter": "ini"` and a config file is all that is needed. `emulators/dolphin.json` is a
complete example.

```json
{
  "id": "dolphin",
  "name": "Dolphin",
  "adapter": "ini",
  "exe": ["Dolphin.exe"],
  "portable": { "marker": "portable.txt", "folder": "{dir}\\User\\Config" },
  "configFolders": ["{appdata}\\Dolphin Emulator\\Config"],
  "syntax": { ... },
  "types": [ ... ],
  "keys": { "KeyA": "A", "ArrowUp": "UP" }
}
```

| Property | Meaning |
|---|---|
| `id` | Short lower-case name, unique among emulators. |
| `name` | Shown in the app. |
| `adapter` | `"ini"`, or `"mame"` (MAME only: it is read and changed by running MAME itself). |
| `exe` | The program's file name(s). The user points the app at the folder that holds it. |
| `process` | Optional. The running program's name, if not the exe's. The app won't change settings while it runs. |
| `version` | Optional. `{ "exeText": ["pattern", ...] }`: patterns searched for in the exe; the first group is the version. Without it the exe's own version property is used. |
| `portable` | Optional. `marker` is a file beside the exe that means "settings are kept beside the exe"; `folder` is where they then are. |
| `configFolders` | Where the settings are otherwise. The first that exists is used. `{dir}` is the emulator's folder; also `{appdata}`, `{localappdata}`, `{documents}`, `{home}`. Either slash can be written. For the `"mame"` adapter the first one is where MAME keeps its `cfg` folder and `mame.ini`, if not beside the program. |
| `find` | Optional. Folders the program is often installed in, looked at by **Find emulators**. The same `{…}` names, plus `{programfiles}`, `{programfilesx86}` and `{systemdrive}` (`C:`). The last part can have a `*`, as in `{home}\scoop\apps\dolphin*`. A folder that isn't there is passed over. These are Windows folders: give `linux` or `macos` their own. |
| `perGame` | `"mame"` adapter only: also offer "One game…". |
| `linux`, `macos` | Optional. Values that differ on that system: any of `exe`, `process`, `portable`, `configFolders`, `find`, `syntax`. The values outside these blocks are for Windows. For example `"linux": { "exe": ["mame"], "configFolders": ["{home}/.mame"] }`. |
| `syntax` | How the emulator writes an input. See below. |
| `types` | The controller types it offers. See below. |
| `keys` | The emulator's name for each key, by the key's code in `keys.json`. A key left out can't be mapped for this emulator. |

### `syntax`: how an input is written in the file

| Property | Dolphin's value | Meaning |
|---|---|---|
| `or` | `" \| "` | Goes between two inputs that both drive a control. |
| `quote` | `` "`{input}`" `` | Wrapped round every input. Use `"{input}"` for none. |
| `onOtherDevice` | `"{device}:{input}"` | An input on a device other than the port's own. |
| `padDevice` | `"DInput/{index0}/{name}"` | A controller's device name. `{name}` is its name, `{index0}` counts same-named controllers from 0 (`{index1}` from 1), `{n}` is its number among all controllers, from 1, and `{n0}` the same from 0 (SDL's `SDL-0`). `{x0}` is its number from 0 among the controllers of its own sort: those numbered the standard way, or the rest (PPSSPP's `10` and `20`). |
| `keyboardDevice` | `"DInput/0/Keyboard Mouse"` | The keyboard's device name. |
| `mouseDevice` | `"DInput/0/Keyboard Mouse"` | The mouse's device name. |
| `padButton` | `"Button {n0}"` | A controller button. `{n0}` counts from 0, `{n1}` from 1. |
| `padNames` | none | For an emulator that names buttons by what they are, as SDL does, instead of numbering them. See below. |
| `padButtons` | none | A controller's buttons by name, in their own order from the first, where `padButton` can't write them (PPSSPP's `188`, `189`…). Used after `padNames` and before `padButton`. |
| `standardPad` | none | What differs for a controller the browser says is numbered the standard way, which on Windows is one read through XInput (an Xbox controller): any of `padDevice`, `padButton`, `padButtons`, `padNames`, `padStick` and `padHat`. For an emulator that names those controllers' device and buttons differently from the rest, as PPSSPP does. |
| `padStick` | `{ "left": "Axis X-", ... }` | The stick's four directions. |
| `mouseButton` | `"Click {n0}"` | A mouse button, in the order left, right, middle, 4, 5. |
| `mouseOther` | `"^(Cursor\|Axis) "` | Optional pattern for other mouse inputs, so they are shown as the mouse's. |
| `mouseButtons` | none | The mouse buttons by name, left, right, middle, 4, 5, where they are not numbered: Supermodel's `["LEFT_BUTTON", "RIGHT_BUTTON", "MIDDLE_BUTTON"]`. |
| `padHat` | none | The d-pad's four directions, where the emulator sees it as a hat: `{ "up": "POV1_UP", ... }`. |
| `none` | none | What is written for a control with nothing set: Supermodel's `"NONE"`. |
| `wrap` | none | What goes round a control's whole value, with `{value}` for it. Supermodel puts one pair of quotes round all a control's inputs, `"KEY_1,JOY1_BUTTON9"`, so its `wrap` is `"\"{value}\""` and its `quote` is left out. |
| `comment` | none | What starts a comment after a value on its line, such as `";"`. The comment is left off what is read and kept when the value changes. |
| `deviceAlways` | none | `true` for an emulator whose ports have no device of their own, so that every input names its device, written with `onOtherDevice`: Supermodel's `JOY1_BUTTON1` is `"onOtherDevice": "{device}_{input}"` with `"padDevice": "JOY{n}"`. |
| `repeat` | none | `true` for an emulator that gives a control a line for each of its inputs, the same key repeated, and no line when it has none (PCSX2, DuckStation: `Cross = Keyboard/K` then `Cross = SDL-0/FaceSouth`). PadAtlas reads the lines as one value joined with `or` and writes them back as lines, so `or` must be something no input contains. |

Emulators built on SDL's game controller support write a button by what it is, not by its number:
`FaceSouth`, `LeftShoulder`, `DPadUp`. For those give `padNames`, the emulator's name for each role
(the same roles a controller file's `roles` uses), with a d-pad direction as `dpad:up`:

```json
"padNames": {
  "south": "FaceSouth", "east": "FaceEast", "west": "FaceWest", "north": "FaceNorth",
  "l1": "LeftShoulder", "r1": "RightShoulder", "l2": "+LeftTrigger", "r2": "+RightTrigger",
  "back": "Back", "start": "Start", "guide": "Guide", "l3": "LeftStick", "r3": "RightStick",
  "dpad:up": "DPadUp", "dpad:down": "DPadDown", "dpad:left": "DPadLeft", "dpad:right": "DPadRight"
}
```

Which of a controller's buttons plays a role comes from the browser, when it reports the controller
as numbered the standard way, and otherwise from the controller's own file (`roles`). So a name is
only right for a controller the emulator recognises as a game controller, and whose file says what
its buttons are for. A button with no role is written with `padButton` where that is given too, and
is refused with the reason otherwise. `padNames` is for the one-value style only.

Some emulators instead give a control a line of its own for each kind of device. RetroArch does:
`input_player1_a = "x"` is the key, `input_player1_a_btn = "0"` the controller button and
`input_player1_a_axis = "+0"` the controller axis. For those, set `"style": "perDevice"` and say
what follows the control's key for each kind (see `emulators/retroarch.json`):

| Property | Example | Meaning |
|---|---|---|
| `style` | `"perDevice"` | Leave out for the one-value style above. |
| `quote` | `"\"{input}\""` | What goes round a value. |
| `none` | `"nul"` | The value that means nothing is mapped. |
| `keyboardSuffix` | `""` | What follows the control's key for its keyboard line. |
| `padButtonSuffix` | `"_btn"` | For its controller button line. |
| `padAxisSuffix` | `"_axis"` | For its controller axis line. |
| `padButton` | `"{n0}"` | A button's value. |
| `padHat` | `{ "up": "h0up", ... }` | The d-pad's four directions, written on the button line. |
| `padStick` | `{ "left": "-0", ... }` | The stick's four directions, written on the axis line. |

In this style a player's controller is the one with the player's number, and the mouse can't be mapped yet.

### `types`: the controllers it can be set up as

```json
{
  "id": "gc",
  "name": "GameCube controller",
  "drawing": "gamecube-controller.svg",
  "file": "GCPadNew.ini",
  "section": "GCPad{port}",
  "ports": 4,
  "deviceKey": "Device",
  "controls": [
    { "key": "Buttons/A", "name": "A", "target": "a" },
    { "key": "Triggers/L", "name": "L trigger", "target": "l", "also": ["Triggers/L-Analog"] }
  ]
}
```

| Property | Meaning |
|---|---|
| `id`, `name` | Short lower-case id; the name shown in the app. |
| `drawing` | A file in `drawings/`. |
| `file` | The settings file, in the emulator's settings folder. |
| `section` | The section for a port, without its brackets. `{port}` is the port number from 1. Leave it out for a file with no sections, and put `{port}` in each control's `key` instead. A section that every port shares has no `{port}`; then each `key` has it, or `{portAfter1}`, which is the number too but nothing for port 1 (Supermodel's `InputPunch` and `InputPunch2` are `InputPunch{portAfter1}`). |
| `ports` | How many controller ports (players) there are. |
| `deviceKey` | Optional. The key that names the port's own device, if the emulator has one. |
| `padIndex` | Optional. The key that says which controller a port uses, by its number from 0, with `{port}`, such as RetroArch's `input_player{port}_joypad_index`. Linking a controller to a player sets it, and leaves its buttons to the emulator's own profile for it. |
| `defaults` | Optional. The role (see `roles` for controllers) that drives each control when a controller is linked to a player, by the control's `key`; a stick direction is `dpad:up` and so on: `{ "Buttons/A": "south", "Main Stick/Up": "dpad:up" }`. |
| `plugged` | Optional. A separate setting that says whether a controller is plugged into the port: `file`, `section` (which can have `{port}` in it), `key` (`{port}` from 1, `{port0}` from 0), the value that means `unplugged`, the `default` per port when the setting is absent, and a `hint` telling the user how to plug one in. |
| `note` | Optional. Anything the user should know about this type, shown under the mappings. |
| `controls` | One per control: its `key` in the file, the `name` to show, and the `target`: the part of the drawing it joins (`data-c` in the SVG). `also` lists other keys that always take the same value. Only these keys can ever be written. |

For the `"mame"` adapter a type has no file or controls, because MAME describes its own inputs.
Instead: `show` is a pattern for the MAME input types the type lists, `usedWhen` a pattern that picks
this type's drawing for a game, and `targets` maps a drawing part to a pattern of input types
(anything else joins the part named after it, such as `BUTTON1`). `defaults` gives the role (see
`roles` for controllers) that drives each input when a controller is linked to a player, by the
input's name without the player: `{ "JOYSTICK": "dpad", "BUTTON1": "west", "START": "start" }`.
`JOYSTICK` stands for its four directions.

---

## Add a place to look for emulators

**Find emulators** looks in each emulator's own `find` folders, and in the places in `places.json`:
folders that hold many programs, such as a package manager's or a frontend's. Every emulator is
looked for in every place, so a place is written once, not once per emulator.

```json
{
  "windows": [
    { "name": "Scoop",    "folders": ["{home}\\scoop\\apps\\*\\current"], "depth": 0 },
    { "name": "RetroBat", "folders": ["{anydrive}\\RetroBat\\emulators"], "depth": 2 }
  ],
  "linux": [ ... ],
  "macos": [ ... ]
}
```

| Property | Meaning |
|---|---|
| `name` | Shown beside an emulator found there, as "in Scoop". |
| `folders` | Where to look. The `{…}` names an emulator's `find` takes, and `{anydrive}`, which is tried as every fixed drive (`C:`, `D:`…). Any part can have a `*` for "every folder here". A folder that isn't there is passed over. |
| `depth` | How many levels below each folder to look, from 0 (the folder itself) to 4. Keep it as small as will do: a big folder looked through deeply is slow, and the whole search stops after 12 seconds. |

Your own `places.json` in `%AppData%\PadAtlas\config` replaces the built-in one, so copy it and add to it.
Steam's libraries and Windows' list of installed programs are looked at as well; the app reads those itself.

---

## Add a drawing

A drawing is an ordinary SVG file with `viewBox="0 0 600 400"`. Draw it in any editor, then mark the
parts with these attributes:

| Attribute | Meaning |
|---|---|
| `data-c="a"` | A part lines can join to. It lights up when driven, and is hidden if the controller has no such control. The value is a control's `target`. |
| `data-if="a b"` | Show this part only when one of those controls is in use (for labels and decoration). |
| `data-unless="a b"` | Hide this part when one of those controls is in use. |
| `data-name="a"` | A `<text>` whose content becomes the control's name. |

Text classes: `m` is muted, `d` is dark (for light-coloured buttons). Only plain shapes and text are
kept: scripts, links and images are removed.

## Add a key

Add its code and label to `keys.json`, then its name to `keys` in each emulator's file. The code is
the browser's `KeyboardEvent.code` (for example `KeyA`, `ArrowUp`, `Numpad0`); the app tells you the
code when you press a key it doesn't know.

Take key names from the emulator's own documentation or settings file: a name MAME doesn't know
makes MAME fail when the mapping is saved.
