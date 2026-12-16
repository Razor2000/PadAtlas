// An emulator that keeps a line for each kind of device in a file with no sections. The page talks
// to the real web host, which reads and writes retroarch.cfg in a folder of the test's own.
// The page opens on the first emulator that is set up (Dolphin), so that is waited for before changing
await T.ready(); await T.select('#targetSel', 'retroarch');
await T.until(() => /RetroArch/.test(T.q('#mapTitle').textContent) && !busy);
T.check('RetroArch shows port 1 of a RetroPad', /RetroArch.*port 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('all 24 controls are listed', 24, rows.length);
T.check('a key and a button on one control are both shown: the controller\'s button, and the key under other inputs', T.cell('A (right)', 0) === 'Button 2' && /Key X/.test(T.cell('A (right)', 3)), `${T.cell('A (right)', 0)} / ${T.cell('A (right)', 3)}`);
T.equal('a hat direction is shown as the stick', 'Stick up', T.cell('D-pad up', 0));
T.equal('a control with no line shows nothing', 'nothing', T.cell('B (bottom)', 0));

await T.show('kb', 1); await T.open('B (bottom)'); T.key('KeyS'); await T.idle();
T.equal('a key is saved and read back', 'Key S', T.cell('B (bottom)', 0));
await T.show('joy1', 1); await T.open('B (bottom)'); T.click(T.q('#panels .btn[data-a="joy1:b3"]')); await T.idle();
T.check('a controller button goes on its own line beside the key', T.cell('B (bottom)', 0) === 'Button 4' && /Key S/.test(T.cell('B (bottom)', 3)), `${T.cell('B (bottom)', 0)} / ${T.cell('B (bottom)', 3)}`);

await T.open('Left stick left'); T.stick('left'); await T.idle();
T.equal('a click on the drawn stick is saved as an axis', 'Stick left', T.cell('Left stick left', 0));

await T.show('mouse', 1); await T.open('Y (left)'); T.click(T.q('#panels [data-a="mouse:left"]')); await T.idle();
T.check('the mouse is refused, with a reason', /mouse can't be mapped in RetroArch/.test(T.toast()) && T.cell('Y (left)', 0) === 'nothing', T.toast());

await T.show('kb', 1); await T.open('Y (left)'); T.key('KeyX'); await T.wait(120);
T.check('the same key for a second control is warned about', /Key X already drives A \(right\)\./.test(T.bar().warn), T.bar().warn);
T.key('Escape'); await T.wait(60);
T.equal('and Esc leaves it alone', 'nothing', T.cell('Y (left)', 0));


// Nothing above is written until Update (the file is checked afterwards): then all of it in one go
T.check('the changes wait', /RetroArch: \d+ changes waiting/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="update"]')); await T.until(() => /RetroArch is up to date/.test(T.q('#changes').textContent), 5000);
T.check('Update writes them all, and the bar says RetroArch is up to date', /RetroArch is up to date: \d+ settings saved/.test(T.toast()) && T.cell('B (bottom)', 0) === 'Key S' && /Button 4/.test(T.cell('B (bottom)', 3)), T.toast());
await T.show('kb', 2); await T.until(() => /port 2$/.test(T.q('#mapTitle').textContent) && rows.length === 24, 5000);
T.equal('player 2 has its own lines', 'Key L', T.cell('A (right)', 0));

// Moving the controller to player 2, on the players screen: RetroArch keeps a profile for each controller, so it only
// becomes port 2's controller (input_player2_joypad_index), waiting for Update
await T.link('1234:5678', 2);
T.check('the controller moved to player 2 becomes port 2\'s controller, waiting', /is Player 2's controller in RetroArch/.test(T.toast())
        && /Player 2: Controller/.test(T.q('#changes').textContent), `${T.toast()} | ${T.q('#changes').textContent}`);
T.click(T.q('#changes [data-changes="review"]')); await T.wait(60);
T.check('Review says which controller', /Player 2 Controller: nothing → controller 1/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="discard"]')); await T.wait(60);

// Switching emulator with changes waiting asks first: no stays, yes drops them and reads the other
await T.show('kb', 2); await T.open('Select'); T.key('KeyQ'); await T.idle();
window.confirm = () => false;
await T.select('#targetSel', 'dolphin'); await T.wait(150);
T.check('switching emulator with a change waiting asks, and No stays on RetroArch with it waiting', state.target === 'retroarch' && T.q('#targetSel').value === 'retroarch'
        && /RetroArch: 1 change waiting/.test(T.q('#changes').textContent), `${state.target} | ${T.q('#changes').textContent}`);
let asked = '';
window.confirm = text => { asked = text; return true; };
await T.select('#targetSel', 'dolphin'); await T.until(() => /Dolphin/.test(T.q('#mapTitle').textContent) && !busy, 5000);
T.check('Yes drops it and shows Dolphin as it is', /1 change to RetroArch is waiting for Update\. Switch anyway\?/.test(asked) && state.target === 'dolphin' && !T.q('#changes').classList.contains('waiting'), asked);
await T.select('#targetSel', 'retroarch'); await T.until(() => /RetroArch/.test(T.q('#mapTitle').textContent) && !busy, 5000);
T.equal('and nothing waits for RetroArch either', 'nothing', T.cell('Select', 0));
