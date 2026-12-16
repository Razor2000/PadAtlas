// The page's wording in English, one line for each thing it says. js/text.js looks a line up by
// its name and fills in the {values}. A translation is a copy of this file with the right-hand
// sides changed. Lines are plain text: any HTML around them stays in the code.
//
// Not everything is here yet. The page's other modules still hold their own wording; it moves
// here a module at a time, and new wording starts here.
export default {
  // The players screen: which device each player plays with
  'players.devices': 'Controllers',
  'players.devicesHint': 'Pick the player each one plays as, or drag it onto a player. Click a name to see its buttons.',
  'players.players': 'Players',
  'players.playsAs': '{name} plays as',
  'players.shared': 'can be shared by several players',
  'players.notConnected': 'not connected',
  'players.unknown': 'A controller',
  'players.openDevice': 'See its buttons and what they drive',
  'players.openPlayer': 'See this player\'s buttons and what they drive',
  'players.empty': 'No controller yet. Pick this player on a controller\'s row, or drag one here.',
  'players.unlink': 'Take {name} off {who}',
  'players.swap': 'Swap players 1 and 2',
  'players.swapPorts': 'Swap ports 1 and 2',
  'players.back': '← Players',
  'players.detailHint': 'Ticked: what {who} plays with. Click one to add it or take it off.',
  'players.moved': '{name} moved from {from} to {to}.',

  // The list of devices
  'devices.label': 'My devices. Click one to add it to this player, click again to take it off.',
  'devices.direct': 'emulators get the keys Steam sends for it',
  'devices.rename': 'Give it a name of your own',
  'devices.renameNamed': 'Rename {name}',
  'devices.renameBox': 'Your name for {name}. Leave it empty for the name it reports.',
  'devices.looks': 'Looks like',
  'devices.looksTitle': 'Which controller file draws it: its buttons, their names and where they are',
  'devices.looksAuto': 'Found by its name: {name}',

  // Changes waiting for Update, in the bar under the header
  'changes.one': 'MAME: 1 change waiting.',
  'changes.many': 'MAME: {n} changes waiting.',
  'changes.more': '{list} and {n} more',
  'changes.other': 'Other',
  'changes.nothing': 'nothing',
  'changes.update': 'Update MAME',
  'changes.review': 'Review',
  'changes.hide': 'Hide the list',
  'changes.discard': 'Discard',
  'changes.elsewhere': '(changed in MAME since: Update replaces that)',
  'changes.drift': 'MAME\'s settings were changed outside PadAtlas for {n} controls.',
  'changes.yours': 'yours: {seq}',
  'changes.putBack': 'Put my setup back',
  'changes.keep': 'Keep MAME\'s',
  'changes.upToDate': 'MAME is up to date.',
  'changes.saving': 'Updating {n} controls… MAME starts briefly in the background.',
  'changes.saved': 'MAME is up to date: {n} controls saved for all games.',
  'changes.queued': 'Waiting for Update: {name}.',

  // A controller that sends keys (a Steam Controller through Steam's desktop layout)
  'sends.learnt': '{name}: {ctl} sends key {key}',
  'sends.button': 'button {n}',
  'sends.stick': 'stick {dir}',
  'sends.count': '{n} keys learnt',
  'sends.none': 'press its buttons with PadAtlas in front to learn the keys they send',
  'sends.player': 'Player {n}',
  'sends.port': 'Port {n}',
  'sends.for': 'Use it as:',
  'sends.setup': 'Use this controller as {who}: {done} of {total} controls use its keys',
  'sends.how': 'Emulators get this controller as the keys Steam sends for it. Below, each control shows the button that drives it and the key that button sends. The button here sets every control that doesn\'t use that key yet, all at once. To change one afterwards, click it on the right and press the button you want instead. PadAtlas learns a button\'s key when you press it with PadAtlas in front.',
  'sends.sends': 'sends',
  'sends.now': '(now {keys})',
  'sends.also': 'also drives {what}',
  'sends.notLearnt': 'press it to learn its key',
  'sends.emulatorKey': 'sends {key}, which the emulator keeps for itself: give it another key in Steam',
  'sends.noButton': 'no button left on the controller',
  'sends.use': 'Use its keys for {who} ({n} to change)',
  'sends.used': '{who} uses its keys',
  'sends.unknown': 'PadAtlas doesn\'t know which key {name}\'s {ctl} sends yet. Press it on its own, with PadAtlas in front, then try again. If it sends no key, give it one in Steam\'s desktop layout.',
  'sends.analog': '{name} sends keys, which can\'t move an analog control. Use its + and − controls instead.',

  // Backups, on the Emulators page
  'backup.restore': 'Restore',
  'backup.restoreNamed': 'Restore {file} as it was on {when}',
  'backup.none': 'No copies yet. One is kept each time PadAtlas changes a file.',
  'backup.more': 'The newest {shown} of {total} are shown. The rest are in the padatlas_backup folder beside the file.',
  'backup.noEmulator': 'Set an emulator up first.',
  'backup.ask': 'Put {file} back as it was on {when}?\n\nThe file as it is now is kept as a copy first, so this can be undone.',
  'backup.done': '{file} is back as it was on {when}.',

  // About, on the Emulators page
  'about.line': '{host}. Free software under the {licence} licence.',
  'about.logs': 'Log files:',
  'diag.copied': 'Copied. Paste it into your bug report.',
  'diag.select': 'Select the text below and copy it.',
};
