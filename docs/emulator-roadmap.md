# Emulator roadmap

Which emulators PadAtlas could support, how much work each is, and the order to do them in.

Supported today: MAME (own adapter), Dolphin GameCube pads and Wii Remotes with a Nunchuk, RetroArch, Supermodel, PCSX2, DuckStation and PPSSPP (all six `"adapter": "ini"`).

> The settings formats below are from memory of each emulator, not yet checked against a current
> release. The first job for every entry is to look at a real settings file. Treat anything marked
> "confirm" as a guess.

## What decides the work

An emulator is one of three kinds:

1. **Config file only.** Its bindings are `key = value` lines that the `ini` adapter already
   understands. Add `config/emulators/<id>.json` and, if needed, a drawing.
2. **Config file plus a new `syntax` option.** Still an ini file, but the value has a shape the
   adapter can't read or write yet. One piece of adapter work usually unlocks several emulators.
3. **New adapter.** The bindings are in YAML, XML, JSON, TOML or a format of its own. Needs code in
   `src/PadAtlas.Core/Emulators`, as MAME has.

## Adapter work that unlocks emulators

Each of these is a change to `IniEmulator.cs`, the page's `ini` code in `js/ini.js`, the schema check
in `Config.cs` and `config/README.md`.

| # | Gap | What it means | Unlocks |
|---|---|---|---|
| G1 | Named controller buttons | **Done for the one-value style** (`syntax.padNames`, see `config/README.md`): the emulator's name for each role, used before `padButton`. Which button plays a role comes from the browser's "standard" mapping where it reports one, and otherwise from the controller file's `roles`, so a name is only right for a controller SDL recognises. The names differ between emulators (PCSX2 `FaceSouth`, DuckStation `A`), so each config file carries its own table. Not done for the `perDevice` style, so RetroArch's numbering caveat stands. | PCSX2, DuckStation, Switch and 3DS emulators |
| G2 | Device always written in the value | **Done** (`syntax.deviceAlways`, added for Supermodel, with `{n0}` in `padDevice` for `SDL-0`). What was found before: PCSX2 and DuckStation put the device in every binding (`SDL-0/FaceSouth`, `Keyboard/Up`) and have no per-pad device key. Reading already works with `"onOtherDevice": "{device}/{input}"`. Writing does not: with no `deviceKey` the page treats every device as the port's own and leaves the prefix off (`iniCode` in `js/ini.js`). Needs a syntax option that says the device is always written. | PCSX2, DuckStation |
| G3 | Several bindings as repeated lines | **Done** (`syntax.repeat`): the adapter reads the lines as one value joined with `or` and writes them back as lines, so the page needed no change. What was found before: Both store a control's bindings as the same key on several lines, and a control with none as no line at all. Today `ReadIni` keeps only the last of repeated lines and `SetLine` replaces only the first, so both the read and the write in `IniEmulator.cs` need a "repeated lines" mode: read them as a list, and on write remove them all and add one per binding. Two inputs pressed together are one binding joined by ` & `. | PCSX2, DuckStation |
| G4 | List in one quoted value | **Done** (`syntax.wrap`, `deviceAlways`, `mouseButtons`, `comment`; `{n}` in `padDevice`). `"KEY_1,JOY1_BUTTON9"`: the quote goes round the whole value, not each input, and the device is part of the input's name (`JOY{n}_BUTTON{n1}`, the controller's number among all controllers, not among those of its name). | Supermodel |
| G5 | Several kinds in one value | `key(120) button(0) axis(1+)`: one value holds a slot per kind of device, each with its own template. | mupen64plus family |
| G6 | Parameter-string values | `engine:sdl,guid:…,port:0,button:1`, with a second `…\default=false` line per control. Needs the controller's SDL GUID. | Switch and 3DS emulators |
| G7 | One file per device | The mapping file is named after the controller, not the player. | Flycast |
| G8 | Irregular player keys | **Done for Supermodel** with `{portAfter1}` in a key: the port's number, but nothing for port 1 (`InputPunch`, `InputPunch2`). Supermodel needed no more than that: Start and Coin are numbered for both players (`{port}`). A list of keys, one per port, is still to do for an emulator whose players use different names or sections (mGBA: confirm). | Supermodel, mGBA |

