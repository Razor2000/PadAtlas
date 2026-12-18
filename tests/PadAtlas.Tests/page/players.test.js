// The players screen: which device each player plays with. A controller belongs to one player, the
// keyboard can be shared; a device is linked by dragging it onto a player or by its list of players,
// and a device opens its own page, for the player it is linked to.
await T.ready();
const PAD_KEY = '1234:5678';
const home = () => T.q('#home').offsetParent !== null && T.q('#wrap').offsetParent === null;
const sel = key => T.q(`#homeDevices select[data-link="${key}"]`);
const pick = async (key, n) => { const s = sel(key); s.value = String(n || ''); s.dispatchEvent(new Event('change', { bubbles: true })); await T.wait(80); };
const picked = key => sel(key).selectedOptions[0].textContent;
// Drags what matches from onto to, as the page sees a drag
const drag = async (from, to) => { const dt = new DataTransfer();
  from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); await T.wait(80); };
const card = n => T.q(`#homePlayers [data-drop="${n}"]`);
const names = n => [...card(n).querySelectorAll('li')].map(li => li.textContent.replace('×', '').trim());

T.click(T.q('#toPlayers')); await T.wait(100);
T.check('"← Players" opens the players screen in place of the device\'s page', home(), `home ${T.q('#home').offsetParent !== null}, wrap ${T.q('#wrap').offsetParent !== null}`);
T.check('the emulator everything is for is chosen in the header, beside the name', T.q('header').contains(T.q('#targetSel')) && T.q('#targetSel').offsetParent !== null && T.q('#typeSel').offsetParent !== null
        && T.q('header h1').nextElementSibling.contains(T.q('#targetSel')) && !T.q('#who').offsetParent, T.q('header').textContent);
T.check('the header has the name, the emulator and a menu, and asks for nothing', !T.q('#status') && !T.q('header input[type=checkbox]') && T.q('#menu').hidden && T.q('#menu').contains(T.q('#themeSel')) && T.q('#menu').contains(T.q('#manageToggle')),
        T.q('header').innerHTML.slice(0, 300));
T.check('the controller is on player 1, and its list says so', picked(PAD_KEY) === 'Player 1' && /Picade/.test(names(1).join()), names(1).join());
T.equal('one player for each MAME lists controls for', 4, T.qa('#homePlayers .pcard').length);
T.check('the keyboard isn\'t in the list of devices: each player has their own keys', !T.q('#homeDevices [data-key="kb"]') && !!card(1).querySelector('li.keys'), T.q('#homeDevices').textContent.slice(0, 160));
T.check('a solid line joins the controller to player 1, which it drives all of', !!T.q(`#homeLines path[data-key="${PAD_KEY}"]:not(.part):not(.kbm)`) && /all controls/.test(card(1).querySelector(`li[data-key="${PAD_KEY}"]`).textContent), T.q('#homeLines').innerHTML.slice(0, 300));
T.check('the keys have no lines', T.qa('#homeLines path[data-key="kb"]').length === 0, T.qa('#homeLines path').length);

await pick(PAD_KEY, 2);
T.check('picking Player 2 in its list moves it to player 2', state.players[2].includes(PAD_KEY) && !state.players[1].includes(PAD_KEY)
        && /Picade/.test(names(2).join()) && !/Picade/.test(names(1).join()), JSON.stringify(state.players));
T.check('and its list keeps the focus', document.activeElement === sel(PAD_KEY), document.activeElement && document.activeElement.outerHTML);
const seqOf = tok => padatlas.data.fields.find(f => f.token === tok).seq.standard;
T.check('player 2\'s controls are filled from its buttons, waiting for Update', /JOYCODE_1_BUTTON1/.test(seqOf('P2_BUTTON1')) && !/JOYCODE_1_/.test(seqOf('P1_BUTTON1'))
        && /Picade.* fills Player 2: \d+ controls waiting for Update/.test(T.toast()) && /changes waiting/.test(T.q('#changes').textContent), `${seqOf('P2_BUTTON1')} | ${T.toast()}`);
