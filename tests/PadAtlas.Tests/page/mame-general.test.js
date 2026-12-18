// MAME's general controls (answered by mame-mock.js), on a device's own page: changing one control,
// the walk-through, the shared-input warning, analog controls and the mouse switch.
// MAME's general controls wait for Update: the change made last, and how many have been made
const queued = () => Object.values(Object.values(state.pending)[0] || {});
const last = () => queued().sort((a, b) => a.at - b.at).at(-1) || {}, writes = () => Math.max(0, ...queued().map(q => q.at));
const sent = () => CALLS.filter(c => /^mame\/write/.test(c.path)).length;
await T.ready();
T.check('opens on the arcade stick for player 1', /arcade stick and buttons, player 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.equal('fourteen controls: stick, eight buttons, start and coin', 14, rows.length);
T.equal('nothing is flagged as shared to begin with', 0, T.warnings().length);
T.check('the pretend controller is MAME\'s first joystick', !!T.q('#panels .btn[data-a="joy1:b0"]'), 'no button drawn for joy1');

T.check('the page is the controller\'s own, for player 1: both are named in the header and neither can be changed here',
        /Player 1/.test(T.q('#who').textContent) && /Picade/.test(T.q('#who').textContent) && T.qa('#panels .panel').length === 1 && !T.q('#players') && !T.q('#deviceList'), T.q('#who').textContent);

// The keyboard's own page, for player 3
await T.show('kb', 3);
T.check('opening the keyboard for player 3 shows the keyboard alone, and player 3\'s controls', /^Keyboard → MAME.*player 3$/.test(T.q('#mapTitle').textContent)
        && T.qa('#panels .panel').length === 1 && !T.q('#panels .btn') && /Player 3/.test(T.q('#who').textContent) && sent() === 0 && queued().length === 0, T.q('#mapTitle').textContent);
T.equal('player 3 uses the keyboard', 'Key Right Ctrl', T.cell('Button 1', 0));

// one control: click it in the right-hand picture, press a key
T.click(T.q('#target #t-BUTTON1')); await T.wait(80);
T.equal('clicking a control in the picture opens the bar', 'Change: Button 1', T.bar().title);
T.check('the bar says what it is set to now', T.q('#modalNow').textContent === 'Now: Key Right Ctrl', T.q('#modalNow').textContent);
T.check('the control pulses', T.q('#target #t-BUTTON1').classList.contains('pick') && T.qa('#mapRows tr.pick').length === 1, 'no pick class');
T.check('there is no Skip for a single control', T.q('#pickSkip').hidden, 'Skip is showing');
T.key('KeyY'); await T.idle();
T.check('a key waits for Update, for all games', last().token === 'P3_BUTTON1' && last().seqType === 'standard' && sent() === 0
  && last().seq === 'KEYCODE_Y' && /^KEYCODE_RCONTROL/.test(last().was), JSON.stringify(last()));
T.check('and the bar says so', /MAME: 1 change waiting\. Player 3: Button 1\./.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.equal('the list shows the new key', 'Key Y', T.cell('Button 1', 0));
T.check('the bar closes', !T.bar().open && !document.body.classList.contains('picking'), 'still open');

// one control: on the controller's page, click its row, click a button in the picture of the controller
// two controller buttons that none of this view's controls use, for any player, in what MAME reported
const taken = JSON.stringify(data.fields.filter(f => new RegExp(typeDef().show).test(generic(f.token))).map(f => f.seq.standard));
const [free, free2] = [...Array(16).keys()].reverse().filter(i => !new RegExp(`JOYCODE_1_BUTTON${i + 1}(?!\\d)`).test(taken));
T.check('the fixture leaves two controller buttons unused', free2 !== undefined, taken);
await T.show('joy1', 3); await T.open('Button 2');
T.click(T.q(`#panels .btn[data-a="joy1:b${free}"]`)); await T.idle();
T.equal('a clicked controller button is added, and the key is kept', `KEYCODE_RSHIFT OR JOYCODE_1_BUTTON${free + 1}`, last().seq);
T.equal('and it is kept with the controller, for Button 2\'s role (north), so the next fill uses it', `b${free}`, (state.roles['1234:5678'] || {}).north);
T.check('the list shows its button, and the key under other inputs', T.cell('Button 2', 0) === `Button ${free + 1}` && /Key Right Shift/.test(T.cell('Button 2', 3)), `${T.cell('Button 2', 0)} / ${T.cell('Button 2', 3)}`);

// pressing a real button does the same
await T.open('Button 4');
const n = writes(); await T.press(free2); await T.until(() => writes() > n, 3000); await T.idle();
T.check('a pressed controller button is saved', last().token === 'P3_BUTTON4' && last().seq === `JOYCODE_1_BUTTON${free2 + 1}`, JSON.stringify(last()));

// removing one device's input, on that device's page
await T.show('kb', 3); await T.open('Button 2');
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
await T.show('kb', 1);
T.check('and in the other player\'s list', T.warnings().some(w => /Key Left Ctrl is also player 3's Button 3/.test(w)), T.warnings().join(' | '));
await T.show('joy1', 3);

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

// every control for the player, from the keyboard's page
await T.show('kb', 3); T.click(T.q('#setAll')); await T.wait(80);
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
await T.select('#typeSel', 'wheel'); await T.ready(); await T.show('kb', 1);
T.check('the wheel view shows pedals and steering', /steering wheel and pedals, player 1$/.test(T.q('#mapTitle').textContent) && rows.some(r => /analog axis$/.test(r.name)), T.q('#mapTitle').textContent);
// Left Ctrl is Button 1 and the pedal's "press", and the arrow keys steer the paddle and the dial: MAME's own sharing.
// The only mark is the one made above, between two buttons.
T.check('inputs MAME shares between kinds of control are not flagged', T.warnings().length === 1 && /Key Left Ctrl is also player 3's Button 3$/.test(T.warnings()[0]), T.warnings().join(' | '));
const axis = rows.find(r => /^Paddle.*analog axis$/.test(r.name)).name;
await T.open(axis); before = writes();
T.key('KeyU'); await T.idle();
T.check('a key is refused for an analog axis', writes() === before && /analog axis needs the stick, a trigger or mouse movement/.test(T.toast()), T.toast());
await T.show('joy1', 1); await T.open(axis);
T.stick('up'); await T.idle();
T.check('a click on the top of the stick gives its up/down axis, the mouse kept', writes() > before && last().token === 'P1_PADDLE' && last().seq === 'MOUSECODE_1_XAXIS OR JOYCODE_1_YAXIS', JSON.stringify(last()));

// the mouse switch
await T.show('mouse', 1);
await T.select('#panels [data-mousemode]', 'gun'); await T.idle();
const call = CALLS[CALLS.length - 1];
T.check('the mouse switch asks MAME to turn the light gun on', call.path === 'mame/mouse' && call.mode === 'gun' && call.game === '', JSON.stringify(call));
T.equal('and shows the new setting', 'gun', T.q('#panels [data-mousemode]').value);

// Update: everything waiting is written in one MAME run
const waitingNow = queued().length, calls = CALLS.length;
T.check('several changes are waiting, none written yet', waitingNow >= 5 && sent() === 0 && new RegExp(`MAME: ${waitingNow} changes waiting\\.`).test(T.q('#changes').textContent),
        `${waitingNow} waiting, ${sent()} sent: ${T.q('#changes').textContent}`);
T.click(T.q('#changes [data-changes="review"]')); await T.wait(60);
T.check('Review lists each one with what it was and what it will be', T.qa('#changes li').length === waitingNow
        && T.qa('#changes li').some(li => /^Player 3 Button 1: Key Right Ctrl, light gun 3 \(not connected\) → Key Y$/.test(li.textContent)), T.qa('#changes li').map(li => li.textContent).join(' | '));
T.click(T.q('#changes [data-changes="update"]')); await T.idle(); await T.wait(60);
const batch = CALLS.slice(calls).filter(c => /^mame\/write/.test(c.path));
T.check('Update writes them all in one MAME run', batch.length === 1 && batch[0].path === 'mame/writegeneral' && batch[0].writes.length === waitingNow
        && batch[0].writes.some(w => w.token === 'P3_BUTTON1' && w.seq === 'KEYCODE_Y'), JSON.stringify(batch).slice(0, 300));
T.check('then nothing waits and the bar says MAME is up to date', queued().length === 0 && /MAME is up to date\./.test(T.q('#changes').textContent), T.q('#changes').textContent);

// A controller that isn't connected is no change made outside: MAME can't say what its inputs were
// (it reads them as unknown), so what PadAtlas wrote for one MAME doesn't list is left out
const kept = Object.keys(state.written)[0], wroteB1 = state.written[kept]['P3_BUTTON1 standard'];
state.written[kept]['P3_BUTTON1 standard'] = wroteB1 + ' OR JOYCODE_5_BUTTON1';
await T.select('#typeSel', 'arcade'); await T.ready(); await T.wait(60);
T.check('an input of a controller that is not connected is not called a change made outside', /MAME is up to date\./.test(T.q('#changes').textContent), T.q('#changes').textContent);
state.written[kept]['P3_BUTTON1 standard'] = wroteB1;

// A change made in MAME itself is noticed: here, what PadAtlas wrote no longer matches what MAME has
const folder = Object.keys(state.written)[0];
state.written[folder]['P3_BUTTON1 standard'] = 'KEYCODE_Z';
await T.select('#typeSel', 'arcade'); await T.ready(); await T.wait(60);
T.check('MAME\'s settings changed outside PadAtlas are pointed out', /changed outside PadAtlas for 1 controls/.test(T.q('#changes').textContent)
        && /Button 1: Key Y \(yours: Key Z\)/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="putback"]')); await T.wait(60);
T.check('"Put my setup back" makes it a change waiting for Update', last().token === 'P3_BUTTON1' && last().seq === 'KEYCODE_Z'
        && /MAME: 1 change waiting/.test(T.q('#changes').textContent), T.q('#changes').textContent);
T.click(T.q('#changes [data-changes="discard"]')); await T.wait(60);
const p3b1 = () => padatlas.data.fields.find(f => f.token === 'P3_BUTTON1').seq.standard;
T.check('Discard puts it back as it is in MAME', queued().length === 0 && p3b1() === 'KEYCODE_Y' && !/waiting/.test(T.q('#changes').textContent), p3b1());