Numeric key codes (PPSSPP, mGBA, mupen64plus) need no adapter work: an emulator's `keys` table can
hold numbers as easily as names.

## Order of work

### Phase 0: groundwork

- Check RetroArch against a running copy (the README says it has only been checked against source).
  **Done** on 18 December 2026 with RetroArch 1.22.2 (64-bit Windows, a fresh portable copy):
  - Its own first `retroarch.cfg` has every key the config file names, in the form PadAtlas
    expects, for players 1 to 8.
  - All 87 key names in `keys`, a button number, `h0up` and the other d-pad values, `+0` and the
    other stick values and a controller number were written to the file. RetroArch kept every one
    when it read and saved the file again. (A name it doesn't know comes back as `nul`, which was
    checked too, so a kept value is a value it understood.)
  - A write made by PadAtlas itself changed only the lines it meant to, and RetroArch kept them.
    This found a bug, now fixed: RetroArch ends its lines the Unix way on Windows, and PadAtlas was
    writing the whole file back with Windows endings.
  - Not checked: a game played with a controller, and RetroArch's own controller screen.
  - Learnt for later: each control also has a mouse button line (`input_player1_a_mbtn = "1"`),
    which is how the mouse could be mapped. With RetroArch's default `xinput` driver an Xbox
    controller is numbered A 0, B 1, X 2, Y 3, LB 4, RB 5, Start 6, Back 7, L3 8 (its own profile's
    lines, turned from RetroPad's names to the controller's), with the triggers as axes `+4` and
    `+5`. A browser numbers Back 8, Start 9, L3 10 and has the triggers as buttons 6 and 7, so the
    numbering caveat is real for those. G1's roles would let PadAtlas write RetroArch's number for
    a role, if `padNames` is extended to the `perDevice` style.
- Build the SDL name table (G1) and the check for G2 and G3, since phase 3 depends on them.
  **Done** on 18 December 2026: G1 is `syntax.padNames`; G2 and G3 were checked against the
  emulators' source and both need adapter work, described in the table above.

### Phase 1: Dolphin Wii Remotes (config only)

**Done** on 18 December 2026, from the `WiimoteNew.ini` of Dolphin 2609b: the `wii` type in
`config/emulators/dolphin.json` and `drawings/wii-remote-nunchuk.svg`.

- `WiimoteNew.ini`, sections `Wiimote1` to `Wiimote4`, same value syntax as `GCPadNew.ini`. Dolphin
  writes a plain name bare (`Q`, `RETURN`) and anything else in backticks (`` `Click 0` ``, `` `1` ``);
  it reads both, and keeps what PadAtlas writes, which is always in backticks.
- Plugged in: `Source` in the port's own section (0 none, 1 emulated, 2 real), left out of the file
  for Dolphin's defaults (port 1 emulated, the rest none). This needed one small change to the
  adapter: `plugged`'s `section` can have `{port}` in it. The default per port is from Dolphin's
  source; the numbers 0, 1 and 2 are from memory and no file here had the line, so confirm them.
- The Nunchuk's controls are in the same section, as `Nunchuk/Buttons/C`, `Nunchuk/Stick/Up`. They
  only count when `Extension = Nunchuk`. PadAtlas doesn't read or set `Extension`; the type's note
  tells the user to choose it in Dolphin. Showing it, and other extensions (Classic Controller),
  would need a way to say "these controls belong to this value of that key".
- Motion is left out: `IR/…` (pointing), `Shake/…`, `Tilt/…`, `Swing/…`, and the accelerometer and
  gyroscope keys. Most Wii games need pointing or shaking, so this is the next thing to add here.
