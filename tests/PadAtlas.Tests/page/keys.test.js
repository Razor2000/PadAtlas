// A controller that sends keys: a Steam Controller as PadAtlas reads it itself, while Steam's
// desktop layout turns its buttons into key presses. PadAtlas learns which key each button sends by
// seeing both at once, draws lines from the button to what its key drives, and pressing the button
// while choosing picks its key. The pretend Steam Controller stands in for PadAtlas's own reader.
const STEAM = { name: 'Steam Controller', vendor: '28de', product: '1142', direct: true, hat: null, axes: [0, 0],
  buttons: [...Array(16)].map(() => false) };
const mock = window.mockApi;
// xbox: whether it is taken over and shown to Windows as an Xbox controller (VirtualPad.cs). The
// pretend Steam is running, so choosing it waits for Steam to close.
let XBOX = 'nodriver';
window.mockApi = (path, body) => path === 'input/direct' ? Promise.resolve({ pads: XBOX === 'on' ? [] : [STEAM], xbox: XBOX })
  : path === 'input/xbox' ? Promise.resolve({ xbox: XBOX = body.on ? 'steam' : 'off' }) : mock(path, body);
// MAME's general controls wait for Update: what waits, and the change made last
const queued = () => Object.values(Object.values(state.pending)[0] || {});
const last = () => queued().sort((a, b) => a.at - b.at).at(-1);
await T.ready();
watchDirect();
const steam = () => devices.find(d => d.key === '28de:1142');
T.check('the Steam Controller is listed', await T.until(steam, 5000), devices.map(d => d.key).join(', '));
// The offer to take it over and show it as an Xbox controller, in a bar on the players screen
const bar = () => T.q('#xboxBar'), barButton = () => bar().querySelector('button');
const barIs = async what => T.until(() => bar().dataset.what === what, 3000);
let opened = '';
const open = window.open; window.open = url => { opened = url; return null; };
T.check('without the driver, the bar says the driver is needed and its button opens the driver\'s page', await barIs('noDriver') && !bar().hidden && /ViGEmBus driver is installed/.test(bar().textContent) && barButton().textContent === 'Get the driver' && (T.click(barButton()), /^https:\/\/github\.com\/nefarius\/ViGEmBus\//.test(opened)) && bar().dataset.what === 'noDriver', opened + bar().outerHTML);
window.open = open;
XBOX = 'off';
T.check('with it, the bar offers to use it as an Xbox controller', await barIs('offer') && barButton().textContent === 'Use as an Xbox controller', bar().outerHTML);
T.click(barButton());
T.check('with Steam running, choosing it asks for Steam to be closed, and can be cancelled', await barIs('steam') && /Close Steam to switch/.test(bar().textContent) && barButton().textContent === 'Cancel', bar().outerHTML);
XBOX = 'on';
T.check('once Steam has gone it is an Xbox controller: its own entry goes, and the bar gives it back', await barIs('on') && barButton().textContent === 'Give it back' && await T.until(() => !steam(), 3000), bar().outerHTML);
T.click(barButton());
T.check('given back, it is listed again and the offer returns', await barIs('offer') && await T.until(steam, 5000), bar().outerHTML);
const id = steam().id;
await T.show(id, 1);
T.check('and its own page draws it', !!T.q(`#panels .panel[data-dev="${id}"]`), T.q('#panels').innerHTML.slice(0, 300));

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

// Picking player 2 for it on the players screen fills player 2's controls with the keys its buttons send (MAME's arcade
// defaults: Button 4 is south, A; Button 2 is north, Y)
const seqOf = tok => padatlas.data.fields.find(f => f.token === tok).seq.standard;
await T.link('28de:1142', 2);
// Some of the buttons player 2's controls would use have no key learnt yet, so they are asked for first
const learnRow = name => { const li = T.qa('#learnList li').find(x => x.querySelector('b').textContent === name); return li ? li.querySelector('span').textContent : '(not listed)'; };
T.check('linking it opens a box that asks for the keys its buttons send', T.q('#learn').open && /Which keys does Steam Controller send/.test(T.q('#learnTitle').textContent), T.q('#learn').outerHTML.slice(0, 200));
T.check('it lists the buttons the arcade controls use: the ones learnt with their key, the rest to press', /key A$/.test(learnRow('A')) && /key Y$/.test(learnRow('Y')) && learnRow('X') === 'press it'
        && learnRow('stick up') === 'press it' && learnRow('Steam') === '(not listed)' && /^2 of \d+ learnt/.test(T.q('#learnCount').textContent), T.q('#learnList').textContent + ' | ' + T.q('#learnCount').textContent);
T.check('and nothing is filled while it is open', !queued().some(q => q.token === 'P2_BUTTON4'), JSON.stringify(queued().slice(0, 2)));
await press([4], ['KeyL']); await T.wait(200);
T.check('a button pressed while it is open shows its key there', /key L$/.test(learnRow('LB')) && sends().b4 === 'KeyL', learnRow('LB'));
T.q('#learn').dispatchEvent(new Event('cancel', { cancelable: true })); await T.wait(40);
T.check('Esc doesn\'t close it, as a button may send Esc', T.q('#learn').open, 'the box closed');
T.click(T.q('#learnDone')); await T.wait(300);
T.check('Done closes it, and the controller is filled with what was learnt', !T.q('#learn').open, 'the box is still open');
const linkToast = T.toast();
await T.show(id, 2);
T.check('linking it to player 2 puts key A on Button 1 and key Y on Button 4, waiting for Update',
        /KEYCODE_A/.test(seqOf('P2_BUTTON1')) && /KEYCODE_Y/.test(seqOf('P2_BUTTON4')) && queued().some(q => q.token === 'P2_BUTTON4'), `${seqOf('P2_BUTTON1')} | ${seqOf('P2_BUTTON4')}`);
T.check('key A, which Button 1 already had from the keyboard, is there once', seqOf('P2_BUTTON1').match(/KEYCODE_A\b/g).length === 1, seqOf('P2_BUTTON1'));
T.check('buttons with no key learnt yet are left, and it says so', /Left as they were: .*Button 2/.test(linkToast), linkToast);
const b4 = rows[T.row('Button 4')];
T.check('the line starts at the Steam Controller\'s Y', b4.srcs.includes(`${id}:b3`), JSON.stringify(b4.srcs));
T.check('and the list says which button and which key', /Steam Controller: Button 4 \(key Y\)/.test(T.cell('Button 4', 0)), T.cell('Button 4', 0));
T.check('its page has a button that opens the box again', T.q(`#panels [data-learn="${id}"]`) && !T.q(`#panels [data-learn="${id}"]`).hidden, 'no "Learn its keys" button');
T.check('its button in the picture shows the key', /^A · /.test(T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent),
        T.q(`#panels .panel[data-dev="${id}"] .ctl[data-id="0"] .tag`).textContent);

// Choosing: its button picks the key it sends
await T.open('Button 4');
await press([3], []);
await T.idle();
T.check('pressing Y on it while choosing saves key Y, in place of the keyboard\'s', last() && last().token === 'P2_BUTTON4' && /KEYCODE_Y/.test(last().seq) && !/KEYCODE_W/.test(last().seq),
        JSON.stringify(last()));
T.check('and the list shows its button', /Steam Controller: Button 4 \(key Y\)/.test(T.cell('Button 4', 0)), T.cell('Button 4', 0));
const before = JSON.stringify(state.pending);
await T.open('Button 3');
await press([5], []);
T.check('a button whose key isn\'t known yet saves nothing and says why', JSON.stringify(state.pending) === before && /doesn't know which key/.test(T.toast()) && T.bar().open, T.toast());
T.key('Escape'); await T.wait(400);       // so this Esc isn't taken as sent by the next press

// Moving it to player 1: off player 2's controls, onto player 1's, a key MAME keeps for itself left out
await press([9], ['Digit1']); await press([8], ['Escape']);
await T.link('28de:1142', 1);
T.check('linking it again asks again, as buttons are still unknown; Back says the emulator keeps Esc', T.q('#learn').open && /key Esc.*keeps for itself/i.test(learnRow('Back')) && /key 1$/.test(learnRow('Start')), T.q('#learnList').textContent);
T.click(T.q('#learnDone')); await T.wait(300);
T.check('moving it to player 1 takes its keys off player 2', !/KEYCODE_A/.test(seqOf('P2_BUTTON1')) && !/KEYCODE_Y/.test(seqOf('P2_BUTTON4')) && !/KEYCODE_Y/.test(seqOf('P2_BUTTON2')), `${seqOf('P2_BUTTON1')} | ${seqOf('P2_BUTTON4')} | ${seqOf('P2_BUTTON2')}`);
T.check('and puts them on player 1, without the controller it took player 1 from at the start: one controller for each player', /KEYCODE_A/.test(seqOf('P1_BUTTON1')) && !/JOYCODE_1_/.test(seqOf('P1_BUTTON1')), seqOf('P1_BUTTON1'));
T.check('Back sends Esc, which MAME keeps for itself: Coin is left as it was', !/KEYCODE_ESC/.test(seqOf('COIN1')) && /Coin 1/.test(T.toast()), `${seqOf('COIN1')} | ${T.toast()}`);
const calls = CALLS.length;
T.click(T.q('#changes [data-changes="update"]')); await T.idle(); await T.wait(100);
const batch = CALLS.slice(calls);
T.check('Update: one request to MAME for everything waiting', batch.length === 1 && batch[0].path === 'mame/writegeneral'
        && batch[0].writes.some(w => w.token === 'P1_BUTTON1' && /KEYCODE_A/.test(w.seq)), JSON.stringify(batch).slice(0, 300));
await T.wait(1000);         // learnt keys are saved once the presses stop

// One controller, shown once: taken over, the Steam Controller isn't in the list, and the players'
// cards don't show it as a controller that isn't connected (it stays linked for when it is given back)
XBOX = 'on';
await T.until(() => !steam(), 5000); await T.wait(1800); await T.ready();       // MAME is read again at the switch
if (!document.body.classList.contains('home')) { T.click(T.q('#toPlayers')); await T.wait(200); }
T.check('taken over, the Steam Controller is still linked but not shown as not connected',
  Object.values(state.players).some(l => l.includes('28de:1142')) && !T.q('#homePlayers li[data-key="28de:1142"]'), T.q('#homePlayers').textContent.replace(/\s+/g, ' ').slice(0, 200));
XBOX = 'off';
T.check('given back, it is on its player\'s card again', await T.until(() => T.q('#homePlayers li[data-key="28de:1142"]'), 5000), T.q('#homePlayers').textContent.replace(/\s+/g, ' ').slice(0, 200));

// The keys it sends are the keyboard's too. Taken off its player and put on no other, they stay as
// that player's keys: clearing them took a player's own arrow keys away with the controller.
await T.until(steam, 5000); await T.wait(1800); await T.ready();
const onNow = +Object.keys(state.players).find(n => state.players[n].includes('28de:1142'));
const keysOf = n => padatlas.data.fields.filter(f => new RegExp(`^P${n}_`).test(f.token)).map(f => f.seq.standard).join(' ').match(/KEYCODE_\w+/g) || [];
const hadKeys = keysOf(onNow).join();
await T.link('28de:1142', 0);
T.check('taking a key-sending controller off its player leaves that player\'s keys', hadKeys.length > 0 && keysOf(onNow).join() === hadKeys && !Object.values(state.players).some(l => l.includes('28de:1142')), `${onNow}: ${keysOf(onNow).join()}`);
