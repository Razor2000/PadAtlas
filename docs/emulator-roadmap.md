# Emulator roadmap

Which emulators PadAtlas could support, how much work each is, and the order to do them in.

Supported today: MAME (own adapter), Dolphin GameCube pads and RetroArch (both `"adapter": "ini"`).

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
| G1 | Named controller buttons | `padButton` is a number template today (`Button {n0}`). SDL-based emulators write names (`FaceSouth`, `DPadUp`, `+LeftX`). Needs a table from PadAtlas's button numbers to SDL game-controller names. PadAtlas reads raw joystick numbers (winmm on Windows, `/dev/input/js*` on Linux; the browser's Gamepad API in the page), so the table is only right for controllers SDL recognises: use the browser's "standard" mapping where it reports one, and say so in the type's `note` otherwise. | PCSX2, DuckStation, Switch and 3DS emulators; also fixes the RetroArch numbering caveat |
| G2 | Device always written in the value | Dolphin names the port's device once (`deviceKey`) and prefixes only other devices. PCSX2 and DuckStation prefix every input (`SDL-0/…`, `Keyboard/…`). Confirm whether leaving out `deviceKey` already does this. | PCSX2, DuckStation |
| G3 | Several bindings as repeated lines | Some emulators repeat the key, one line per binding, instead of joining with `or`. Confirm for PCSX2 and DuckStation. | PCSX2, DuckStation |
| G4 | List in one quoted value | `"KEY_1,JOY1_BUTTON9"`: the quote goes round the whole value, not each input, and the device is part of the input's name (`JOY{index1}_BUTTON{n1}`). | Supermodel |
| G5 | Several kinds in one value | `key(120) button(0) axis(1+)`: one value holds a slot per kind of device, each with its own template. | mupen64plus family |
| G6 | Parameter-string values | `engine:sdl,guid:…,port:0,button:1`, with a second `…\default=false` line per control. Needs the controller's SDL GUID. | Switch and 3DS emulators |
| G7 | One file per device | The mapping file is named after the controller, not the player. | Flycast |
| G8 | Irregular player keys | Player 1's key has no number, or players use different key names, so `{port}` in a key isn't enough: allow a control's `key` to be a list, one per port. Confirm. | Supermodel, mGBA |

Numeric key codes (PPSSPP, mGBA, mupen64plus) need no adapter work: an emulator's `keys` table can
hold numbers as easily as names.

## Order of work

### Phase 0: groundwork

- Check RetroArch against a running copy (the README says it has only been checked against source).
- Build the SDL name table (G1) and the check for G2 and G3, since phase 3 depends on them.

### Phase 1: Dolphin Wii Remotes (config only)

- `WiimoteNew.ini`, sections `Wiimote1` to `Wiimote4`, same value syntax as `GCPadNew.ini`.
- A second entry in `types` of `config/emulators/dolphin.json`, and a Wii Remote + Nunchuk drawing.
- `plugged` equivalent: the `Source` key in each section (confirm). Extensions (Nunchuk, Classic
  Controller) are extra key groups in the same section: start with Remote + Nunchuk.
- Motion (shake, tilt, pointer) is left out at first.

### Phase 2: Supermodel (G4, G8)

- Sega Model 3. `Supermodel.ini` in `Config\` beside the exe, `[Global]` section.
- Reuses the arcade panel, driving cabinet and light gun drawings, so it is the closest match to
  what the app already does well.

### Phase 3: PCSX2 and DuckStation (G1, G2, G3)

- PCSX2: `PCSX2.ini` in `inis\`, sections `Pad1`…; portable marker `portable.ini` (confirm).
- DuckStation: `settings.ini`, sections `Pad1`…; portable marker `portable.txt` (confirm).
- Both have a `Type` key per pad that says which controller is plugged in: the same idea as `plugged`.
- One DualShock drawing serves both.

### Phase 4: the rest of the plain ini files

| Emulator | Systems | File | Needs |
|---|---|---|---|
| mupen64plus, simple64, RMG | N64 | `mupen64plus.cfg`, `[Input-SDL-Control1]`… | G5; N64 pad drawing |
| PPSSPP | PSP | `controls.ini`, `[ControlMapping]` | Value is `device-keycode` pairs joined by commas; one player; PSP drawing |
| mGBA | GBA, GB | `config.ini`, `[gba.input.*]` | Keyboard and pad in different sections (G8); one player; GBA drawing |
| Flycast | Dreamcast, Naomi, Atomiswave | files in `mappings\` | G7; Dreamcast pad drawing, arcade panel reused |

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

Wii Remote + Nunchuk, DualShock, N64 pad, PSP, GBA, Dreamcast pad, Switch Pro controller, 3DS, DS.
The arcade panel, driving cabinet, light gun, GameCube and RetroPad drawings exist.
