// An emulator whose devices and inputs are all numbers (1-54 a key, 10-189 a controller's button,
// 20-96 an Xbox controller's), and which numbers Xbox controllers apart from the rest. The page talks
// to the real web host, which reads and writes controls.ini in a folder of the test's own.
// The pretend PPSSPP isn't set up when the page opens: its folder is chosen on the Emulators page first
await T.ready(); await T.select('#targetSel', '__manage');
const copies = () => T.qa('#emulators [data-forget="ppsspp"]');
window.prompt = () => data.emulators.find(e => e.id === 'dolphin').path.replace(/[\\/]dolphin$/, '-ppsspp');
T.click(T.q('#emulators [data-browse="ppsspp"]')); await T.until(() => copies().length);
T.check('a chosen folder sets PPSSPP up', copies().length === 1, T.q('#emulators').textContent);
T.key('Escape'); await T.wait(60);
try {
await T.select('#targetSel', 'ppsspp');
await T.until(() => /PPSSPP/.test(T.q('#mapTitle').textContent) && !busy);
T.equal('all 16 controls are listed', 16, rows.length);
T.check('a controller that isn\'t an Xbox one is device 10, its buttons 188 up; the key and the Xbox controller\'s input are shown too',
  T.cell('Cross', 0) === 'Button 2' && /Key Z/.test(T.cell('Cross', 3)) && /20-96/.test(T.cell('Cross', 3)), `${T.cell('Cross', 0)} / ${T.cell('Cross', 3)}`);
T.equal('a stick direction is read: up is 4003 for this sort of controller', 'Stick up', T.cell('Stick up', 0));
T.equal('a control with no input from it shows nothing', 'nothing', T.cell('Triangle', 0));

await T.show('joy1', 1); await T.open('Triangle'); T.click(T.q('#panels .btn[data-a="joy1:b3"]')); await T.idle();
T.equal('a button is saved by its place', 'Button 4', T.cell('Triangle', 0));
await T.show('kb', 1); await T.open('Start'); T.key('Enter'); await T.idle();
T.equal('a key is saved and read back', 'Key Enter', T.cell('Start', 0));
await T.show('mouse', 1); await T.open('R'); T.click(T.q('#panels [data-a="mouse:right"]')); await T.idle();
T.equal('a mouse button is saved', 'Mouse right button', T.cell('R', 0));

// The same controller, were it an Xbox one: the browser then says it is numbered the standard way
window.PAD.mapping = 'standard';
await T.show('joy1', 1); await T.until(() => T.cell('Cross', 0) === 'Button 1', 3000);
T.check('an Xbox controller is device 20, and its buttons are by what they are', T.cell('Cross', 0) === 'Button 1' && /10-189/.test(T.cell('Cross', 3)), `${T.cell('Cross', 0)} / ${T.cell('Cross', 3)}`);
T.equal('up on its stick is 4002', 'Stick up', T.cell('Stick up', 0));
await T.open('Circle'); T.click(T.q('#panels .btn[data-a="joy1:b2"]')); await T.idle();
T.equal('its button is saved by the part it plays', 'Button 3', T.cell('Circle', 0));
window.PAD.mapping = '';

T.check('the changes wait', /PPSSPP: 4 changes waiting/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="update"]')); await T.until(() => /PPSSPP is up to date/.test(T.q('#changes').textContent), 5000);
T.check('Update writes them, and the bar says PPSSPP is up to date', /PPSSPP is up to date: 4 settings saved/.test(T.toast()), T.toast());
} finally {
  window.PAD.mapping = '';
  // Forgotten again, for the tests after this one
  await T.select('#targetSel', '__manage'); await T.until(() => copies().length, 3000);
  if (copies().length) { T.click(copies()[0]); await T.until(() => !copies().length); }
  T.key('Escape'); await T.wait(60);
}
