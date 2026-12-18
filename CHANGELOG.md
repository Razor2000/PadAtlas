# Changelog

What changed in each version, for people who use PadAtlas. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[semantic versioning](https://semver.org/).

## Unreleased

### Added

- PPSSPP (PSP): the PSP's buttons and stick, with a new drawing of it.

- An emulator's config file can say what differs for a controller numbered the standard way, such as
  an Xbox controller (`standardPad`), can name a controller's buttons by their place (`padButtons`),
  and can use a controller's number among its own sort in its device name (`{x0}`).

- PCSX2 (PlayStation 2) and DuckStation (PlayStation): the standard two-stick controller on ports 1
  and 2, with a new drawing of it. A controller's buttons are written by the part they play, as
  both emulators name them. The other controller types and the multitap are still set in the
  emulator.

- An emulator's config file can say that a control has a line for each of its inputs, the same key
  repeated (`repeat`), and can use a controller's number counted from 0 in its device name (`{n0}`).

- Supermodel (Sega Model 3): the fighting games' stick and buttons for players 1 and 2, the driving
  games' wheel, pedals, gears and view buttons, and The Lost World's light guns. Its settings are
  read from and written to `Config\Supermodel.ini` beside the program. Steering, pedals and gun
  aiming on an axis, and the controls of its other cabinets, are still set in Supermodel's own file.

- An emulator's config file can now describe a settings file like Supermodel's: one pair of quotes
  round all a control's inputs (`wrap`), the device named in every input (`deviceAlways`, with
  `{n}` in `padDevice` for the controller's number), mouse buttons by name (`mouseButtons`), a
  comment after a value that is kept when the value changes (`comment`), and a key that has no
  number for player 1 (`{portAfter1}`). A section written with spaces inside its brackets,
  `[ Global ]`, is found too.

- Dolphin's Wii Remote with a Nunchuk: its buttons and d-pad, and the Nunchuk's stick and buttons,
  for Wii Remotes 1 to 4. Choose "Wii Remote + Nunchuk" as the controller type. Pointing, shaking
  and tilting are still set in Dolphin itself, and the Nunchuk has to be chosen as the Wii Remote's
  extension there.

- An emulator's config file can name a controller's buttons by what they are (`padNames`:
  `"south": "FaceSouth"`), for emulators that write names where others write numbers. No emulator
  that ships with PadAtlas uses it yet; it is groundwork for PCSX2 and DuckStation.

### Fixed

- Changing a control no longer changes the line endings of the emulator's settings file. RetroArch
  ends its lines the Unix way on Windows too, and PadAtlas was writing the whole file back with
  Windows endings, so every line of it counted as changed.

### Changed

- RetroArch support has been checked against a running RetroArch (1.22.2 on Windows), not only its
  source: it reads and keeps every key name and controller value PadAtlas writes.

## [0.2.1] - 2026-12-18

### Added

- A Steam Controller can be taken over and shown to Windows as an
  Xbox 360 controller while PadAtlas is open, so emulators get it as a controller with an analog
  stick and triggers, and there are no keys to learn. PadAtlas tells the controller to stop typing
  and moving the mouse meanwhile, and lets it again when it closes or Steam starts. It is a choice,
  offered in a bar on the players screen when a Steam Controller is found and kept in the settings:
  with Steam running the bar asks for Steam to be closed and it switches once Steam has gone, and
  the same bar gives the controller back. It needs the ViGEmBus driver; without it the bar says so,
  and its button opens the driver's download page in your browser.
- An Xbox controller's buttons are written to MAME under MAME's own names for them (Start and Back
  are START and SELECT, the stick clicks buttons 7 and 8, the triggers sliders 1 and 2), so Update
  no longer fails on them. A button MAME doesn't list for a controller is left alone and named in
  the message. MAME is read again when a Steam Controller becomes an Xbox controller or is given
  back, as it numbers and names the controllers.
- Changes left waiting for Update are made again when a fresh read of MAME shows they name inputs it
  doesn't list for that controller, so an update MAME refused isn't sent again unchanged. An input
  of a device that isn't connected, which MAME drops when it is written back, no longer makes
  Update fail.
- The in-game overlay, shown when a game starts, now stays until Left and Button 1, or Buttons 1
  and 2, are held for two seconds, where it used to go after ten. A game with neither still goes
  by the clock. It also draws the controller that drives the game, where it always drew the first
  one MAME lists, and knows an Xbox controller's buttons, so they light up when pressed. Where a
  game takes the stick itself (a wheel or a paddle on it), the stick's box shows how far it is
  pushed: one, two or three bars. Add the
  overlay again from the Emulators page to get this.
- An Xbox controller has a layout of its own (`config/controllers/xbox-controller.json`), used on
  its page and by the in-game overlay; a Steam Controller taken over as one gets it too.
- On MAME's arcade type a game controller is filled in its own order (Button 1 is A, then B, X, Y,
  the shoulders and the triggers), as MAME itself has them. An arcade stick, a controller whose
  file says `"form": "stick"`, keeps the fight-stick rows (the type's `stickDefaults`).
- Linking a controller to a player on MAME's steering wheel type fills the steering and the pedals
  too: the stick's left and right steer, the right trigger is the accelerator and the left the
  brake, with the four face buttons, Start and Coin. A type's "defaults" can now give an analog
  control the stick or a trigger ("axis:x", "axis:y", "axis:rt", "axis:lt"). The axis is written under
  the name MAME already uses for that control, with the controller's number.
- The MAME overlay lights up each button while it is held and shows which way the stick is pushed.
  A button also lights up when the mouse or a key mapped to the same game input is pressed, and the
  top line names that input and everything mapped to it.
- The MAME overlay lists, under each button's name, what each player presses for it, and lights a
  player's line in their own colour while they press.
- Valve's Steam Controller is found on Windows even when Steam isn't running, with its own layout
  and button names. PadAtlas reads it itself. Emulators see it as a controller only when Steam
  starts them; otherwise, while Steam runs, they get the keys its desktop layout sends.
- A controller can be given a name of your own: the ✎ beside its name on its own page. The name it
  reports is shown beside yours on the players screen.
- A controller's row on the players screen lights up while anything on it is pressed, so you can tell
  which row is which controller.
- PadAtlas opens on a players screen: every controller on the left, one column of players on the
  right (one for each player the chosen emulator has: the players MAME lists controls for, or the
  controller type's ports), and a line from each controller to the player it drives. The links are
  read from the emulator's own settings, with the changes waiting for Update: a solid line when the
  controller drives every control it has a button for, a dashed one (and "7 of 11 controls") when
  only some. Drag a controller onto a player to link it, from one player to another to move it, or
  back onto the list to take it off; its list on the left does the same from the keyboard. One
  controller for each player: linking one takes any other controller off that player. The
  keyboard and the mouse are listed apart, as they often drive several players; their lines are
  thinner and grey.
  "Swap players 1 and 2" swaps their controllers. Linking a controller also takes its buttons off
  every other player's controls, so pressing it drives its own player alone. Clicking a controller
  opens its own page: that one device, and what it drives for the player it is linked to, with
  "← Players" to go back. The player isn't changed there, and a device with no player has no page
  yet. The emulator and controller type are chosen beside the name at the top of both screens:
  linking fills that emulator's controls and Update writes them. Switching to another emulator while
  changes wait asks first, since they would be lost. A controller moved back to a player it left, or players
  swapped twice, puts back exactly what was there, so nothing is left waiting.
- Changes to MAME's general controls wait for you to click **Update MAME**, in a bar under the
  header, instead of each starting MAME as it is made. The bar says what is waiting, by player;
  Review lists each control with what it was and what it will be, and Discard puts them back.
  Update writes them all in one MAME run, after which the bar says MAME is up to date. If MAME's
  own settings later differ from what PadAtlas wrote (changed in MAME's menu, say), the bar says
  so and offers to put your setup back. A change for one game is still saved at once.
- Dolphin and RetroArch changes wait for Update too, with the same bar, and are written in one go
  with one backup. Linking a controller to a player fills that player's port in Dolphin from its
  buttons, by the GameCube controller's `defaults` (A is the bottom button). In RetroArch, which
  has a profile of its own for each controller, linking makes it the port's controller
  (`input_player1_joypad_index`, set by a type's new `padIndex`); a controller that sends keys,
  such as the Steam Controller, fills the RetroPad's keys in both.
- "Looks like" over a controller's picture chooses which controller file draws it, for one that
  isn't recognised by its name or is recognised wrongly.
- A Steam Controller can be mapped through the keys Steam sends for it. With PadAtlas in front,
  pressing a button teaches PadAtlas which key it sends, and the key shows on the button. Lines run
  from the button to the controls its key drives, and pressing it while choosing picks its key.
- Linking a controller to a player fills that player's MAME controls from its buttons, as changes
  waiting for Update, and moving it to another player takes them off the old one. Each controller
  file says what its buttons are for (`roles`: the face buttons by where they sit, the shoulders,
  start and back) and MAME's arcade type which of those drives each control (`defaults`: the
  fight-stick layout, punches on the top row and kicks on the bottom). A button you change by hand
  is kept with the controller and used the next time it fills a player. A Steam Controller fills
  them with the keys its buttons send, leaving out a button whose key isn't learnt yet or that sends
  a key MAME keeps for itself, such as Esc.
- Linking a controller that sends keys, with buttons whose keys aren't known yet, first opens a box
  that asks for them: it lists the buttons the emulator's controls use and shows the key each sends
  as you press it. "Learn its keys…" under the controller's picture opens it again.

### Changed

- About and "Copy diagnostics" give the version alone (`0.2.1`), without the commit it was built
  from after it. Every file of a release now says the same version and that it is part of PadAtlas.
- Each download holds `THIRD-PARTY-NOTICES.md`: the licences of the two libraries PadAtlas is
  released with (Microsoft's WebView2 SDK and the ViGEm client).
- The players screen is quieter. The keyboard is no longer a device shared between players: each
  player's card has a **Keys** entry that opens that player's own keys. The mouse is listed only
  where it is used (the light gun type, or a game that has it with MAME's mouse switched on), as
  MAME puts its buttons on player 1 for every game. A Steam Controller and the Xbox controller it
  is shown as appear once, and inputs of a controller that isn't connected no longer count as
  settings changed outside PadAtlas.
- The top of the window is the name, the emulator and a **Menu**. The theme, the Emulators page and
  About are in the menu. "Press any button to connect", "Hide buttons not pressed yet" and "Show
  lines" are gone: every button a controller has is drawn and can be mapped, and the lines are
  always drawn. "Reset layout" and "Start detection again" are under a controller's picture on its
  own page, and act on that controller alone.
- The list of ticked devices and the player buttons are gone from the mapping page. It is one
  device's page for one player, opened from the players screen; what other devices drive the same
  control is listed under "Other inputs".
- While an emulator's controls are being read (at the start, or after choosing another emulator or
  controller type), what is on show is greyed and can't be clicked, as it is about to be replaced.
- Who plays with what is kept for each emulator and controller type (and each MAME game), instead
  of as one list for all of them. A mouse that aims the light gun is no longer shown under that
  player on the arcade stick, where it drives nothing. What was linked before stays with the
  emulator and type that were on show; the others are read from their own controls.
- A controller is known by its USB vendor and product IDs, not by its place in Windows' list, so
  where you put its buttons, the buttons found by pressing and whether it is picked stay with it
  when controllers are plugged in in a different order. What was saved before is moved across
  the first time the controller is seen. `settings.json` is now version 2.

### Fixed

- Taking a controller that sends keys off a player no longer takes that player's own keys with it
  (a Steam Controller sends the arrow keys, which are also player 1's keys).
- An arcade stick linked on the wheel type gets two buttons that press the pedals, as it has no
  triggers; a controller linked on the light gun type gets Start and Coin.
- A controller whose layout was moved by hand is filled when it is linked. The file PadAtlas saves
  for the moved layout doesn't say what the buttons are for, and linking then filled nothing.
- A Steam Controller with nothing pressed no longer drops out of "My devices" after a few seconds
  while Steam is running.
- A Steam Controller no longer takes the place of another controller that MAME lists but that
  hasn't been pressed yet.

## [0.2.0] - 2026-12-14

### Added

- An installer, `PadAtlas-setup.exe`, beside the zip in each release. It installs for the current
  user without asking for administrator rights, adds PadAtlas to the Start menu and can be removed
  from Windows' list of installed apps. Settings and logs are kept when it is removed.

## [0.1.0] - 2026-12-14

First version.

- Shows how your controllers, keyboard and mouse are mapped in MAME, Dolphin and RetroArch, and
  changes one mapping or a whole player's.
- Windows app, and a web host for systems without it.
- An in-game controls overlay for MAME.
- Controllers, emulators and drawings are files in the `config` folder.

### Added

- Releases come with `SHA256SUMS.txt` and a build provenance attestation, so a download can be
  checked. [docs/releasing.md](docs/releasing.md) says how.
- A light theme. The page follows the system's light or dark setting, and a Theme list in the header
  chooses one or the other; in the Windows app the title bar matches.
- Every control has a name for screen readers, what is being asked for and saved is announced,
  the keyboard's focus is always visible, and Windows' high-contrast and reduced-motion settings
  are respected.
- Restore from backup. The Emulators page lists the copies kept of each emulator's settings files,
  with a Restore button. A restore copies the file as it is first, so it can be undone.
- A log, one file a day in the `logs` folder beside the settings (`%AppData%\PadAtlas\logs`), kept
  for two weeks. It records what was changed and what went wrong, and stays on this computer.
- An About card on the Emulators page with the version and a "Copy diagnostics" button, which
  gathers what a bug report needs. Your own folder's name is left out of it.
- A JSON Schema for each kind of config file, in `config/schema`, so an editor can check a
  controller or emulator file as it is written. A file may also say which `formatVersion` it is.

### Changed

- The newest 50 backups of each file are kept; older ones are now deleted when a new one is
  taken. `BackupsKept` in `settings.json` changes the number.
- `settings.json` has a version and is saved in one step, so a crash while saving can't lose it. A
  file that can't be read, or that a newer PadAtlas wrote, is kept under another name and the app
  says so, where before it was silently replaced.
- An unexpected error now closes the Windows app with a message saying where the log is.
- Numbers and dates written to emulator settings and backup names no longer depend on the
