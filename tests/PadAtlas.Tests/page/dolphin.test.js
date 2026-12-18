// An emulator that keeps a port's controls in a section of an ini file. Nothing is pretended here:
// the page talks to the real web host, which reads and writes GCPadNew.ini in a folder of the test's own.
await T.ready();
const offered = () => T.qa('#targetSel option').map(o => o.value).join(' ');
T.equal('only the emulators that are set up are offered, then the Emulators page', 'dolphin retroarch __manage', offered());
T.check('and the first of them is shown, not MAME, which has no folder', state.target === 'dolphin' && /^Test Pad → Dolphin/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);

// Where emulators are installed is a page of its own, opened from the menu or the end of that list
T.check('the mapping page has no list of emulators', T.q('#manage').hidden && !T.q('#wrap #emulators'), 'the list is showing');
await T.select('#targetSel', '__manage');
T.check('"Manage emulators…" opens the Emulators page', !T.q('#manage').hidden && getComputedStyle(T.q('#wrap')).display === 'none' && T.qa('#emulators .emu').length >= 3, T.qa('#emulators .emu').length + ' emulators listed');
T.equal('and leaves the list on the emulator in use', 'dolphin', T.q('#targetSel').value);

// Removing a copy only forgets its folder; with none left there is one thing to do and a button for it
const folders = Object.fromEntries(data.emulators.map(e => [e.id, e.path]));
const copies = id => T.qa(`#emulators [data-forget="${id}"]`);
T.check('each copy has its folder and is marked as the one in use', copies('dolphin').length === 1 && /in use/.test(copies('dolphin')[0].parentElement.textContent), T.q('#emulators').textContent);
T.click(copies('dolphin')[0]); await T.until(() => !copies('dolphin').length);
T.check('a removed emulator leaves the list and the next one is shown', offered() === 'retroarch __manage' && state.target === 'retroarch', offered() + ' / ' + state.target);
T.click(copies('retroarch')[0]); await T.until(() => !copies('retroarch').length);
T.click(T.q('#manageToggle')); await T.wait(60);
T.check('the menu\'s button goes back to mapping', T.q('#manage').hidden && getComputedStyle(T.q('#wrap')).display !== 'none', 'still on the Emulators page');
await T.until(() => T.q('#target .msg [data-manage]'));
T.check('with nothing set up the page says so', /No emulator is set up yet/.test(T.q('#target .msg').textContent) && offered() === ' __manage', T.q('#target .msg').textContent + ' / ' + offered());
T.click(T.q('#target .msg [data-manage]')); await T.wait(60);
T.check('and its button opens the Emulators page and looks for emulators', !T.q('#manage').hidden && (scanning || scan), 'no search was started');
await T.until(() => !scanning && scan, 30000);
T.check('the search says what it found, or that it found nothing', /No emulator was found running, installed or in the usual places|Add ticked|already added/.test(T.q('#scanResults').textContent), T.q('#scanResults').textContent);

// Looking in a folder finds every emulator below it. A browser has no folder picker on the computer
// the emulators are on, so the folder is typed.
window.prompt = () => folders.dolphin.replace(/[\\/][^\\/]+$/, '');
T.click(T.q('#scanFolder')); await T.until(() => !scanning && scan && scan.folder, 30000);
const hits = () => T.qa('#scanResults .hit').map(h => h.querySelector('b').textContent + (h.querySelector('[data-hit]:checked') ? ' ticked' : h.querySelector('[data-hit]') ? ' unticked' : ' added')).join(', ');
T.equal('both pretend emulators are found in the folder above them, ticked', 'Dolphin ticked, RetroArch ticked', hits());
T.equal('and finding them adds nothing', ' __manage', offered());
T.qa('#scanResults [data-hit]')[1].click();
T.click(T.q('#scanAdd')); await T.until(() => copies('dolphin').length);
T.check('"Add ticked" adds the ticked one only, and it becomes the one in use', offered() === 'dolphin __manage' && /in use/.test(copies('dolphin')[0].parentElement.textContent) && hits() === 'Dolphin added, RetroArch ticked', offered() + ' / ' + hits());

window.prompt = () => folders.retroarch;
T.click(T.q('#emulators [data-browse="retroarch"]')); await T.until(() => copies('retroarch').length);
T.check('a chosen folder sets an emulator up too, and the search list follows', offered() === 'dolphin retroarch __manage' && hits() === 'Dolphin added, RetroArch added', offered() + ' / ' + hits());
T.key('Escape'); await T.wait(60);
T.check('Esc goes back to mapping', T.q('#manage').hidden, 'still on the Emulators page');

