// An emulator that keeps all a control's inputs in one pair of quotes, names the device in every input
// (KEY_A, JOY1_BUTTON1, MOUSE_LEFT_BUTTON) and gives player 2's controls keys that end in 2. The page
// talks to the real web host, which reads and writes Config\Supermodel.ini in a folder of the test's own.
// The pretend Supermodel isn't set up when the page opens: its folder is chosen on the Emulators page first
// (a browser has no folder picker on the computer the emulators are on, so the folder is typed)
await T.ready(); await T.select('#targetSel', '__manage');
const copies = () => T.qa('#emulators [data-forget="supermodel"]');
window.prompt = () => data.emulators.find(e => e.id === 'dolphin').path.replace(/[\\/]dolphin$/, '-supermodel');
T.click(T.q('#emulators [data-browse="supermodel"]')); await T.until(() => copies().length);
T.check('a chosen folder sets Supermodel up, its settings being in Config beside the program', copies().length === 1, T.q('#emulators').textContent);
T.key('Escape'); await T.wait(60);
try {
await T.select('#targetSel', 'supermodel');
await T.until(() => /Supermodel/.test(T.q('#mapTitle').textContent) && !busy);
T.check('Supermodel shows player 1\'s stick and buttons', /Supermodel.*port 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('all 10 controls are listed', 10, rows.length);
T.check('a key and a button in one quoted list are both shown', T.cell('Punch', 0) === 'Button 1' && /Key A/.test(T.cell('Punch', 3)), `${T.cell('Punch', 0)} / ${T.cell('Punch', 3)}`);
T.check('Supermodel\'s short name for a stick direction is read', T.cell('Stick up', 0) === 'Stick up' && /Up arrow/.test(T.cell('Stick up', 3)), `${T.cell('Stick up', 0)} / ${T.cell('Stick up', 3)}`);
T.equal('a d-pad direction is shown as the stick', 'Stick left', T.cell('Stick left', 0));
T.equal('Start is numbered for player 1 too', 'Button 9', T.cell('Start', 0));
T.equal('NONE is nothing', 'nothing', T.cell('Guard', 0));
T.equal('a control with no line shows nothing', 'nothing', T.cell('Escape', 0));
T.check('two keys held together are shown as they are written', /KEY_ALT\+KEY_S/.test(T.cell('Kick', 0) + T.cell('Kick', 3)), `${T.cell('Kick', 0)} / ${T.cell('Kick', 3)}`);

await T.show('joy1', 1); await T.open('Guard'); T.click(T.q('#panels .btn[data-a="joy1:b3"]')); await T.idle();
T.equal('a controller button replaces NONE', 'Button 4', T.cell('Guard', 0));
await T.open('Stick left'); T.stick('left'); await T.idle();
T.equal('a click on the drawn stick is saved', 'Stick left', T.cell('Stick left', 0));
await T.show('kb', 1); await T.open('Escape'); T.key('KeyQ'); await T.idle();
T.equal('a key is saved and read back', 'Key Q', T.cell('Escape', 0));
await T.show('mouse', 1); await T.open('Punch'); T.click(T.q('#panels [data-a="mouse:left"]')); await T.idle();
T.check('a mouse button joins the key and the controller button', T.cell('Punch', 0) === 'Mouse left button', T.cell('Punch', 0));

T.check('the changes wait', /Supermodel: 4 changes waiting/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="update"]')); await T.until(() => /Supermodel is up to date/.test(T.q('#changes').textContent), 5000);
T.check('Update writes them, and the bar says Supermodel is up to date', /Supermodel is up to date: 4 settings saved/.test(T.toast()), T.toast());
await T.show('joy1', 1);
T.check('and they read back the same', T.cell('Guard', 0) === 'Button 4' && T.cell('Punch', 0) === 'Button 1' && /Key A/.test(T.cell('Punch', 3)) && /Key Q/.test(T.cell('Escape', 3)),
  `${T.cell('Guard', 0)} / ${T.cell('Punch', 0)} / ${T.cell('Punch', 3)} / ${T.cell('Escape', 3)}`);

await T.show('kb', 2); await T.until(() => /port 2$/.test(T.q('#mapTitle').textContent) && rows.length === 10, 5000);
T.check('player 2 has its own lines, whose keys end in 2', T.cell('Punch', 0) === 'nothing' && /JOY2_BUTTON1/.test(T.cell('Punch', 3)) && /Key 2/.test(T.cell('Start', 0)), `${T.cell('Punch', 0)} / ${T.cell('Punch', 3)} / ${T.cell('Start', 0)}`);

await T.select('#typeSel', 'wheel'); await T.until(() => rows.length === 18 && !busy, 5000);
T.check('the wheel\'s controls are read without the comment after them', /Left arrow/.test(T.cell('Steer left', 0)), T.cell('Steer left', 0));
await T.select('#typeSel', 'gun'); await T.until(() => rows.length === 8 && !busy, 5000);
await T.show('mouse', 1);
T.check('the gun\'s trigger is the mouse button, by Supermodel\'s name for it', T.cell('Trigger', 0) === 'Mouse left button' && /Key A/.test(T.cell('Trigger', 3)), `${T.cell('Trigger', 0)} / ${T.cell('Trigger', 3)}`);
} finally {
  // Forgotten again, for the tests after this one
  await T.select('#targetSel', '__manage'); await T.until(() => copies().length, 3000);
  if (copies().length) { T.click(copies()[0]); await T.until(() => !copies().length); }
  T.key('Escape'); await T.wait(60);
}
