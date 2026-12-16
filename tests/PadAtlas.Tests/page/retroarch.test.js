// An emulator that keeps a line for each kind of device in a file with no sections. The page talks
// to the real web host, which reads and writes retroarch.cfg in a folder of the test's own.
// The page opens on the first emulator that is set up (Dolphin), so that is waited for before changing
await T.ready(); await T.select('#targetSel', 'retroarch');
await T.until(() => /RetroArch/.test(T.q('#mapTitle').textContent) && !busy); await T.tickAll();
T.check('RetroArch shows port 1 of a RetroPad', /RetroArch.*port 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('all 24 controls are listed', 24, rows.length);
T.equal('a key and a button on one control are both shown', 'Button 2, Key X', T.cell('A (right)', 0).split(', ').sort().join(', '));
T.equal('a hat direction is shown as the stick', 'Stick up', T.cell('D-pad up', 0));
T.equal('a control with no line shows nothing', 'nothing', T.cell('B (bottom)', 0));

await T.open('B (bottom)'); T.key('KeyS'); await T.idle();
T.equal('a key is saved and read back', 'Key S', T.cell('B (bottom)', 0));
await T.open('B (bottom)'); T.click(T.q('#panels .btn[data-a="joy1:b3"]')); await T.idle();
T.equal('a controller button goes on its own line beside the key', 'Button 4, Key S', T.cell('B (bottom)', 0).split(', ').sort().join(', '));

await T.open('Left stick left'); T.stick('left'); await T.idle();
T.equal('a click on the drawn stick is saved as an axis', 'Stick left', T.cell('Left stick left', 0));

await T.open('Y (left)'); T.click(T.q('#panels [data-a="mouse:left"]')); await T.idle();
T.check('the mouse is refused, with a reason', /mouse can't be mapped in RetroArch/.test(T.toast()) && T.cell('Y (left)', 0) === 'nothing', T.toast());

await T.open('Y (left)'); T.key('KeyX'); await T.wait(120);
T.check('the same key for a second control is warned about', /Key X already drives A \(right\)\./.test(T.bar().warn), T.bar().warn);
T.key('Escape'); await T.wait(60);
T.equal('and Esc leaves it alone', 'nothing', T.cell('Y (left)', 0));

await T.player(2); await T.until(() => /port 2$/.test(T.q('#mapTitle').textContent) && rows.length === 24, 5000); await T.tickAll();
T.equal('player 2 has its own lines', 'Key L', T.cell('A (right)', 0));