const waitingNow = () => T.q('#changes').classList.contains('waiting') ? T.q('#changes').textContent : '';
const filledText = waitingNow();
await pick(PAD_KEY, 1);
T.check('moving it back to player 1 puts back what it had there: nothing waits', !waitingNow() && /JOYCODE_1_BUTTON1/.test(seqOf('P1_BUTTON1')), waitingNow());
await pick(PAD_KEY, 2);
T.equal('and moving it to player 2 again fills the same', filledText, waitingNow());

T.click(T.q('#swapPlayers')); await T.wait(60);
T.check('"Swap players 1 and 2" swaps their devices, and their controls', state.players[1].includes(PAD_KEY)
        && /JOYCODE_1_BUTTON1/.test(seqOf('P1_BUTTON1')) && !/JOYCODE_1_/.test(seqOf('P2_BUTTON1')) && /Players 1 and 2 swapped/.test(T.toast()), JSON.stringify(state.players) + ' ' + T.toast());
T.check('which is how player 1 started, so nothing waits', !waitingNow(), waitingNow());
T.click(T.q('#swapPlayers')); await T.wait(80);
T.equal('swapping again fills player 2 as before', filledText, waitingNow());
T.click(T.q('#swapPlayers')); await T.wait(80);

// Dragging the controller's row onto player 3
await drag(T.q(`#homeDevices [data-key="${PAD_KEY}"]`), card(3));
T.check('dragging it onto player 3 moves it there', state.players[3].includes(PAD_KEY) && !state.players[1].includes(PAD_KEY), JSON.stringify(state.players));
await drag(card(3).querySelector(`li[data-key="${PAD_KEY}"]`), card(2));
T.check('dragging it from player 3 onto player 2 moves it', state.players[2].includes(PAD_KEY) && !state.players[3].includes(PAD_KEY) && picked(PAD_KEY) === 'Player 2', JSON.stringify(state.players));
await drag(card(2).querySelector(`li[data-key="${PAD_KEY}"]`), T.q('#homeDevices'));
T.check('dragging it back onto the list takes it off: not linked', !Object.values(state.players).some(l => l.includes(PAD_KEY)) && picked(PAD_KEY) === 'Not linked', JSON.stringify(state.players));
await pick(PAD_KEY, 3);
T.check('and picking a player in its list links it again', state.players[3].includes(PAD_KEY), JSON.stringify(state.players));

// Its light, so a controller can be found by pressing it
PAD.buttons[2] = { pressed: true, value: 1 }; await T.wait(150);
T.check('pressing it lights its row and its place under player 3', T.q('#homeDevices [data-light="joy1"]').classList.contains('on')
        && card(3).querySelector('.light.on'), T.q('#homeDevices .hdev').outerHTML);
PAD.buttons[2] = { pressed: false, value: 0 }; await T.wait(100);

