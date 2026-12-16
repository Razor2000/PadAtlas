// MAME's general controls (answered by mame-mock.js): changing one control, the walk-through,
// the shared-input warning, analog controls and the mouse switch.
const last = () => CALLS[CALLS.length - 1], writes = () => CALLS.filter(c => c.path === 'mame/write').length;
await T.ready();
T.check('opens on the arcade stick for player 1', /arcade stick and buttons, player 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('fourteen controls: stick, eight buttons, start and coin', 14, rows.length);
T.equal('nothing is flagged as shared to begin with', 0, T.warnings().length);
T.check('the pretend controller is MAME\'s first joystick', !!T.q('#panels .btn[data-a="joy1:b0"]'), 'no button drawn for joy1');

await T.player(3); await T.tickAll();
T.equal('player 3 uses the keyboard', 'Key Right Ctrl', T.cell('Button 1', 0));

// one control: click it in the right-hand picture, press a key
T.click(T.q('#target #t-BUTTON1')); await T.wait(80);
T.equal('clicking a control in the picture opens the bar', 'Change: Button 1', T.bar().title);
T.check('the bar says what it is set to now', T.q('#modalNow').textContent === 'Now: Key Right Ctrl', T.q('#modalNow').textContent);
T.check('the control pulses', T.q('#target #t-BUTTON1').classList.contains('pick') && T.qa('#mapRows tr.pick').length === 1, 'no pick class');
T.check('there is no Skip for a single control', T.q('#pickSkip').hidden, 'Skip is showing');
T.key('KeyY'); await T.idle();
T.check('a key is saved through MAME for all games', last().path === 'mame/write' && last().token === 'P3_BUTTON1' && last().seqType === 'standard'
  && last().seq === 'KEYCODE_Y' && last().scope === 'all' && last().game === '', JSON.stringify(last()));
T.equal('the list shows the new key', 'Key Y', T.cell('Button 1', 0));
T.check('the bar closes', !T.bar().open && !document.body.classList.contains('picking'), 'still open');

// one control: click its row, click a button in the picture of the controller
// two controller buttons that none of this view's controls use, for any player, in what MAME reported
const taken = JSON.stringify(data.fields.filter(f => new RegExp(typeDef().show).test(generic(f.token))).map(f => f.seq.standard));
const [free, free2] = [...Array(16).keys()].reverse().filter(i => !new RegExp(`JOYCODE_1_BUTTON${i + 1}(?!\\d)`).test(taken));
T.check('the fixture leaves two controller buttons unused', free2 !== undefined, taken);
await T.open('Button 2');
T.click(T.q(`#panels .btn[data-a="joy1:b${free}"]`)); await T.idle();
T.equal('a clicked controller button is added, and the key is kept', `KEYCODE_RSHIFT OR JOYCODE_1_BUTTON${free + 1}`, last().seq);
T.equal('the list shows both', `Key Right Shift, Button ${free + 1}`, T.cell('Button 2', 0));

// pressing a real button does the same
await T.open('Button 4');
const n = writes(); await T.press(free2); await T.until(() => writes() > n, 3000); await T.idle();
T.check('a pressed controller button is saved', last().token === 'P3_BUTTON4' && last().seq === `JOYCODE_1_BUTTON${free2 + 1}`, JSON.stringify(last()));

// removing one device's input
await T.open('Button 2');
T.click(T.q('#modalRemoves [data-remove="kb"]')); await T.idle();
T.equal('Remove takes out only that device', `JOYCODE_1_BUTTON${free + 1}`, last().seq);

// the same input twice
await T.open('Button 3');
let before = writes();
T.key('KeyY'); await T.wait(120);
T.check('a key this player already uses is warned about', /Key Y already drives Button 1\./.test(T.bar().warn), T.bar().warn);
T.check('and nothing is saved', writes() === before && T.bar().open, 'a write was made');
T.key('ControlLeft'); await T.wait(120);
T.check('another player\'s key is warned about by name', /Key Left Ctrl already drives player 1's Button 1\./.test(T.bar().warn), T.bar().warn);
T.click(T.q('#pickAnyway')); await T.idle();
T.check('"Use it for both" saves it', writes() === before + 1 && /KEYCODE_LCONTROL/.test(last().seq), JSON.stringify(last()));
T.check('the shared input is marked in the list', T.warnings().some(w => /Key Left Ctrl is also player 1's Button 1/.test(w)), T.warnings().join(' | '));
await T.player(1);
T.check('and in the other player\'s list', T.warnings().some(w => /Key Left Ctrl is also player 3's Button 3/.test(w)), T.warnings().join(' | '));
await T.player(3);

// a control with several parts: each in turn
T.click(T.q('#target #t-STICK')); await T.wait(80);
T.equal('clicking the stick asks for its four directions', 'Player 3, 1 of 4: Up', T.bar().title);
T.check('with Skip and Stop', !T.q('#pickSkip').hidden && T.q('#modalCancel').textContent === 'Stop', 'buttons missing');
before = writes();
T.stick('up'); await T.wait(120);
T.check('a click on the top of the drawn stick is "stick up", which player 1 has', /Stick up already drives player 1's Up\./.test(T.bar().warn), T.bar().warn);
T.equal('a warned choice stays on the same control', 'Player 3, 1 of 4: Up', T.bar().title);
T.click(T.q('#pickSkip')); await T.wait(60);
T.equal('Skip moves on', 'Player 3, 2 of 4: Down', T.bar().title);
T.check('and clears the warning', T.bar().warn === '', T.bar().warn);
for (let i = 0; i < 3; i++) { T.click(T.q('#pickSkip')); await T.wait(40); }
T.check('skipping them all finishes with nothing saved', !T.bar().open && writes() === before && /Finished: 0 of 4 controls set\./.test(T.toast()), T.toast());

// every control for the player
T.click(T.q('#setAll')); await T.wait(80);
T.equal('"Set all controls" starts at the first', 'Player 3, 1 of 14: Up', T.bar().title);
T.key('KeyU'); await T.idle(); await T.wait(60);
T.check('a choice is saved and it moves to the next', last().token === 'P3_JOYSTICK_UP' && last().seq === 'KEYCODE_U' && T.bar().title === 'Player 3, 2 of 14: Down', T.bar().title + ' ' + JSON.stringify(last()));
T.click(T.q('#pickSkip')); await T.wait(60);
T.equal('Skip leaves one as it is', 'Player 3, 3 of 14: Left', T.bar().title);
T.equal('(it was not changed)', 'Key K', T.cell('Down', 0));
T.key('Escape'); await T.wait(60);
T.check('Esc stops', !T.bar().open && !document.body.classList.contains('picking'), 'still open');
T.equal('what was set stays set', 'Key U', T.cell('Up', 0));

// the wheel: analog controls take the stick or the mouse, not a key
await T.select('#typeSel', 'wheel'); await T.ready(); await T.player(1); await T.tickAll();
T.check('the wheel view shows pedals and steering', /steering wheel and pedals, player 1$/.test(T.q('#mapTitle').textContent) && rows.some(r => /analog axis$/.test(r.name)), T.q('#mapTitle').textContent);
// Left Ctrl is Button 1 and the pedal's "press", and the arrow keys steer the paddle and the dial: MAME's own sharing.
// The only mark is the one made above, between two buttons.
T.check('inputs MAME shares between kinds of control are not flagged', T.warnings().length === 1 && /Key Left Ctrl is also player 3's Button 3$/.test(T.warnings()[0]), T.warnings().join(' | '));
const axis = rows.find(r => /^Paddle.*analog axis$/.test(r.name)).name;
await T.open(axis); before = writes();
T.key('KeyU'); await T.idle();
T.check('a key is refused for an analog axis', writes() === before && /analog axis needs the stick or mouse movement/.test(T.toast()), T.toast());
await T.open(axis);
T.stick('left'); await T.idle();
T.check('a click on the side of the stick gives its left/right axis', writes() === before + 1 && last().token === 'P1_PADDLE' && /(^| OR )JOYCODE_1_XAXIS$/.test(last().seq), JSON.stringify(last()));

// the mouse switch
await T.select('#panels [data-mousemode]', 'gun'); await T.idle();
T.check('the mouse switch asks MAME to turn the light gun on', last().path === 'mame/mouse' && last().mode === 'gun' && last().game === '', JSON.stringify(last()));
T.equal('and shows the new setting', 'gun', T.q('#panels [data-mousemode]').value);