- Checked: PadAtlas reads all 17 controls from the real file; a write changed only its own lines,
  in port 1 and in port 2's empty section; Dolphin 2609b then loaded that file and saved it again
  with those lines kept and nothing else changed. Not checked: Dolphin's own controller screen, and
  a Wii game played.

### Phase 2: Supermodel (G4, G8) — done

- Sega Model 3. `Supermodel.ini` in `Config\` beside the exe. The file isn't in Supermodel's
  repository or its download: Supermodel writes it the first time it runs. The section is written
  `[ Global ]`, with spaces, which the adapter now takes as `[Global]`.
- Three controller types on the existing drawings: the fighting games' stick and four buttons
  (players 1 and 2), the driving games' wheel, pedals, gears and view buttons (one player), and The
  Lost World's guns (players 1 and 2).
- What the real file showed that the plan had not: a comment can follow a value on its line
  (`InputSteeringLeft = "KEY_LEFT"      ; digital, turn wheel left`), so comments are left off what
  is read and kept on a write; mouse buttons have names, not numbers (`MOUSE_LEFT_BUTTON`); a
  control with nothing is `"NONE"`; and Start and Coin are numbered for both players while every
  other control has no number for player 1.
- Left out, and the next things to add here:
  - Whole-axis controls (`InputSteering = "JOY1_XAXIS"`, `InputGunX = "MOUSE_XAXIS,JOY1_XAXIS"`).
    The one-value style has no way to write a whole axis yet, only a direction of one. A real wheel
    or the mouse as the gun's aim therefore stays as Supermodel has it.
  - Spikeout's and Virtua Striker's buttons, which are keys of their own (`InputShift`,
    `InputShortPass`) on the same panel buttons as the fighting games'. They need either a type each
    or a way for one control to write several keys for one port only.
  - The analog joystick, twin sticks, analog guns, ski, fishing and Magical Truck controls.
  - A game's own section (`[ scud ]`): only `[ Global ]` holds input mappings, by Supermodel's README.
- Numbering: `JOY1` is the first controller in the order Supermodel's input system lists them
  (DirectInput by default; `-input-system=xinput`, `rawinput` or `sdl` change it), and PadAtlas
  writes its own number for the controller and the browser's number for a button. For an Xbox
  controller these differ, as they do for RetroArch.
- Checked against Supermodel 0.4-20261218-git-1e71a77 on Windows: PadAtlas reads every control of
  the three types from the file Supermodel wrote; a write of four controls changed those four
  lines only, comments kept; `supermodel -print-inputs` then showed the new values. That option
  prints a mapping as it is written whether or not Supermodel knows the names in it, so the key,
  mouse and controller names are confirmed from its source (`Src/Inputs/InputSystem.cpp`), not by
  that run. Not checked: a game played, and Supermodel on Linux (the folders in the config file
  are from `Src/OSD/Unix/FileSystemPath.cpp`).

### Phase 3: PCSX2 and DuckStation (G1, G2, G3) — done

- PCSX2: `PCSX2.ini` in `inis\`, sections `Pad1`…; portable marker `portable.ini` (confirm).
- DuckStation: `settings.ini` (confirm the name), sections `Pad1`…; portable marker `portable.txt`
  (its README says so); otherwise `AppData\Local\DuckStation`, or `Documents\DuckStation` for an
  old install.
- Both have a `Type` key per pad that says which controller is plugged in: the same idea as
  `plugged`. `None` means nothing is plugged in; `DualShock2` and `AnalogController` are the
  standard pads. PCSX2 treats a missing `Type` as a DualShock 2 on pad 1 and nothing on the others.
- One DualShock drawing serves both.

Done. What the real files and a run of each emulator settled:

- PCSX2 2.8.2: `inis\PCSX2.ini` beside the program with `portable.ini` there (confirmed). It writes
  `Type = DualShock2` for pad 1 and `Type = None` for pads 2 to 8, and blank lines between sections.
- DuckStation 0.1-13282: `settings.ini` beside the program with `portable.txt` there (confirmed).
  It writes no `Type` line for a default pad, and sorts a section's keys by name when it saves.
- Both loaded a file PadAtlas had written (two and three lines for one control, a control with no
  line, `SDL-0/…`, `Pointer-0/MiddleButton`, a new `[Pad2]` section) and saved it again with every
  line kept. Neither checks a binding's names when it loads, so the names are confirmed from
  source, not by that run.
- DuckStation reads `SDL-<number>` as well as its own longer identifier (`ParseKeyString` in
  `sdl_input_source.cpp`), so PadAtlas writes the number. A binding with the long identifier is
  shown as it is written; matching it to a controller needs the controller's SDL GUID.
- Key names: PCSX2's are Qt's (`Return`, `Apostrophe`, `QuoteLeft`, one `Control` for both sides);
  DuckStation's are close to a browser's (`Enter`, `Quote`, `Backquote`, `LeftControl`).
- Left out, and next here: the right stick and whole axes of the user's controller (the page only
  offers the first stick, as on or off); the multitap's ports; the other controller types; PCSX2's
  `Pressure` modifier and both emulators' macros; hotkeys.
- Not checked: a game played with a controller, the installed (not portable) folders, and Linux.

Read from each emulator's source on 18 December 2026:

- **Control keys**, the same in both apart from their order: `Up Right Down Left Triangle Circle
  Cross Square Select Start L1 L2 R1 R2 L3 R3`, the sticks as `LUp LRight LDown LLeft RUp RRight
  RDown RLeft`, and `Analog`. PCSX2 also has `Pressure`.
- **Button names (G1).** PCSX2: `FaceSouth FaceEast FaceWest FaceNorth Back Guide Start LeftStick
  RightStick LeftShoulder RightShoulder DPadUp DPadDown DPadLeft DPadRight`. DuckStation is the same
  except the face buttons, which are `A B X Y` by position. PCSX2 still reads `A B X Y` from older
  files and rewrites them.
- **Axes**, in both: `LeftX LeftY RightX RightY LeftTrigger RightTrigger`, with `+` or `-` in front
  for a direction (`-LeftY` is up, `+LeftTrigger` is the trigger pulled).
- **Devices.** The keyboard is `Keyboard/<key>`, the mouse `Pointer-0/LeftButton`, a controller
  `SDL-<n>/<input>` with `n` from 0. DuckStation by default writes a lasting identifier made from
  the controller's GUID in place of `n` (its `SDLUsePersistentDeviceIdentifiers` setting), which
  PadAtlas can't work out: read the device names already in the file, as is done for Dolphin, and
  look at a real file before deciding how to write a new one.
- **Key names differ.** PCSX2 has `Up`, `Return`; DuckStation `UpArrow`, `Enter`, and reads the
  older names. The full tables were not read: take them from a real file or from
  `usb_key_code_data.inl` (DuckStation) and PCSX2's key table.

### Phase 4: the rest of the plain ini files

| Emulator | Systems | File | Needs |
|---|---|---|---|
| mupen64plus, simple64, RMG | N64 | `mupen64plus.cfg`, `[Input-SDL-Control1]`… | G5; N64 pad drawing |
| PPSSPP (done) | PSP | `controls.ini`, `[ControlMapping]` | Value is `device-keycode` pairs joined by commas; one player; PSP drawing |
| mGBA | GBA, GB | `config.ini`, `[gba.input.*]` | Keyboard and pad in different sections (G8); one player; GBA drawing |
| Flycast | Dreamcast, Naomi, Atomiswave | files in `mappings\` | G7; Dreamcast pad drawing, arcade panel reused |

**PPSSPP: done.** What its real file and a run settled (PPSSPP 2.0.1, Windows):

- `controls.ini` is in `memstick\PSP\SYSTEM` beside the program unless an `installed.txt` is there,
  and starts with a byte-order mark, which PadAtlas now keeps.
- It needed adapter work after all. PPSSPP reads Xbox controllers through XInput (devices 20 to 23,
  buttons by what they are, triggers as axes, up on a stick the Y axis rising) and the rest through
  DirectInput (10 up, buttons 188 up in their own order, up on a stick the Y axis falling), and its
  DirectInput list leaves the Xbox ones out. So the syntax gained `standardPad`, `padButtons` and
  `{x0}`.
- PPSSPP loaded a file PadAtlas had written and saved it again with every input kept. It writes no
  line for a control with nothing; PadAtlas writes the key with nothing after it, which it accepts.
- Left out: PPSSPP's own controls, the right stick, whole axes, and Linux (SDL numbers all
  controllers from 10 there, with its own button codes).
- Not checked: a game played with a controller, and an installed copy.

Still to do in this phase: mupen64plus, mGBA and Flycast. A current Windows build of each is unpacked
beside the user's other emulators, not yet run.

### Phase 5: awkward ini files

| Emulator | Systems | File | Needs |
|---|---|---|---|
| Eden, Citron (Yuzu successors) | Switch | `qt-config.ini` | G1, G6 |
| Azahar (Citra successor) | 3DS | `qt-config.ini` | G1, G6 |
| Snes9x | SNES | `snes9x.conf` | Its own binding syntax: look before promising |
| Demul | Dreamcast, Naomi | `padDemul.ini` | Raw numeric codes; the project is no longer developed |

### Phase 6: new adapters, grouped by file format

A shared "structured file" adapter (a path to each control inside a parsed document) would cover
YAML, JSON and TOML together; XML could use the same idea. Decide that before writing the first one.

| Format | Emulator | Systems | Notes |
|---|---|---|---|
| YAML | RPCS3 | PS3 | Input profiles under `config\input_configs` |
| YAML | Vita3K | PS Vita | `config.yml` |
| XML | Cemu | Wii U | One profile per controller in `controllerProfiles` |
| XML | TeknoParrot | Modern arcade | One profile per game: needs a "One game…" list like MAME's |
| JSON | Ryujinx forks | Switch | `Config.json` |
| JSON | Mesen | NES, SNES, GB, PCE | `settings.json` |
| JSON | BizHawk | Many | `config.ini` is JSON despite its name |
| TOML | melonDS | DS | Recent versions; older ones used ini |
| TOML | xemu | Xbox | Mostly passes a standard controller through: little to map |
| TOML | Xenia | Xbox 360 | Same; low value |
| Own format | FinalBurn Neo | Arcade | One text file per game |

### Not planned

- **Sega Model 2 Emulator:** bindings are in binary files (confirm).
- **Project64:** bindings belong to whichever input plugin is in use, each with its own storage.
- **Emulators that only pass a standard controller through** (xemu, Xenia) unless someone asks.

## Done means, for each emulator

1. A real settings file from a current release is in hand, and the config file was written from it.
2. `dotnet run --project src\PadAtlas.Cli -- validate config` passes.
3. Read: every control shown in PadAtlas matches the emulator's own controller screen, for the
   keyboard and for a controller, on player 1 and player 2.
4. Write: a change made in PadAtlas shows in the emulator after it is restarted, and nothing else
   in the file changed (compare with the copy in `padatlas_backup`).
5. Portable and installed copies are both found.
6. README: the support line, the "How changes are made" table and "Limits" are updated.

## Drawings needed

N64 pad, GBA, Dreamcast pad, Switch Pro controller, 3DS, DS.
The arcade panel, driving cabinet, light gun, GameCube, Wii Remote + Nunchuk, RetroPad, PlayStation controller and PSP drawings exist.
