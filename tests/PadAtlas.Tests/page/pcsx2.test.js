// An emulator that gives a control a line for each of its inputs, names the device in every one
// (Keyboard/K, SDL-0/FaceSouth) and names a controller's buttons by what they are. The page talks to the
// real web host, which reads and writes inis\PCSX2.ini in a folder of the test's own.
// The pretend PCSX2 isn't set up when the page opens: its folder is chosen on the Emulators page first
await T.ready(); await T.select('#targetSel', '__manage');
const copies = () => T.qa('#emulators [data-forget="pcsx2"]');
window.prompt = () => data.emulators.find(e => e.id === 'dolphin').path.replace(/[\\/]dolphin$/, '-pcsx2');
T.click(T.q('#emulators [data-browse="pcsx2"]')); await T.until(() => copies().length);
T.check('a chosen folder sets PCSX2 up', copies().length === 1, T.q('#emulators').textContent);
T.key('Escape'); await T.wait(60);
try {
await T.select('#targetSel', 'pcsx2');
await T.until(() => /PCSX2/.test(T.q('#mapTitle').textContent) && !busy);
T.check('PCSX2 shows port 1 of a DualShock 2', /PCSX2.*port 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('all 25 controls are listed', 25, rows.length);
T.check('two lines for one control are both shown: the button by its name, and the key', T.cell('Cross', 0) === 'Button 1' && /Key K/.test(T.cell('Cross', 3)), `${T.cell('Cross', 0)} / ${T.cell('Cross', 3)}`);
T.equal('a trigger pulled is the button that plays that part', 'Button 7', T.cell('L2', 0));
T.equal('a stick direction is read', 'Stick up', T.cell('Left stick up', 0));
T.check('a controller written by an identifier PadAtlas can\'t work out is shown as it is written', /SDL-030000005e040000\/Back/.test(T.cell('Select', 0) + T.cell('Select', 3)), `${T.cell('Select', 0)} / ${T.cell('Select', 3)}`);
T.equal('a control with no line shows nothing', 'nothing', T.cell('Triangle', 0));

await T.show('joy1', 1); await T.open('Triangle'); T.click(T.q('#panels .btn[data-a="joy1:b3"]')); await T.idle();
T.equal('a controller button is saved by the part it plays', 'Button 4', T.cell('Triangle', 0));
await T.open('Circle'); T.click(T.q('#panels .btn[data-a="joy1:b1"]')); await T.idle();
T.check('a button joins the key the control already has', T.cell('Circle', 0) === 'Button 2' && /Key L/.test(T.cell('Circle', 3)), `${T.cell('Circle', 0)} / ${T.cell('Circle', 3)}`);
await T.open('Analog'); T.click(T.q('#panels .btn[data-a="joy1:b13"]')); await T.idle();
T.check('a button with no part to play is refused, with the reason', /names a controller's buttons by what they are/.test(T.toast()) && T.cell('Analog', 0) === 'nothing', T.toast());
await T.show('kb', 1); await T.open('Start'); T.key('Enter'); await T.idle();
T.equal('a key is saved and read back', 'Key Enter', T.cell('Start', 0));
await T.show('mouse', 1); await T.open('R1'); T.click(T.q('#panels [data-a="mouse:right"]')); await T.idle();
T.equal('a mouse button is saved', 'Mouse right button', T.cell('R1', 0));

T.check('the changes wait', /PCSX2: 4 changes waiting/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="update"]')); await T.until(() => /PCSX2 is up to date/.test(T.q('#changes').textContent), 5000);
T.check('Update writes them, and the bar says PCSX2 is up to date', /PCSX2 is up to date: 4 settings saved/.test(T.toast()), T.toast());
await T.show('joy1', 1);
T.check('and they read back the same', T.cell('Triangle', 0) === 'Button 4' && T.cell('Circle', 0) === 'Button 2' && /Key L/.test(T.cell('Circle', 3)) && /Key Enter/.test(T.cell('Start', 3)),
  `${T.cell('Triangle', 0)} / ${T.cell('Circle', 0)} / ${T.cell('Circle', 3)} / ${T.cell('Start', 3)}`);
await T.show('kb', 2); await T.until(() => /port 2$/.test(T.q('#mapTitle').textContent), 5000);
T.check('port 2 has no controller plugged in, and the page says where to change that', /Controller Port 2 to DualShock 2/.test(document.body.textContent), 'no hint on the page');
} finally {
  // Forgotten again, for the tests after this one
  await T.select('#targetSel', '__manage'); await T.until(() => copies().length, 3000);
  if (copies().length) { T.click(copies()[0]); await T.until(() => !copies().length); }
  T.key('Escape'); await T.wait(60);
}
