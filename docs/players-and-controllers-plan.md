# Plan: players, device names, auto-map, then more controllers

What to build, in order, and how far it has got. Sections 1 to 5 are about setting up more than one
player: a Picade Player X on player 1 and a Steam Controller on player 2, say. It should take a
couple of clicks, with a hand change afterwards only where you want one. Section 6 is the backlog
that was already known. Sections 1 to 4 are built; each keeps its plan as written, followed by
dated progress notes saying where the code differs.

## Where things stand

- **Controllers are known by their USB IDs** (section 1, done): each has a key such as `16d0:0ec4`,
  a name of your own and a "Looks like" choice. Before this they were numbered `joy1`, `joy2`… in
  the order MAME lists them, which changes when Windows lists them in a different order.
- **The page opens on who plays with what** (section 3, done): controllers on the left, a card for
  each player on the right, and a line between them. Clicking a controller opens its own page: that
  one device, for the player it is linked to.
- **Linking a controller fills that player's controls** (section 4, done for MAME's arcade, wheel
  and light gun types, Dolphin's GameCube pad and RetroArch). A button changed by hand is kept with
  the controller.
- **Changes wait for Update** (section 3, done): MAME's general controls go in one MAME run, an ini
  emulator in one write with one backup. One MAME game's controls are still written at once.
- **A Steam Controller reaches emulators two ways** (section 2): as the keys Steam's desktop layout
  sends, which PadAtlas learns, or taken over by PadAtlas and shown to Windows as an Xbox
  controller, which needs the ViGEmBus driver and Steam closed.
- **Left to do:** the I-PAC's fixed keys (section 2, item 5), the other controller files
  (section 5), and the backlog (section 6).
- **Emulators don't see the Steam Controller itself as a controller.** What was found on real hardware
  (15 December 2026, wireless receiver `28de:1142`, Steam running, Windows 10):
  - Windows' joystick API lists no controller for it, with or without Steam. Steam only makes a
    virtual Xbox pad for a program Steam itself starts, and only inside that program. MAME started
    any other way, including by PadAtlas to read and write its settings, sees no Steam Controller.
  - While Steam runs, its **Desktop Configuration** turns the controller's buttons into key presses
    (and the right pad into the mouse) in every other program. MAME takes keys for every player, so
    this is the way in: no launching from Steam, no virtual pad.
  - PadAtlas still reads the controller itself, from its own USB interface, with Steam running. So
    PadAtlas knows which button was pressed, and the keyboard tells it which key that sent.
  - No tool that is still kept up gives the 2015 Steam Controller a gamepad mode on Windows
    without Steam. ViGEmBus, which the others built on, was archived in 2023. Its driver still
    installs and works, so PadAtlas now does the job itself (section 2, 18 December 2026): it
    reads the controller's own reports and feeds a virtual Xbox 360 controller through ViGEmBus.

## 1. Devices you can tell apart (done)

The list shows "Picade" and "Steam Controller", and pressing a button lights the right row.

1. **A stable key for each controller,** from the USB vendor and product IDs: winmm's
   `JoyCaps.Mid`/`Pid`, the Linux kernel's `id/vendor` and `id/product`, the path of the Steam
   Controller's interface, or the browser's `Gamepad.id`. A second of the same model gets `#2`.
   `joyN` stays as the session's working id, because MAME's codes need the number. Positions,
   found buttons and picked devices are saved under the key; what was saved under `joyN` moved
   across once, and what was saved under a name moves to the IDs once they are seen.
2. **Your own name for a device:** the ✎ on its row. Kept in `settings.json` under `Devices`
   (version 2 of the file), so the web host sees it too and the MAME overlay can later.
3. **Press to find:** a light on the row while anything on the controller is held.
4. **Choose the controller file by hand:** "Looks like" over the controller's picture.

Fixed on the way, both found with the real Steam Controller:

- With Steam running and nothing pressed, the controller sends only a status report about once a
  second. Those now count as "still there", so it no longer drops out of the list after 3 seconds.