await T.select('#targetSel', 'dolphin'); await T.ready(); await T.show('kb', 1);
// Each change waits for Update; here each is written straight after, so each keeps a backup
const update = async () => { T.click(T.q('#changes [data-changes="update"]')); await T.until(() => /Dolphin is up to date/.test(T.q('#changes').textContent) && !busy, 5000); };
T.check('Dolphin shows port 1 of a GameCube controller', /Dolphin.*GameCube controller, port 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.check('every control starts with nothing', rows.length >= 20 && rows.every(r => !r.alts.length), rows.filter(r => r.alts.length).map(r => r.name).join(', '));

await T.open('A'); T.key('KeyX'); await T.idle();
T.equal('a key is saved and read back', 'Key X', T.cell('A', 0));
T.check('the first device mapped becomes the port\'s own', /This port's own device is "DInput\/0\/Keyboard Mouse"/.test(T.q('#about').textContent), T.q('#about').textContent);
await update();
T.equal('Update writes it, and the bar says Dolphin is up to date', 'Dolphin is up to date.', T.q('#changes').textContent.trim());

await T.show('joy1', 1);
await T.open('B'); T.click(T.q('#panels .btn[data-a="joy1:b2"]')); await T.idle();
T.equal('a clicked controller button is saved and read back', 'Button 3', T.cell('B', 0));
await update();

await T.show('kb', 1);
await T.open('X'); T.key('KeyX'); await T.wait(120);
T.check('the same key for a second control is warned about', /Key X already drives A\./.test(T.bar().warn) && T.cell('X', 0) === 'nothing', T.bar().warn);
T.click(T.q('#pickAnyway')); await T.idle();
T.check('"Use it for both" saves it and both are marked', T.cell('X', 0) === 'Key X' && T.warnings().length === 2, T.warnings().join(' | '));
await update();

await T.open('A'); T.click(T.q('#modalRemoves [data-remove="kb"]')); await T.idle();
T.check('Remove empties the control and the marks go', T.cell('A', 0) === 'nothing' && T.warnings().length === 0, T.cell('A', 0) + ' ' + T.warnings().join(' | '));
await update();

await T.show('joy1', 1);
T.click(T.q('#setAll')); await T.wait(80);
T.equal('"Set all controls" names the port', 'Port 1, 1 of ' + rows.length + ': Main stick up', T.bar().title);
T.stick('up'); await T.idle(); await T.wait(60);
T.check('a click on the drawn stick is saved and it moves on', T.cell('Main stick up', 0) === 'Stick up' && / 2 of /.test(T.bar().title), T.cell('Main stick up', 0) + ' / ' + T.bar().title);
T.click(T.q('#modalCancel')); await T.wait(60);
T.check('Stop closes the bar', !T.bar().open, 'still open');
await update();

// Linking is done on the players screen: picking port 2 for the controller
await T.link('1234:5678', 2); await T.show('joy1', 2); await T.until(() => /port 2$/.test(T.q('#mapTitle').textContent), 5000);
T.check('port 2 is read on its own and says nothing is plugged in', /Port 2 has no controller plugged in yet/.test(T.q('#about').textContent), T.q('#about').textContent);
T.check('picking port 2 for the controller fills port 2 from its buttons (A is the bottom one) and takes it off port 1, waiting for Update',
        T.cell('A', 0) === 'Button 1' && /Player 1: [^.]*\bB\b/.test(T.q('#changes').textContent) && /Player 2: [^.]*Device/.test(T.q('#changes').textContent),
        `${T.cell('A', 0)} | ${T.q('#changes').textContent}`);
T.click(T.q('#changes [data-changes="discard"]')); await T.wait(60);
T.click(T.q('#toPlayers')); await T.wait(200);
T.check('Discard puts the controller back on port 1, where its buttons still are', state.players[1].includes('1234:5678') && !(state.players[2] || []).includes('1234:5678'), JSON.stringify(state.players));
await T.show('joy1', 1); await T.until(() => /port 1$/.test(T.q('#mapTitle').textContent) && rows.some(r => r.alts.length), 5000);
T.equal('port 1 still has what was saved', 'Button 3', T.cell('B', 0));

T.click(T.q('#panels [data-savelayout]'));
await T.until(() => /Saved as /.test(T.toast()), 5000);
T.check('the controller\'s layout is saved as a file', /Saved as .*test-pad\.json/i.test(T.toast()), T.toast());

// Config files can be added and read again without restarting. The file is checked first: one with
// a problem is refused and nothing is kept.
T.click(T.q('#manageToggle')); await T.wait(60);
const emuFile = drawing => new File([JSON.stringify({ id: 'testemu', name: 'Test Emu', adapter: 'ini', exe: ['testemu.exe'], configFolders: ['{dir}'], syntax: { padButton: 'B{n0}' },
  types: [{ id: 'pad', name: 'Pad', drawing, file: 'pad.ini', section: 'P{port}', ports: 2, controls: [{ key: 'A', name: 'A', target: 'a' }] }] })], 'testemu.json');
const listed = () => !!T.q('#emulators [data-browse="testemu"]');
await importFiles([emuFile('nosuch.svg')]);
T.check('a config file with a problem is refused, with the reason', /testemu\.json wasn't added.*nosuch\.svg/.test(T.toast()) && !listed(), T.toast());
await importFiles([emuFile('mine.svg'), new File(['<svg viewBox="0 0 600 400"><circle data-c="a" r="5"/></svg>'], 'mine.svg')]);
T.check('an emulator file given with its drawing is added and listed straight away', /Added mine\.svg, testemu\.json/.test(T.toast()) && listed() && cfg.drawings['mine.svg'], T.toast());
T.equal('an emulator with no folder yet stays out of the main list', 'dolphin retroarch __manage', offered());
T.click(T.q('#cfgReload')); await T.until(() => /Config files reloaded/.test(T.toast()));
T.check('"Reload config files" reads them again and keeps what was added', listed() && !T.q('#cfgProblems').textContent, T.q('#cfgProblems').textContent);
T.click(T.q('#manageToggle')); await T.wait(60);
T.check('and the mapping page is as it was', /→ Dolphin.*port 1$/.test(T.q('#mapTitle').textContent) && T.cell('B', 0) === 'Button 3', T.q('#mapTitle').textContent);

// Backups and About are on the Emulators page. Every change above kept a copy of GCPadNew.ini, and
// the oldest of them is the file as it was after the first change: A on Key X and nothing else.
T.click(T.q('#manageToggle')); await T.until(() => T.qa('#backupList .bk').length);
T.equal('the backups of the emulator in use are listed', 'dolphin', T.q('#backupSel').value);
const copies0 = T.qa('#backupList .bk').length;
T.check('each copy says which file it is a copy of and has a named Restore button', copies0 >= 4 && T.qa('#backupList .bk').every(b => /GCPadNew\.ini$/.test(b.querySelector('.path').title) && /^Restore GCPadNew\.ini as it was on /.test(b.querySelector('button').getAttribute('aria-label'))), copies0 + ' copies');
let asked = '';
window.confirm = text => { asked = text; return false; };
T.click(T.qa('#backupList [data-restore]').pop()); await T.wait(150);
T.check('Restore asks first, and No changes nothing', /Put GCPadNew\.ini back as it was on /.test(asked) && T.qa('#backupList .bk').length === copies0, asked);
window.confirm = () => true;
T.click(T.qa('#backupList [data-restore]').pop()); await T.until(() => /is back as it was/.test(T.toast()), 5000);
T.equal('a restore keeps a copy of the file as it was just before', copies0 + 1, T.qa('#backupList .bk').length);
T.check('About says the version, the licence and where the log is', /^PadAtlas \d+\.\d+\.\d+.*web host.*MIT licence.*Log files: .*logs$/.test(T.q('#aboutText').textContent), T.q('#aboutText').textContent);
T.click(T.q('#diagCopy')); await T.until(() => !T.q('#diagText').hidden, 5000);
T.check('"Copy diagnostics" shows what a bug report needs', /^PadAtlas \d[\s\S]*Dolphin: version[\s\S]*Recent log:[\s\S]*restored /.test(T.q('#diagText').value), T.q('#diagText').value);
T.click(T.q('#manageToggle')); await T.ready();
await T.show('kb', 1);
T.check('and the mapping page shows the restored file: A on Key X, B on nothing', T.cell('A', 0) === 'Key X' && T.cell('B', 0) === 'nothing', T.cell('A', 0) + ' / ' + T.cell('B', 0));

// The newest copy is the file as it was just before that restore, so restoring it undoes the restore
T.click(T.q('#manageToggle')); await T.until(() => T.qa('#backupList .bk').length === copies0 + 1);
T.click(T.q('#backupList [data-restore]')); await T.until(() => T.qa('#backupList .bk').length === copies0 + 2, 5000);
T.click(T.q('#manageToggle')); await T.ready();
await T.show('joy1', 1);
T.equal('restoring the newest copy undoes a restore', 'Button 3', T.cell('B', 0));

// An emulator can name a controller's buttons by what they are ("padNames") instead of numbering them.
// No shipped emulator does yet, so Dolphin is given a few names for the length of these checks.
const ini = await import('/js/ini.js'), syn = cfg.emulators.find(e => e.id === 'dolphin').syntax, joy = device('joy1');
syn.padNames = { south: 'FaceSouth', north: 'FaceNorth', l1: 'LeftShoulder', 'dpad:up': 'DPadUp' };
try {
  T.check('a button is written by the name of what its controller\'s file says it is for', /FaceSouth`$/.test(ini.iniCode(joy, 'b0').code) && ini.padCtl(syn, joy, 'FaceSouth') === 'b0', ini.iniCode(joy, 'b0').code);
  T.check('one the file gives no role is written by number, where the emulator takes numbers too', ini.padName(syn, joy, 'b12') === null && /Button 12`$/.test(ini.iniCode(joy, 'b12').code), ini.iniCode(joy, 'b12').code);
  T.equal('and a d-pad name read back is its stick', 'up', ini.padCtl(syn, joy, 'DPadUp'));
  PAD.mapping = 'standard';       // the browser says it is numbered the standard way
  T.check('a standard controller\'s buttons are written by name', /FaceNorth`$/.test(ini.iniCode(joy, 'b3').code) && ini.padName(syn, joy, 'b4') === 'LeftShoulder' && ini.padName(syn, joy, 'b12') === 'DPadUp', ini.iniCode(joy, 'b3').code);
  T.check('and read back as the same buttons', ini.padCtl(syn, joy, 'FaceSouth') === 'b0' && ini.padCtl(syn, joy, 'DPadUp') === 'b12' && ini.padCtl(syn, joy, 'Nonsense') === null, ini.padCtl(syn, joy, 'DPadUp'));
  T.check('a button with no name falls back to its number', /Button 9`$/.test(ini.iniCode(joy, 'b9').code), ini.iniCode(joy, 'b9').code);
  const numbered = syn.padButton; syn.padButton = '';
  let why = '';
  try { ini.iniCode(joy, 'b9'); } catch (e) { why = e.message; }
  syn.padButton = numbered;
  T.check('or is refused with the reason, where the emulator has only names', /names a controller's buttons by what they are/.test(why), why);
} finally { delete syn.padNames; PAD.mapping = ''; }

// The Wii Remote is Dolphin's second controller type, kept in a file of its own (WiimoteNew.ini)
await T.select('#typeSel', 'wii'); await T.until(() => /Wii Remote \+ Nunchuk, port 1$/.test(T.q('#mapTitle').textContent) && !busy, 5000);
T.check('the Wii Remote lists its buttons and the Nunchuk\'s, all with nothing yet', rows.length === 17 && rows.every(r => !r.alts.length), `${rows.length} rows: ${rows.filter(r => r.alts.length).map(r => r.name).join(', ')}`);
T.check('and says the Nunchuk has to be attached in Dolphin', /choose Nunchuk under Extension/.test(T.q('#about').textContent), T.q('#about').textContent);
await T.show('kb', 1); await T.open('Minus'); T.key('KeyQ'); await T.idle();
T.equal('a key is set on a Wii Remote button', 'Key Q', T.cell('Minus', 0));
await T.show('joy1', 1); await T.open('Nunchuk Z'); T.click(T.q('#panels .btn[data-a="joy1:b6"]')); await T.idle();
T.equal('and a controller button on the Nunchuk', 'Button 7', T.cell('Nunchuk Z', 0));
await update();
T.check('Update writes them: the button on the controller on show, the key under other inputs', T.cell('Nunchuk Z', 0) === 'Button 7' && /Key Q/.test(T.cell('Minus', 3)), `${T.cell('Nunchuk Z', 0)} | ${T.cell('Minus', 3)}`);
await T.select('#typeSel', 'gc'); await T.until(() => /GameCube controller, port 1$/.test(T.q('#mapTitle').textContent) && !busy, 5000);
T.equal('going back to the GameCube controller shows its own mappings', 'Button 3', T.cell('B', 0));
