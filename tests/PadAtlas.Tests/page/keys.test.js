// A controller that sends keys: a Steam Controller as PadAtlas reads it itself, while Steam's
// desktop layout turns its buttons into key presses. PadAtlas learns which key each button sends by
// seeing both at once, draws lines from the button to what its key drives, and pressing the button
// while choosing picks its key. The pretend Steam Controller stands in for PadAtlas's own reader.
const STEAM = { name: 'Steam Controller', vendor: '28de', product: '1142', direct: true, hat: null, axes: [0, 0],
  buttons: [...Array(16)].map(() => false) };
const mock = window.mockApi;
window.mockApi = (path, body) => path === 'input/direct' ? Promise.resolve({ pads: [STEAM] }) : mock(path, body);
// MAME's general controls wait for Update: what waits, and the change made last
const queued = () => Object.values(Object.values(state.pending)[0] || {});
const last = () => queued().sort((a, b) => a.at - b.at).at(-1);
await T.ready();
watchDirect();
const steam = () => devices.find(d => d.key === '28de:1142');
T.check('the Steam Controller is listed', await T.until(steam, 5000), devices.map(d => d.key).join(', '));
const id = steam().id;
if (!state.selected.has('28de:1142')) { T.click(T.q(`#deviceList [data-dev="${id}"]`)); await T.wait(100); }
T.check('and picked, with its panel drawn', !!T.q(`#panels .panel[data-dev="${id}"]`), T.q('#panels').innerHTML.slice(0, 300));

// Buttons held down, the keys that arrive meanwhile, then let go and time to pair them
const press = async (buttons, keys) => {
  for (const b of buttons) STEAM.buttons[b] = true;
  await T.wait(30); for (const k of keys) T.key(k);
  await T.wait(150); for (const b of buttons) STEAM.buttons[b] = false;
  await T.wait(450);
};
const sends = () => (data.devices['28de:1142'] || {}).keys || {};
await press([0], ['KeyA']);
T.equal('a button and a key at the same moment: the button sends that key', 'KeyA', sends().b0);
T.check('and it says so', /Steam Controller: A sends key A/.test(T.toast()), T.toast());
await press([1, 2], ['KeyS']);
T.check('two buttons with one key teach nothing', !sends().b1 && !sends().b2, JSON.stringify(sends()));
await press([1], []);
T.check('a button that sends no key teaches nothing', !sends().b1, JSON.stringify(sends()));
await press([0], ['KeyW']);
T.check('a button that now sends another key: the new one is kept', sends().b0 === 'KeyW', JSON.stringify(sends()));
await press([3], ['KeyW']);
T.check('and a key now sent by another button moves to it', sends().b3 === 'KeyW' && !sends().b0, JSON.stringify(sends()));
await press([0], ['KeyA']); await press([3], ['KeyY']);
T.check('back to A and Y', sends().b0 === 'KeyA' && sends().b3 === 'KeyY', JSON.stringify(sends()));

// The controls its keys drive
await T.player(2); await T.use(id);
const b1 = rows[T.row('Button 1')];
T.check('MAME\'s player 2 Button 1 is key A: the line starts at the Steam Controller\'s A', b1.srcs.includes(`${id}:b0`), JSON.stringify(b1.srcs));
T.check('and the list says which button and which key', /Steam Controller: Button 1 \(key A\)/.test(T.cell('Button 1', 0)), T.cell('Button 1', 0));
T.check('its button in the picture shows the key', /^A · /.test(T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent),
        T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent);
const card = () => T.q(`#panels .panel[data-dev="${id}"] .steamkeys`);
const line = name => [...card().querySelectorAll('li')].find(li => typeof name === 'string' ? li.querySelector('b').textContent === name : name.test(li.querySelector('b').textContent));
T.check('"Use this controller as Player 2" shows Button 1 already on its A, key A', card() && !card().hidden
        && /as Player 2: 1 of \d+ controls use its keys/.test(card().querySelector('summary').textContent)
        && line('Button 1').className === 'ok' && /A/.test(line('Button 1').querySelector('.kcap').textContent), card() && card().outerHTML.slice(0, 400));