- A controller only the browser could see used to be matched to MAME's list in order. That gave the
  Steam Controller, which MAME never lists, the Picade's row until the Picade was pressed. A
  controller PadAtlas reads itself is now never matched to MAME's list.

Still to try: both controllers unplugged and plugged back in the other order, in the app.

The "Steam Controller listed once" item is dropped. Steam's virtual pad only exists inside programs
Steam starts, so PadAtlas never sees both.

## 2. Controllers that send keys

A controller can reach an emulator as key presses instead of as a controller. The Steam Controller
does through Steam's Desktop Configuration, and arcade keyboard encoders such as the Ultimarc
I-PAC always do. Every emulator PadAtlas supports takes keys, and a keyboard is always connected,
so PadAtlas's brief MAME runs can map them like any key.

PadAtlas needs to know which key each button sends. Then the lines run from the controller's button
to the control, and choosing "Steam Controller button A" for a control writes the key it sends.

**Progress (15 December 2026):** items 1 to 4 are built ([sends.js](../src/PadAtlas.App/wwwroot/js/sends.js)),
with a page test using a pretend Steam Controller. Differences from the list below:
- A button counts as the sender when exactly one press and one key happen within 200 ms of each other.
  The pairing is decided 300 ms after the press, because the key can arrive after it.
- A press that sends no key forgets nothing. The press may only have moved the mouse, or PadAtlas
  may not have been in front.