// A device's own page: opened from the device under a player, for that device and that player alone
T.check('a player\'s card is not a way in: only a device opens a page', !T.q('#homePlayers [data-openplayer]') && card(3).querySelector('h3').textContent === 'Player 3', card(3).innerHTML.slice(0, 200));
T.click(card(3).querySelector(`li[data-key="${PAD_KEY}"] [data-opendev]`)); await T.wait(150);
T.check('the controller under player 3 opens its own page for player 3', !home() && state.player === 3 && state.device === PAD_KEY && /^Picade.* → MAME.*player 3$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.check('the header names the player and the device beside the emulator', /^Player 3/.test(T.q('#who').textContent) && /Picade/.test(T.q('#who').textContent)
        && T.q('header').contains(T.q('#who')) && T.q('#who').offsetParent !== null, T.q('#who').textContent);
T.check('the page shows that one device, and has nothing to change the player or the devices with', T.qa('#panels .panel').length === 1 && !!T.q('#panels .btn[data-a="joy1:b0"]')
        && !T.q('#players') && !T.q('#deviceList') && !T.q('#wrap select[data-link]'), T.q('#panels').innerHTML.slice(0, 200));
T.check('the emulator is still chosen in the header there', T.q('header').contains(T.q('#targetSel')) && T.q('#targetSel').offsetParent !== null, 'the emulator list is not showing');
T.check('and it says whose buttons they are', /Picade.*Player 3.*MAME/.test(T.q('#detailHint').textContent), T.q('#detailHint').textContent);

// One small change there: click the control, press the button. A button none of this view's controls uses yet.
const taken = JSON.stringify(data.fields.filter(f => new RegExp(typeDef().show).test(generic(f.token))).map(f => f.seq.standard));
const free = [...Array(16).keys()].reverse().find(i => !new RegExp(`JOYCODE_1_BUTTON${i + 1}(?!\\d)`).test(taken));
T.click(T.q('#target #t-BUTTON1')); await T.wait(80);
T.check('clicking a control asks for a button on that controller by name', T.bar().open && /Press a button or move the stick on Picade/.test(T.bar().text), T.bar().text);
T.key('KeyZ'); await T.wait(150);
T.check('a key is not taken on a controller\'s page', T.bar().open && !/KEYCODE_Z/.test(seqOf('P3_BUTTON1')), seqOf('P3_BUTTON1'));
await T.press(free); await T.until(() => !T.bar().open, 3000); await T.idle();
T.check('pressing the button changes it, waiting for Update', !T.bar().open && new RegExp(`JOYCODE_1_BUTTON${free + 1}$`).test(seqOf('P3_BUTTON1')) && T.cell('Button 1', 0) === `Button ${free + 1}`, seqOf('P3_BUTTON1'));

// Back, and in again from the list on the left: its page is for the player it plays as
T.click(T.q('#toPlayers')); await T.wait(100);
T.click(T.q('#homeDevices [data-opendev="joy1"]')); await T.wait(150);
T.check('a controller in the list opens its page for its player', !home() && state.player === 3 && state.device === PAD_KEY, `player ${state.player}`);
T.click(T.q('#toPlayers')); await T.wait(60);
T.check('the screen on show is remembered', JSON.parse(localStorage.getItem('padatlas.v1')).view === 'players', localStorage.getItem('padatlas.v1'));
T.click(card(1).querySelector('li[data-key="kb"] [data-opendev]')); await T.wait(150);
T.check('the keyboard under player 1 opens the keyboard\'s page for player 1', !home() && state.player === 1 && state.device === 'kb' && /^Keyboard → MAME.*player 1$/.test(T.q('#mapTitle').textContent)
        && !T.q('#panels .btn'), T.q('#mapTitle').textContent);
T.click(T.q('#toPlayers')); await T.wait(100);

// A controller's buttons that another player's controls also have come off them when it is linked,
// so pressing it drives its own player alone
const p4 = padatlas.data.fields.find(f => f.token === 'P4_BUTTON2');
p4.seq.standard += ' OR JOYCODE_1_BUTTON2';
await pick(PAD_KEY, 2);
T.check('linking it to player 2 takes its button off player 4\'s control, and says so', !/JOYCODE_1_/.test(seqOf('P4_BUTTON2'))
        && /no longer drives Player 4/.test(T.toast()), `${seqOf('P4_BUTTON2')} | ${T.toast()}`);
T.check('and off player 3\'s, where it was; the button changed by hand goes with it to player 2', !/JOYCODE_1_/.test(seqOf('P3_BUTTON1')) && new RegExp(`JOYCODE_1_BUTTON${free + 1}$`).test(seqOf('P2_BUTTON1')), `${seqOf('P3_BUTTON1')} | ${seqOf('P2_BUTTON1')}`);

// A device with no player has no page yet
await pick(PAD_KEY, 0);
T.click(T.q('#homeDevices [data-opendev="joy1"]')); await T.wait(100);
T.check('a controller that isn\'t linked doesn\'t open: it says to pick a player first', home() && /Pick a player for Picade Player X USB first/.test(T.toast()), T.toast());

// The keyboard isn't a device to link: each player has their own keys, as an entry on their card
// that is always there and can't be taken off
T.check('every player\'s card has a Keys entry, with no × and how many controls have a key', [1, 2, 3, 4].every(n => card(n).querySelector('li.keys [data-opendev="kb"]'))
        && !T.q('#homePlayers [data-unlink="kb"]') && /Keys\s*\d+ controls/.test(card(2).querySelector('li.keys').textContent), card(2).querySelector('li.keys').textContent);

// Who plays with what is kept for each emulator and controller type. MAME has the mouse's buttons
// on player 1's for every game, so the arcade stick doesn't list the mouse; the light gun does.
T.check('the mouse isn\'t listed for the arcade stick, though MAME has its buttons on player 1', !T.q('#homeDevices [data-key="mouse"]') && !T.q('#homePlayers li[data-key="mouse"]')
        && /MOUSECODE_/.test(seqOf('P1_BUTTON1')), seqOf('P1_BUTTON1'));
const stale = () => document.body.classList.contains('loading') && T.q('#homeCols').inert && T.q('#changes').inert && getComputedStyle(T.q('#homeCols')).pointerEvents === 'none';
T.q('#typeSel').value = 'gun'; T.q('#typeSel').dispatchEvent(new Event('change', { bubbles: true }));
// While an emulator's controls are being read, what is on show is greyed and can't be used
T.check('choosing another controller type greys the players screen and stops its clicks while MAME is read', stale() && !T.q('header').inert && /Reading the general controls/.test(T.q('#homeMsg').textContent),
        `${document.body.className} | ${T.q('#homeMsg').textContent}`);
await T.until(() => !document.body.classList.contains('loading'), 5000);
T.check('and it is in use again once they are read', !T.q('#homeCols').inert && !T.q('#changes').inert && getComputedStyle(T.q('#homeCols')).pointerEvents !== 'none' && !T.q('#homeMsg').textContent, document.body.className);
const gunX = n => /(MOUSE|GUN)CODE_1_XAXIS/.test(padatlas.data.fields.find(f => f.token === `P${n}_LIGHTGUN_X`).seq.standard);
T.check('the light gun lists the mouse, under the players whose gun it aims',
        !!T.q('#homeDevices [data-key="mouse"]') && [1, 2, 3, 4].every(n => names(n).some(x => /Mouse/.test(x)) === gunX(n)) && gunX(1), [1, 2, 3, 4].map(n => `${n}: ${names(n).join()} ${gunX(n)}`).join(' | '));
T.check('the links are kept apart, by emulator and controller type', !!state.links['mame|gun'] && !!state.links['mame|arcade'] && state.players === state.links['mame|gun'], Object.keys(state.links).join());
await T.select('#typeSel', 'arcade'); await T.until(() => !document.body.classList.contains('loading'), 5000);
T.check('and back on the arcade stick the mouse is not listed again', !T.q('#homeDevices [data-key="mouse"]') && state.players === state.links['mame|arcade'], T.q('#homeDevices').textContent.slice(0, 120));

// The wheel: linking a controller fills the steering and the pedals from its stick and triggers,
// under the names MAME itself uses for them (player 1's, with this controller's number)
await T.select('#typeSel', 'wheel'); await T.until(() => !document.body.classList.contains('loading'), 5000);
const waiting = token => Object.values(Object.values(state.pending)[0] || {}).find(q => q.token === token && q.seqType === 'standard');
const std = token => (waiting(token) || { seq: padatlas.data.fields.find(f => f.token === token).seq.standard }).seq;
// what presses a pedal: the "press" row under its analog axis
const press = token => (Object.values(Object.values(state.pending)[0] || {}).find(q => q.token === token && q.seqType === 'increment') || { seq: padatlas.data.fields.find(f => f.token === token).seq.increment || '' }).seq;
T.check('on the wheel the controller is on player 1, whose steering and pedals it already drives', picked(PAD_KEY) === 'Player 1' && /JOYCODE_1_XAXIS/.test(std('P1_PADDLE')) && std('P1_PEDAL') === 'JOYCODE_1_ZAXIS_NEG', `${picked(PAD_KEY)} | ${std('P1_PADDLE')} | ${std('P1_PEDAL')}`);
await pick(PAD_KEY, 2);
T.check('linked to player 2, an arcade stick steers for player 2 and two of its buttons press the pedals, as it has no triggers', /JOYCODE_1_XAXIS/.test(std('P2_PADDLE')) && /JOYCODE_1_XAXIS/.test(std('P2_DIAL')) && /JOYCODE_1_BUTTON4/.test(press('P2_PEDAL')) && /JOYCODE_1_BUTTON5/.test(press('P2_PEDAL2')) && !/JOYCODE_1_/.test(std('P2_PEDAL')),
        ['P2_PADDLE', 'P2_DIAL', 'P2_PEDAL', 'P2_PEDAL2'].map(std).join(' | '));
T.check('what else drove player 2\'s steering is kept', /MOUSECODE_2_UNKNOWN_RELATIVE/.test(std('P2_PADDLE')), std('P2_PADDLE'));
T.check('and they no longer drive player 1', !/JOYCODE_1_/.test(std('P1_PADDLE')) && !/JOYCODE_1_/.test(std('P1_PEDAL')) && !/JOYCODE_1_/.test(std('P1_PEDAL2')) && /MOUSECODE_1_XAXIS/.test(std('P1_PADDLE')), ['P1_PADDLE', 'P1_PEDAL', 'P1_PEDAL2'].map(std).join(' | '));
T.check('its buttons fill player 2\'s too', /JOYCODE_1_BUTTON\d+/.test(std('P2_BUTTON1')), std('P2_BUTTON1'));
await pick(PAD_KEY, 1);
T.check('linked back to player 1, nothing is left to write', !waiting('P1_PEDAL') && !waiting('P2_PEDAL') && !waiting('P1_PADDLE'), JSON.stringify(Object.values(Object.values(state.pending)[0] || {}).map(q => q.token)));
await T.select('#typeSel', 'arcade'); await T.until(() => !document.body.classList.contains('loading'), 5000);

// An Xbox controller in MAME: Start and Back are START and SELECT there, the stick clicks buttons 7
// and 8, and the triggers sliders, so a control is written with those names
const joy = padatlas.data.mameDevices.find(x => x.class === 'joystick' && x.index === 1), listed = joy.items;
joy.items = ['XAXIS', 'YAXIS', 'ZAXIS', 'RZAXIS', 'SLIDER1', 'SLIDER2', 'HAT1UP', 'HAT1DOWN', 'HAT1LEFT', 'HAT1RIGHT',
  'BUTTON1', 'BUTTON2', 'BUTTON3', 'BUTTON4', 'BUTTON5', 'BUTTON6', 'BUTTON7', 'BUTTON8', 'START', 'SELECT'];
const { mameCodes, mameAlt } = await import('./js/mame.js');
const code = ctl => { try { return mameCodes({ edit: { kind: 'mame', field: {}, seqType: 'standard' } }, { kind: 'pad', n: 1 }, ctl)[0]; } catch (e) { return 'refused: ' + e.message; } };
T.check('an Xbox controller\'s Start and Back are written as MAME names them', code('b9') === 'JOYCODE_1_START' && code('b8') === 'JOYCODE_1_SELECT', code('b9') + ' | ' + code('b8'));
T.check('its face buttons keep their numbers, its stick clicks are 7 and 8 and its d-pad a hat', code('b0') === 'JOYCODE_1_BUTTON1' && code('b5') === 'JOYCODE_1_BUTTON6' && code('b10') === 'JOYCODE_1_BUTTON7' && code('b11') === 'JOYCODE_1_BUTTON8' && code('b12') === 'JOYCODE_1_HAT1UP', [code('b0'), code('b5'), code('b10'), code('b11'), code('b12')].join(' | '));
T.check('a trigger on a pedal is read back as that trigger, analog', mameAlt('JOYCODE_1_SLIDER2_NEG').ctl === 'b7' && / \(analog\)$/.test(mameAlt('JOYCODE_1_SLIDER2_NEG').text) && mameAlt('JOYCODE_1_SLIDER1_NEG').ctl === 'b6', mameAlt('JOYCODE_1_SLIDER2_NEG').text);
T.check('a trigger is the slider MAME reads it as, pulled', code('b6') === 'JOYCODE_1_SLIDER1_NEG_SWITCH' && code('b7') === 'JOYCODE_1_SLIDER2_NEG_SWITCH' && mameAlt('JOYCODE_1_SLIDER2_NEG_SWITCH').ctl === 'b7', code('b6') + ' | ' + code('b7'));
T.check('and they are read back as the same buttons', mameAlt('JOYCODE_1_START').ctl === 'b9' && mameAlt('JOYCODE_1_SELECT').ctl === 'b8' && mameAlt('JOYCODE_1_BUTTON7').ctl === 'b10' && mameAlt('JOYCODE_1_BUTTON1').ctl === 'b0', JSON.stringify(['START', 'SELECT', 'BUTTON7', 'BUTTON1'].map(i => mameAlt('JOYCODE_1_' + i).ctl)));
joy.items = listed;
T.check('any other controller keeps its numbered buttons, and one MAME doesn\'t list is refused', code('b9') === 'JOYCODE_1_BUTTON10' && mameAlt('JOYCODE_1_BUTTON7').ctl === 'b6' && /^refused/.test(code('b19')), code('b9') + ' | ' + code('b19'));

// Changes left waiting from before MAME had seen a controller as it is now: made again when a fresh
// read shows they name inputs MAME doesn't list for it, or Update would be refused
const { rebuild, roleKey } = await import('./js/automap.js');
const field = padatlas.data.fields.find(f => f.token === 'START1'), had = field.seq.standard;
T.check('nothing is made again while the waiting changes name inputs MAME lists', rebuild() === 0 && /JOYCODE_1_BUTTON11/.test(had), had);
// As a change left waiting would be: a button MAME doesn't list for the controller
const kept = state.pending[Object.keys(state.pending)[0]];
kept['START1 standard'] = { token: 'START1', seqType: 'standard', seq: 'KEYCODE_1 OR JOYCODE_1_BUTTON19', was: had, name: 'Start', player: 1 };
field.seq.standard = kept['START1 standard'].seq;
T.check('a waiting change naming a button MAME doesn\'t list is dropped, and the player filled again from its controller', rebuild() === 1 && std('START1') === had && !waiting('START1') && rebuild() === 0, std('START1'));

// Which button is Button 1: on an arcade stick the first of its top row, on a game controller A
const button = n => ({ edit: { kind: 'mame', field: { g: 'BUTTON' + n }, seqType: 'standard' } });
const first = name => [1, 2, 4, 6].map(n => roleKey(button(n), { name })).join(' ');
T.check('an arcade stick is filled in rows, a game controller in its own order: A B X Y, shoulders, triggers', first('Picade Player X USB') === 'west north south r2' && first('Xbox 360 Controller') === 'south east north r1', first('Picade Player X USB') + ' | ' + first('Xbox 360 Controller'));

// On a wheel, a controller that drives a player's buttons but not the steering: taken off and linked
// again, it gets back what it had (the buttons that press the pedals) and the steering is filled
await T.select('#typeSel', 'wheel'); await T.until(() => !document.body.classList.contains('loading'), 5000);
for (const tok of ['P1_PADDLE', 'P1_DIAL', 'P1_PEDAL', 'P1_PEDAL2']) padatlas.data.fields.find(f => f.token === tok).seq.standard = '';
await pick(PAD_KEY, 0);
await pick(PAD_KEY, 1);
T.check('linked again on a wheel, it is given the steering and the pedals it had none of', /JOYCODE_1_XAXIS/.test(std('P1_PADDLE')) && /JOYCODE_1_XAXIS/.test(std('P1_DIAL')) && /JOYCODE_1_BUTTON\d/.test(press('P1_PEDAL')) && /JOYCODE_1_BUTTON\d/.test(press('P1_PEDAL2')),
  [std('P1_PADDLE'), std('P1_DIAL'), press('P1_PEDAL'), press('P1_PEDAL2')].join(' | '));
await T.select('#typeSel', 'arcade'); await T.until(() => !document.body.classList.contains('loading'), 5000);

// Choosing a pedal's analog axis by hand: an Xbox controller's trigger is analog and is taken as
// the slider MAME reads; a plain button still isn't
const joyNow = padatlas.data.mameDevices.find(x => x.class === 'joystick' && x.index === 1), listedNow = joyNow.items;
joyNow.items = ['XAXIS', 'YAXIS', 'ZAXIS', 'RZAXIS', 'SLIDER1', 'SLIDER2', 'HAT1UP', 'HAT1DOWN', 'HAT1LEFT', 'HAT1RIGHT',
  'BUTTON1', 'BUTTON2', 'BUTTON3', 'BUTTON4', 'BUTTON5', 'BUTTON6', 'BUTTON7', 'BUTTON8', 'START', 'SELECT'];
const pedal = { edit: { kind: 'mame', field: { analog: true }, seqType: 'standard' } };
const onPedal = ctl => { try { return mameCodes(pedal, { kind: 'pad', n: 1 }, ctl)[0]; } catch (e) { return 'refused: ' + e.message; } };
T.check('a trigger pulled for a pedal\'s analog axis is taken, and a button is refused', onPedal('b7') === 'JOYCODE_1_SLIDER2_NEG' && onPedal('b6') === 'JOYCODE_1_SLIDER1_NEG' && /^refused: An analog axis needs/.test(onPedal('b0')), onPedal('b7') + ' | ' + onPedal('b0'));
joyNow.items = listedNow;
T.check('on any other controller a trigger is a button, so it is refused there', /^refused/.test(onPedal('b7')), onPedal('b7'));

// A controller file saved for a layout moved by hand has only the layout. It fits the controller's
// name best, and must not stop the controller being filled: what its buttons are for, and that it is
// an arcade stick, come from the best fit among the files that say.
const { controlFor } = await import('./js/automap.js');
const picade = { name: 'Picade Player X USB', key: 'test:picade' };
cfg.controllers.push({ name: 'Picade Player X USB', match: ['Picade Player X USB'], buttons: 12, layout: { stick: [20, 56] }, labels: {}, roles: {} });
T.check('a layout-only file for a controller still leaves it its buttons\' roles, and its form', controlFor(picade, 'west') === 'b0' && controlFor(picade, 'start') === 'b10' && controlFor(picade, 'dpad:up') === 'up'
        && roleKey(button(1), picade) === 'west', `${controlFor(picade, 'west')} ${controlFor(picade, 'start')} ${roleKey(button(1), picade)}`);
cfg.controllers.pop();

// The light gun: the gun is the mouse, and a controller linked to a player starts the game and
// puts the coin in
await T.select('#typeSel', 'gun'); await T.until(() => !document.body.classList.contains('loading'), 5000);
await pick(PAD_KEY, 0);
await pick(PAD_KEY, 1);
T.check('on the light gun a linked controller is given Start and Coin', /JOYCODE_1_BUTTON11/.test(std('START1')) && /JOYCODE_1_BUTTON12/.test(std('COIN1')), `${std('START1')} | ${std('COIN1')}`);

// The mouse's page on the light gun: Start and Coin are keys, and are shown as that player's, not
// as "nothing" with the keys off to the side
await T.show('mouse', 1); await T.wait(150);
T.check('the mouse\'s page shows the player\'s keys for Start and Coin', /^Key /.test(T.cell('1 Player Start', 0)) && /^Key /.test(T.cell('Coin 1', 0)) && !/Key/.test(T.cell('1 Player Start', 3)),
        `${T.cell('1 Player Start', 0)} | ${T.cell('Coin 1', 0)} | ${T.cell('1 Player Start', 3)}`);
