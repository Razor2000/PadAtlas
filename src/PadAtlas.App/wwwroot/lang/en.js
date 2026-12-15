// The page's wording in English, one line for each thing it says. js/text.js looks a line up by
// its name and fills in the {values}. A translation is a copy of this file with the right-hand
// sides changed. Lines are plain text: any HTML around them stays in the code.
//
// Not everything is here yet. The page's other modules still hold their own wording; it moves
// here a module at a time, and new wording starts here.
export default {
  // The list of devices
  'devices.label': 'My devices. Click one to map it, click again to leave it out.',
  'devices.direct': 'emulators get the keys Steam sends for it',
  'devices.rename': 'Give it a name of your own',
  'devices.renameNamed': 'Rename {name}',
  'devices.renameBox': 'Your name for {name}. Leave it empty for the name it reports.',
  'devices.looks': 'Looks like',
  'devices.looksTitle': 'Which controller file draws it: its buttons, their names and where they are',
  'devices.looksAuto': 'Found by its name: {name}',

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