- When a key arrives from a different button, that key moves to the new button.
- Item 4 turned the other way round. The user sets Steam's layout themself, so the card makes the
  emulator follow Steam rather than Steam follow the emulator. "Use this controller as Player N"
  sits above the picture, with its own Player 1 to 4 buttons (they switch the right-hand side too).
  For each control it shows the controller's button that drives it (the same table section 4's
  roles would give: stick on the stick, buttons 1 to 4 on A B X Y, Start and Coin on Start and
  Back), the key that button sends, and whether the control already uses it. One click sets every
  control that doesn't. MAME's general controls go in one MAME run (`mame/writegeneral`, the
  first of section 4's batch writes); anything else is one change at a time. It points out a
  button that sends a key MAME keeps for itself (Esc, Tab, P, F keys) and a key another player uses.
- Any key is learnt, not only those PadAtlas can map, so a button that sends Esc can be pointed out.
- A button pressed for the first time while choosing waits 400 ms for its key before saying it has none.
Item 5 (I-PAC) is not started. Learning keys works on the real controller with Steam (15 December 2026).

**Progress (18 December 2026):**
- The "Use this controller as Player N" card is gone: linking on the players screen does what it
  did (section 3).
- Linking a controller that sends keys, with buttons whose keys aren't known yet, opens a box first
  ([learn.js](../src/PadAtlas.App/wwwroot/js/learn.js)). It lists the buttons the controller type on
  show fills and shows the key each sends as it is pressed, or that the emulator keeps that key for
  itself. Done fills the player with what was learnt. "Learn its keys…" under the controller's
  picture opens it again. Esc doesn't close it, and Enter or Space arriving with a press are
  ignored, as a button can send any of them.
- Taking such a controller off a player leaves that player's keys: they are the keyboard's too. So
  its links are the user's, kept by PadAtlas, not read from the keys.
- **A second way in: the Steam Controller as an Xbox controller**
  ([VirtualPad.cs](../src/PadAtlas.Core/VirtualPad.cs), [xbox.js](../src/PadAtlas.App/wwwroot/js/xbox.js)).
  With the ViGEmBus driver installed, PadAtlas feeds a virtual Xbox 360 controller from the
  controller's own reports, so every emulator gets a controller with an analog stick and triggers
  and there are no keys to learn. It is a choice (`SteamAsXbox` in settings), offered in a bar on
  the players screen when a Steam Controller is found. Steam holds the controller while it runs,
  so the bar asks for Steam to be closed and switches once it has gone; PadAtlas lets go if Steam
  starts later, and when it closes. While it has the controller it tells it to stop typing and
  moving the mouse. Without the driver the bar says so and its button opens the driver's download
  page. The Steam Controller and the Xbox controller it is shown as are one row.
  This adds the core's first dependency, `Nefarius.ViGEm.Client`.
- It only works while PadAtlas is open, so the keys route stays for playing with PadAtlas closed.

Tried and dropped: writing a Steam template (a layout file in Steam's `controller_base\templates`)
so Steam would send the emulator's keys. Not needed once the emulator follows Steam, and that
folder is under Program Files and not documented by Valve.

1. **Learn the keys by pressing.** While PadAtlas is in front, a button on a controller PadAtlas
   reads itself that goes down at the same moment as a key (within about 100 ms, and only one of
   each) is taken to send that key. The stick's four directions the same way. Kept in
   `Devices[key].keys` in settings: `{ "b0": "KeyA", "up": "KeyR", … }`. A press that sends a
   different key from the one kept replaces it, so changing the layout in Steam needs no reset.
   A button that sends nothing, or the mouse, is left out.
2. **Show it.** On the controller's picture each button's tag gives its key ("A · key A"), and the
   row says "sends keys through Steam". The keyboard's own panel shows those keys as usual.
3. **Map with it.** Choosing a button of such a controller for a control (pressing it or clicking it
   in its picture) is the same as pressing its key: what is written is the key, with the warnings
   that already exist when a key drives another control, such as player 1's.
4. **A suggested layout.** For the player and emulator on show, a "Set up Steam for player 2" card
   lists what each button should send so it needs no change in the emulator: MAME's own player 2
   keys for the general controls (stick R F D G, buttons A S Q W E, Start 2, Coin 6), or the keys
   that player already has. Pressing each button ticks it off, or says what it sends instead.
   Steps for Steam: Settings → Controller → Desktop Configuration. And: no key player 1 uses, and
   never Esc (it quits MAME).
5. **Fixed tables in a file.** A keyboard encoder's keys don't change, so its controller file can
   give them (`"keys": { "1": "ControlLeft", … }`) and nothing is learnt. That is the I-PAC.

Limits, said in the app where they matter:

- Keys are on or off: the stick becomes an 8-way switch. Fine for arcade games, not for analog ones.
- Steam's layout works in every window while Steam runs, so the controller types into other
  programs too. Without Steam the controller goes back to its own mouse and keyboard mode.
- To MAME, every key is the one keyboard: a key the Steam Controller sends must not be one
  another player uses.

Later, if wanted: read Steam's desktop layout file to show its keys without pressing. Where Steam
keeps it and its format are not checked yet, and PadAtlas would never write it.

Done when: with Steam sending MAME's player 2 keys, MAME's general controls for player 2 show
"Steam Controller A (key A)" and so on, and Street Fighter II plays with the Picade as player 1 and
the Steam Controller as player 2, with no change made in MAME.

## 3. Players first: a players screen, and changes written on Update

Agreed 16 December 2026. The page opens on who plays with what, and the button-by-button view is a
step in from there. Nothing reaches an emulator's files until the user clicks Update.

**The players screen** (the page's first view).
- **Controllers on the left.** One row each: its name (section 1), the press light, and a
  `Player 1 ▾` chooser (1 to 4, or "—"). A controller belongs to one player. The keyboard and the
  mouse can belong to several and say "shared", because each player uses different keys.
  A controller that sends keys (section 2) is a row like any other.
- **Players on the right.** Player 1 to 4 (Port 1 to 4 for Dolphin and RetroArch), each listing its
  controllers. A controller can be dragged onto a player as well as chosen on its row (the chooser
  is the keyboard way). A "Swap players 1 and 2" button.
- **Click a controller or a player** to open the detailed view: today's page, with the picture,
  the emulator's drawing and the lines, narrowed to that player and its controllers. Single buttons
  are changed there as now. A "← Players" link goes back.
- Kept in settings, not per emulator: `Players: { "1": ["16d0:0ec4", "kb"], "2": ["28de:1142"] }`,
  by the device keys of section 1. This replaces the ticked set of devices.

**Changes wait for Update.**
- Linking, moving or swapping a controller, and a button changed in the detailed view, are kept
  as changes waiting for each emulator. The lights and lines show them as if made.
- A bar per emulator says what is waiting, in a line a person reads: "MAME: 3 changes waiting.
  Player 1: Steam Controller in place of the keyboard (stick, buttons 1–4). Player 2: Picade in
  place of joystick 2." With **Update MAME** and **Review** (every control that will change).
- Update writes them in one go: MAME's general controls through the batch write
  (`mame/writegeneral`), an ini emulator with one backup and one write. Backups as now.
- Afterwards the bar says "Up to date". When the emulator's own files no longer match (changed in
  MAME's menu, say), it says so and offers to put the setup back.
- A change for one MAME game only still saves at once, in the detailed view. It is rare, and the
  players screen is about all games.

**What linking does.** Linking a controller to a player fills that player's controls from it, by
the roles of section 4 (stick to joystick, A B X Y to buttons 1 to 4, Start and Back to Start and
Coin). A controller that sends keys fills them with its keys, which is what section 2's "Use its
keys" card does now; the card goes. Moving a controller moves its controls with it. A button
changed by hand is kept with the controller, so it survives moves and swaps.

**Each emulator says "this controller is player 2" its own way:**
- *A controller that sends keys:* its keys are written into that player's controls.
- *RetroArch:* `input_player2_joypad_index`, plus the buttons if they aren't RetroArch's defaults.
- *Dolphin:* the port's `Device` line, then the buttons by their plain names.
- *MAME:* no setting. Player 2's controls are by default `JOYCODE_2_…`, so a different controller
  means rewriting player 2's controls. MAME numbers controllers in the order Windows lists them,
  which can change after a restart. MAME's `<mapdevice>` pins a device to a number, but only from a
  controller file loaded with `-ctrlr`, not from the `cfg` files MAME saves. Pinning would mean
  PadAtlas writing a small `ctrlr` file of its own, which bends rule 4 in
  [architecture.md](architecture.md), so agree it first. A Picade and a Steam Controller sending
  keys don't need it: there is only one controller to number.

**Order of work.**
1. The players screen and linking, kept in settings. The detailed view opens from a controller or
   a player. Nothing about writing changes yet.
2. Waiting changes and Update, MAME first: the summary line, Review, "Up to date", and noticing a
   change made elsewhere.
3. Filling a player from its controller (section 4's roles): the Picade, the Steam Controller's
   keys and a plain game controller. Hand changes kept with the controller.
4. RetroArch and Dolphin, where the controller-to-port line makes it simpler than MAME.

The page tests that expect a change to be written at once are rewritten as each step lands.

**Progress (16 December 2026):** step 1 is built ([players.js](../src/PadAtlas.App/wwwroot/js/players.js)),
with a page test. Differences from the above:
- The links are read from the emulator's controls (with what waits for Update), not kept by
  PadAtlas: a controller is on a player when it drives any of that player's controls, solid when it
  drives every control its roles fill, dashed when only some. RetroArch: the controller the port
  names. One controller for each player: linking one takes any other off. The keyboard and the
  mouse are listed apart and their lines are thinner and grey; × on one takes its inputs off
  that player's controls. Players are one column, with the lines drawn between.
- Linking is by dragging: a row onto a player, a device from one player to another, or back onto
  the list to take it off. Each row also has a small list ("Not linked", "Player 1" …; "Add to
  Player 2" for the keyboard and mouse) so it can be done without a mouse. A player's card has a ×
  to take a device off. There is a card for each player the emulator has: the players MAME lists
  controls for, or the type's `ports`.
- Who plays with what is kept with the page's other choices (where the buttons are put, the buttons
  found), as `players` in place of the ticked set, not in `settings.json`. It is the same whatever
  the emulator either way. Nothing is linked until the user links it: links kept before linking was
  by dragging came from devices ticked only to see them, so they were cleared once.
- In the detailed view the device list is the player on show's: ticking adds to that player.
  Switching player there switches the devices too. The "Use its keys" card's player buttons also
  put the controller on that player.
- The page opens on the players screen, and remembers which screen was on show. A game named on
  the command line (`#game=`) opens the detailed view.

**Progress (16 December 2026):** step 2 is built for MAME ([pending.js](../src/PadAtlas.App/wwwroot/js/pending.js)),
with page tests. Differences from the above:
- What waits, and what PadAtlas last wrote, are kept with the page's other choices, by MAME folder,
  so they survive closing PadAtlas. Each time MAME's general controls are read, what waits is put
  on top.
- Changes made elsewhere are noticed only for the controls PadAtlas has written with Update: those
  are the ones it has a setup for. "Put my setup back" turns them into waiting changes, and "Keep
  MAME's" takes MAME's as the setup.
- A waiting change whose control MAME changed meanwhile is marked in Review.
- One game's controls, "all MAME games" chosen from a game, and the mouse switch are still written
  at once. "Use its keys" now waits for Update like any other change.
- Dolphin and RetroArch: see step 4's progress below.

**Progress (16 December 2026):** step 3 is built for MAME's general controls
([automap.js](../src/PadAtlas.App/wwwroot/js/automap.js)), with page tests and a core test for the
config checks. Differences from the above and from section 4:
- `roles` are in the Picade, Steam Controller and generic files, and `defaults` in MAME's arcade
  type only. The Picade's 11 and 12 are Start and Coin, as the config README's example labels them.
- A hand change is kept with the controller as soon as it is made (no "use it everywhere" offer),
  with the page's other choices rather than in `settings.json`: `roles` by device key and role,
  a stick direction as `dpad:up`.
- Filling replaces only that controller's inputs. Its inputs also come off the player's other
  controls, or pressing that button would drive both. For a controller that sends keys, its inputs
  are the keys it sends, so a key the keyboard had on another control (MAME's player 2 Button 1 is
  A) comes off when the Steam Controller sends A for Button 4.
- Linking with another emulator, or one game, on show links without filling, and says so.
- The "Use its keys" card is gone: linking does what it did.

**Progress (16 December 2026):** step 4 is built. Dolphin and RetroArch changes wait in the same bar
(by emulator, type and folder) and Update writes them with one request and one backup
(`/api/ini/writemany`). Linking fills the player's port, read first when it isn't the one on show.
Differences from the above:
- RetroArch keeps a profile of its own for each controller (its autoconfig), so linking a
  controller of its own only names it as the port's controller (a type's `padIndex`:
  `input_player{port}_joypad_index`), and the buttons are left to that profile. Moving it off a port
  leaves the old port's number as it was, since there is no "none" to set. A controller that sends
  keys fills the RetroPad's keys, by the type's `defaults`.
- Dolphin is filled from the controller's buttons by the GameCube controller's `defaults` (A is the
  bottom button, B left, X right, Y top; the main stick from the stick). Inputs on a device other
  than the port's own are written in full (`DInput/0/Name:Button 0`), so the port's keyboard
  mappings keep working.
- The D-pad, C-stick and analog sticks have no defaults yet, so linking leaves them alone.
- The emulator, version and type lists are on the players screen too ("Playing in"): one set,
  moved to whichever screen shows. Switching emulator, or another emulator's version or type,
  with changes waiting asks first: they are lost, and the other is read as it is.
- A controller that comes back to a player it left while changes wait (moved away and back, or
  swapped twice) gets back what it had there, not its defaults, and the same inputs in another
  order count as no change, so nothing is left waiting.

**Progress (18 December 2026):** the screen was simplified after use. Differences from the above:
- The header is the name, the emulator choice and a Menu (theme, Emulators page, About). "Press any
  button to connect", "Hide buttons not pressed yet" and "Show lines" are gone.
- The detailed view is one device's page for one player, opened from that device on the players
  screen. Neither the device nor the player is changed there, and a device with no player has no
  page. The ticked device list and the player buttons are gone; what other devices drive the same
  control is listed under "Other inputs". "Reset layout" and "Start detection again" are under the
  controller's picture and act on that controller alone.
- Links are kept for each emulator and controller type (and each MAME game), not once for all. A
  mouse that aims the light gun was showing under that player on the arcade stick, where it drives
  nothing. A type seen for the first time is read from its own controls.
- The keyboard is no longer a device shared between players. Each player's card has a **Keys**
  entry that opens that player's own keys.
- The mouse is listed only where it is used: a type that says so (`"mouse": true`, the light gun),
  a game that has it with MAME's mouse switched on, or a port that has it.
- Linking a controller takes its buttons off every other player's controls.
- While an emulator's controls are being read, what is on show is greyed and can't be clicked or
  reached with the keyboard.
- Inputs of a controller that isn't connected no longer count as settings changed outside PadAtlas,
  and no longer make Update fail. Waiting changes are made again when a fresh read of MAME shows
  they name inputs MAME doesn't list for that controller.

Done when: the Picade on player 1 and the Steam Controller on player 2, swapped with one click and
written with one Update, play Street Fighter II, and the bar says "Up to date".

## 4. Auto-map: one click for a whole player, then small changes

**The idea.** One named button set sits in the middle. Controller files describe how their buttons
connect to it, and emulator types describe how it connects to their controls. Each file is written
once, and every controller then works with every emulator.

```
your controller  --roles-->  named buttons  <--defaults--  emulator controller type
Picade button 4  -------->   south          <------------  MAME arcade: BUTTON4
```

**The named buttons** are SDL's game controller names: `south east west north l1 r1 l2 r2 back
start guide l3 r3`, `dpad`, `lstick`, `rstick`. They are the same table as roadmap gap G1, so this
work also unlocks PCSX2, DuckStation and the Switch and 3DS emulators. And it fixes the button
numbering problem noted for RetroArch.

**In the files** (both are data, so a new controller or emulator still needs no code):

```jsonc
// config/controllers/picade-player-x.json: top row 1 2 3, bottom row 4 5 6
"roles": { "west": 1, "north": 2, "r1": 3, "south": 4, "east": 5, "r2": 6,
           "back": 11, "start": 12, "dpad": "stick" }

// config/emulators/mame.json, the arcade type: the usual fight-stick layout
"defaults": { "BUTTON1": "west", "BUTTON2": "north", "BUTTON3": "r1",
              "BUTTON4": "south", "BUTTON5": "east", "BUTTON6": "r2",
              "START": "start", "COIN": "back", "JOYSTICK": "dpad" }
```

On a pad that puts punches on X Y RB and kicks on A B RT, and on the Picade the top row punches and
the bottom row kicks. Each is what players of that device expect.

**A controller that sends keys** goes through the same table one step further: role → button → the
key it sends (section 2). And the other way, section 2's suggested Steam layout comes from it: for
each control, the button whose role fits, and the key that control already has.

**What the user sees.**

1. Link a device to a player on the players screen (section 3). That player's controls are filled
   from the device's roles, as changes waiting for Update.
2. **Review** on the Update bar lists each control and what it will be: "Button 1 → Picade button
   1". A control you already changed by hand is marked and kept. Only that device's inputs are
   replaced. The keyboard and other devices are left alone, as a single change already does.
3. Change anything you don't like the way you do now: click the control, press the button.
4. **Carry a change to every emulator.** After a hand change on a controller that has roles, the
   toast offers "Use Picade button 7 as *r1* everywhere". That saves the change in the device's own
   roles (`Devices[key].roles` in settings, on top of the file's). The next auto-map for any
   emulator, and any swap, uses it. Without that click, the change stays in this one emulator.

That is how there are few changes afterwards. A change you want everywhere is made once, on the
device. One you want in a single emulator stays in that emulator, and auto-map won't overwrite it
unless you ask.

**What has to be built.**

- `roles` in the controller schema and `defaults` in the emulator type schema. Add them to
  `Config.cs`'s checks and to the config README. `validate` reports a default that names no control,
  and a role that names a button the controller doesn't have.
- A batch write for each adapter: `mame/write` takes a list, so MAME runs once per player, and
  `ini/write` takes a list, so there is one backup and one write. That makes auto-map and swap
  quick, and makes "Set all controls…" quicker too.
- `js/automap.js` works out the list from the roles and defaults, using the existing `mameCodes`,
  `iniCode` and `perDeviceWrites`, and shows the preview. The rows' current state says what was
  changed by hand.
- Page tests: auto-map player 1 on the MAME arcade type, swap players, a hand change kept, a hand
  change carried to every emulator, a controller that sends keys. Plus one for Dolphin and one for
  RetroArch.

Done when: on a fresh MAME, the Picade on player 1 with one auto-map, and the Steam Controller on
player 2 through its keys, play Street Fighter II. One hand change survives a swap and a swap back.

**Progress (18 December 2026):** built, as section 3's steps 3 and 4 say. Differences from the above:
- **Two sets of defaults for a type.** `defaults` is for a game controller and follows MAME's own
  order: Button 1 is A, then B, X, Y, the shoulders and the triggers. `stickDefaults` is for an
  arcade stick, a controller whose file says `"form": "stick"` (the Picade), and keeps the
  fight-stick rows shown above.
- **Analog controls.** A default can name the stick or a trigger: `axis:x`, `axis:y`, `axis:rt`,
  `axis:lt`. MAME's wheel type steers with the stick and takes the triggers as pedals. The axis is
  written under the name MAME already uses for that control, as it differs between MAME versions,
  and a control is left alone when MAME lists no such axis for the controller. An arcade stick has
  no triggers, so it gets two buttons that press the pedals (`PEDAL+`, `PEDAL2+`).
- **The light gun type** has defaults for Start and Coin only.
- **An Xbox controller in MAME** is written under MAME's names for it (Start and Back are START and
  SELECT, the stick clicks buttons 7 and 8, the triggers sliders 1 and 2, the d-pad a hat). The
  page tells such a controller from the inputs MAME lists for it. A button MAME has no name for is
  left out and named in the message.
- **A controller file with only a layout** (saved when its buttons were moved) takes its roles and
  form from the best fit that has them.
- **Item 4 of "What the user sees" was not built.** A hand change is kept with the controller as
  soon as it is made, with no offer, and with the page's other choices rather than in
  `settings.json`.
- **No batch `mame/write` for one game:** one game's controls are still written one at a time.
- Still without defaults: Dolphin's D-pad and C-stick, and RetroArch's buttons for a controller of
  its own (left to RetroArch's autoconfig).

## 5. Controller files with roles

Each file gets `layout`, `labels` and `roles`. Write them from a real device where we can: press
each button and note the number.

| File | Notes |
|---|---|
| `picade-player-x.json` | Done: roles, and `"form": "stick"`. Still to check the buttons 7 to 12 on the real one. |
| `steam-controller.json` | Done: roles. Its keys are learnt (section 2), not in the file, since they are whatever Steam's layout says. |
| `xbox-controller.json` | Done: layout, labels and roles, matching "Xbox" and "XInput". 17 buttons numbered as a browser numbers them, with the triggers as buttons 7 and 8. Used for a Steam Controller taken over as one, and by the MAME overlay. Not yet tried with a real Xbox One or Series controller. |
| `generic.json` | Done: roles. |
| `dualshock4.json`, `dualsense.json` | Different numbering from Xbox. Touchpad click and PS button. |
| `switch-pro.json` | Nintendo's A and B are the other way round: `east` is labelled A. |
| `8bitdo-*.json` | Each mode (X-input, D-input, Switch) reports a different name and numbering. One `match` each. |
| `arcade-encoder.json` | Zero Delay / DragonRise ("Generic USB Joystick"), Xin-Mo, Mayflash. Roles are only a guess, since wiring varies. The preview makes that easy to fix. |
| `ipac.json` | Ultimarc I-PAC, a keyboard encoder: its fixed keys in `keys` (section 2, item 5). Needs a way to show it with no controller of its own in the list: it is only ever keys. |
| Light guns, wheels | Sinden, GUN4IR, AimTrak; Logitech G29/G920. The emulator side has drawings already. |

## 6. Then: the rest of the backlog

Unchanged from what was known before this plan. Listed so it is in one place.

- **Release:** the players screen's two pull requests are merged (the second, with the simpler
  screen and the Steam Controller as an Xbox controller, on 18 December 2026), and 0.2.1 is
  released with them. For code signing, each file now gives PadAtlas as its product and the
  version alone, the downloads hold the libraries' notices, and the download pages link the code
  signing policy. Left: the application to SignPath, which is the maintainer's to make, then
  signing in the workflow, then submitting the winget manifest (written for 0.2.1).
- **Emulators** ([emulator-roadmap.md](emulator-roadmap.md)): check RetroArch against a running copy.
  Dolphin Wii Remote + Nunchuk (phase 1). Supermodel. Then PCSX2 and DuckStation, which section 4's
  roles table makes much easier.
- **Right-hand drawings:** Wii Remote, DualShock, and a trackball / spinner / dial panel for MAME.
- **Linux:** try `HostInput`'s Linux reader on real hardware. It has never been run.
- **Tooling:** first Prettier run, luacheck, the config schema check in CI.
- **App:** a settings page (backups kept, log level, the device names from section 1), window size
  and position, single instance, an opt-in update check, and web host hardening
  ([collaboration-plan.md](collaboration-plan.md) section 5).
- **Accessibility:** a keyboard way to place buttons (only dragging now), a pass with a real screen
  reader, and the rest of the page's wording moved to `lang/en.js`.

## Questions to settle

1. *Settled.* Is a button-and-key pair pressed within about 100 ms reliable with Steam's layout?
   Yes, with a wider window: one press and one key within 200 ms, decided 300 ms after the press.
   Tried on the real controller (15 December 2026).
2. *Open.* May PadAtlas write a `ctrlr` file of its own and add `ctrlr` to `mame.ini`, to pin
   MAME's controller numbers? Only needed for two real controllers in MAME. A Steam Controller
   taken over as an Xbox controller is a second controller to MAME beside the Picade, so this
   matters more than it did when the Steam Controller could only send keys.
3. *Settled, the other way.* Are players kept per emulator or once for all? Per emulator and
   controller type (and per MAME game). Once for all showed devices under players they drive
   nothing for, such as the light gun's mouse on the arcade stick.

## Sources for the Steam Controller findings

- MAME: [devicemap](https://docs.mamedev.org/advanced/devicemap.html) and
  [ctrlr files](https://docs.mamedev.org/advanced/ctrlr_config.html) (`mapdevice` only in a ctrlr file),
  [input_winhybrid.cpp](https://github.com/mamedev/mame/blob/master/src/osd/modules/input/input_winhybrid.cpp).
- Steam: [gamepad emulation](https://partner.steamgames.com/doc/features/steam_controller/steam_input_gamepad_emulation_bestpractices)
  (the virtual pad is made inside the program Steam starts).
- The controller's reports: Linux's [hid-steam](https://github.com/torvalds/linux/blob/master/drivers/hid/hid-steam.c)
  and SDL's [SDL_hidapi_steam.c](https://github.com/libsdl-org/SDL/blob/main/src/joystick/hidapi/SDL_hidapi_steam.c)
  (status and connect reports).
- [ViGEmBus](https://github.com/nefarius/ViGEmBus), archived in 2023. PadAtlas uses its driver
  through the `Nefarius.ViGEm.Client` package.