T.check('and a button not learnt yet says so', /press it to learn its key/.test(line('Button 2').textContent), line('Button 2') && line('Button 2').textContent);
T.check('it is above the picture, so it is seen without scrolling', card().compareDocumentPosition(T.q(`#panels .panel[data-dev="${id}"] .board`)) & Node.DOCUMENT_POSITION_FOLLOWING, '');
T.click(card().querySelector('[data-steamplayer="3"]')); await T.wait(200);
T.check('its own player buttons choose the player, and switch the right-hand side too', state.player === 3
        && /as Player 3: /.test(card().querySelector('summary').textContent)
        && card().querySelector('[data-steamplayer="3"]').getAttribute('aria-pressed') === 'true',
        `player ${state.player}: ${card().querySelector('summary').textContent}`);
await T.player(2); await T.use(id);

// Choosing: its button picks the key it sends
await T.open('Button 2');
await press([3], []);
await T.idle();
T.check('pressing Y on it while choosing saves key Y', last() && last().token === 'P2_BUTTON2' && /KEYCODE_Y/.test(last().seq) && !/KEYCODE_S/.test(last().seq),
        JSON.stringify(last()));
T.check('and the list shows its button', /Steam Controller: Button 4 \(key Y\)/.test(T.cell('Button 2', 0)), T.cell('Button 2', 0));
const before = JSON.stringify(state.pending);
await T.open('Button 3');
await press([5], []);
T.check('a button whose key isn\'t known yet saves nothing and says why', JSON.stringify(state.pending) === before && /doesn't know which key/.test(T.toast()) && T.bar().open, T.toast());
T.key('Escape'); await T.wait(400);       // so this Esc isn't taken as sent by the next press


// Player 1 in one click: each control gets the key its button sends, in one MAME run
await press([9], ['Digit1']); await press([8], ['Escape']);
await T.player(1); await T.use(id);
T.check('Start is on Start, which already sends 1', line(/Start/).className === 'ok', line(/Start/).textContent);
T.check('Coin is on Back, which sends Esc: MAME keeps that for itself', line(/Coin/).className === 'bad' && /keeps for itself/.test(line(/Coin/).textContent), line(/Coin/).textContent);
T.check('Button 1 is on A, which sends A: it says what it is now and that player 2 uses A too',
        line('Button 1').className === 'change' && /now Left Ctrl/.test(line('Button 1').textContent) && /also drives/.test(line('Button 1').textContent), line('Button 1').textContent);
const use = card().querySelector('[data-usekeys]');
T.equal('the button says how many it will change', 'Use its keys for Player 1 (2 to change)', use.textContent);
const calls = CALLS.length;
T.click(use); await T.idle(); await T.wait(100);
T.check('both wait for Update, nothing is written yet', CALLS.length === calls && queued().filter(q => q.player === 1).length === 2, JSON.stringify(queued()));
T.check('afterwards nothing is left to change', use.disabled && use.textContent === 'Player 1 uses its keys' && line('Button 4').className === 'ok', use.textContent);
T.click(T.q('#changes [data-changes="update"]')); await T.idle(); await T.wait(100);
const batch = CALLS.slice(calls);
T.check('Update: one request to MAME for everything waiting', batch.length === 1 && batch[0].path === 'mame/writegeneral' && batch[0].writes.filter(w => /^P1_/.test(w.token)).length === 2,
        JSON.stringify(batch));
const w1 = batch[0] && batch[0].writes.find(w => w.token === 'P1_BUTTON1');
T.check('Button 1: key A in place of Left Ctrl, its controller and mouse kept', w1 && /KEYCODE_A/.test(w1.seq) && !/KEYCODE_LCONTROL/.test(w1.seq) && /JOYCODE_1_BUTTON1/.test(w1.seq),
        JSON.stringify(w1));
await T.wait(1000);         // learnt keys are saved once the presses stop
