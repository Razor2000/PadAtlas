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

// Linking it to player 2 fills player 2's controls with the keys its buttons send (MAME's arcade
// defaults: Button 4 is south, A; Button 2 is north, Y)
const seqOf = tok => padatlas.data.fields.find(f => f.token === tok).seq.standard;
await T.player(2); await T.use(id);
T.check('linking it to player 2 puts key A on Button 4 and key Y on Button 2, waiting for Update',
        /KEYCODE_A/.test(seqOf('P2_BUTTON4')) && /KEYCODE_Y/.test(seqOf('P2_BUTTON2')) && queued().some(q => q.token === 'P2_BUTTON4'), `${seqOf('P2_BUTTON4')} | ${seqOf('P2_BUTTON2')}`);
T.check('and takes key A off Button 1, where pressing A would also land', !/KEYCODE_A/.test(seqOf('P2_BUTTON1')), seqOf('P2_BUTTON1'));
T.check('buttons with no key learnt yet are left, and it says so', /Left as they were: .*Button 1/.test(T.toast()), T.toast());
const b4 = rows[T.row('Button 4')];
T.check('the line starts at the Steam Controller\'s A', b4.srcs.includes(`${id}:b0`), JSON.stringify(b4.srcs));
T.check('and the list says which button and which key', /Steam Controller: Button 1 \(key A\)/.test(T.cell('Button 4', 0)), T.cell('Button 4', 0));
T.check('its button in the picture shows the key', /^A · /.test(T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent),
        T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent);

// Choosing: its button picks the key it sends
await T.open('Button 2');
await press([3], []);
await T.idle();
T.check('pressing Y on it while choosing saves key Y, in place of the keyboard\'s', last() && last().token === 'P2_BUTTON2' && /KEYCODE_Y/.test(last().seq) && !/KEYCODE_S/.test(last().seq),
        JSON.stringify(last()));
T.check('and the list shows its button', /Steam Controller: Button 4 \(key Y\)/.test(T.cell('Button 2', 0)), T.cell('Button 2', 0));
const before = JSON.stringify(state.pending);
await T.open('Button 3');
await press([5], []);
T.check('a button whose key isn\'t known yet saves nothing and says why', JSON.stringify(state.pending) === before && /doesn't know which key/.test(T.toast()) && T.bar().open, T.toast());
T.key('Escape'); await T.wait(400);       // so this Esc isn't taken as sent by the next press

// Moving it to player 1: off player 2's controls, onto player 1's, a key MAME keeps for itself left out
await press([9], ['Digit1']); await press([8], ['Escape']);
await T.player(1); await T.use(id);
T.check('moving it to player 1 takes its keys off player 2', !/KEYCODE_A/.test(seqOf('P2_BUTTON4')) && !/KEYCODE_Y/.test(seqOf('P2_BUTTON2')), `${seqOf('P2_BUTTON4')} | ${seqOf('P2_BUTTON2')}`);
T.check('and puts them on player 1, without the controller it took player 1 from at the start: one controller for each player', /KEYCODE_A/.test(seqOf('P1_BUTTON4')) && !/JOYCODE_1_/.test(seqOf('P1_BUTTON4')), seqOf('P1_BUTTON4'));
T.check('Back sends Esc, which MAME keeps for itself: Coin is left as it was', !/KEYCODE_ESC/.test(seqOf('COIN1')) && /Coin 1/.test(T.toast()), `${seqOf('COIN1')} | ${T.toast()}`);
const calls = CALLS.length;
T.click(T.q('#changes [data-changes="update"]')); await T.idle(); await T.wait(100);
const batch = CALLS.slice(calls);
T.check('Update: one request to MAME for everything waiting', batch.length === 1 && batch[0].path === 'mame/writegeneral'
        && batch[0].writes.some(w => w.token === 'P1_BUTTON4' && /KEYCODE_A/.test(w.seq)), JSON.stringify(batch).slice(0, 300));
await T.wait(1000);         // learnt keys are saved once the presses stop
