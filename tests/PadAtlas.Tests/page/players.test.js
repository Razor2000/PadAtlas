// The players screen: which device each player plays with. A controller belongs to one player, the
// keyboard can be shared; a device is linked by dragging it onto a player or by its list of players,
// and a device or a player opens the detailed view for that player.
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
T.check('"← Players" opens the players screen in place of the detailed view', home(), `home ${T.q('#home').offsetParent !== null}, wrap ${T.q('#wrap').offsetParent !== null}`);
T.check('it says which emulator linking fills and Update writes, with the same lists as the detailed view', T.q('#homeEmu').contains(T.q('#targetSel')) && T.q('#targetSel').offsetParent !== null
        && T.q('#homeEmu').contains(T.q('#typeSel')) && /fills its player's controls in MAME/.test(T.q('#homeEmuHint').textContent), T.q('#homeEmu').textContent);
T.check('the controller is on player 1, and its list says so', picked(PAD_KEY) === 'Player 1' && /Picade/.test(names(1).join()), names(1).join());
T.equal('one player for each MAME lists controls for', 4, T.qa('#homePlayers .pcard').length);
T.check('the keyboard and the mouse are listed apart, the keyboard on the players MAME has keys for', !!T.q('#homeDevices .hsub') && /Player 1, Player 2/.test(T.q(`#homeDevices [data-key="kb"] small`).textContent), T.q(`#homeDevices [data-key="kb"]`).textContent);
T.check('a solid line joins the controller to player 1, which it drives all of', !!T.q(`#homeLines path[data-key="${PAD_KEY}"]:not(.part):not(.kbm)`) && /all controls/.test(card(1).querySelector(`li[data-key="${PAD_KEY}"]`).textContent), T.q('#homeLines').innerHTML.slice(0, 300));
T.check('the keyboard\'s lines are drawn too, one to each player it drives, thinner', T.qa('#homeLines path.kbm[data-key="kb"]').length === 4 && getComputedStyle(T.q('#homeLines path.kbm[data-key="kb"]')).opacity === '1', T.qa('#homeLines path.kbm').length);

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

// Opening the detailed view from a player
T.click(card(3).querySelector('[data-openplayer]')); await T.wait(150);
T.check('a player opens the detailed view on that player', !home() && state.player === 3 && /player 3$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.check('and the emulator lists go back above the controller', T.q('#right .colhead').contains(T.q('#targetSel')) && T.q('#targetSel').nextElementSibling === T.q('#versionSel') && T.q('#typeSel').nextElementSibling === T.q('#gameBox'), T.q('#targetSel').parentNode.id || T.q('#targetSel').parentNode.className);
T.check('with its devices ticked and drawn', T.q('#deviceList [data-dev="joy1"]').getAttribute('aria-pressed') === 'true'
        && !!T.q('#panels .btn[data-a="joy1:b0"]'), T.q('#deviceList').textContent);
T.check('and says whose they are', /Player 3/.test(T.q('#detailHint').textContent), T.q('#detailHint').textContent);

// Ticking in the detailed view links to the player on show
await T.player(1);
T.check('player 1 has its own devices', T.q('#deviceList [data-dev="joy1"]').getAttribute('aria-pressed') === 'false' && !T.q('#panels .btn[data-a="joy1:b0"]'),
        T.q('#deviceList').textContent);
T.click(T.q('#deviceList [data-dev="joy1"]')); await T.wait(100);
T.check('ticking the controller for player 1 moves it from player 3, and says so', state.players[1].includes(PAD_KEY) && !state.players[3].includes(PAD_KEY)
        && /moved from Player 3 to Player 1/.test(T.toast()), T.toast());

// Opening from a device goes to its player
T.click(T.q('#toPlayers')); await T.wait(100);
T.click(T.q('#homeDevices [data-opendev="joy1"]')); await T.wait(150);
T.check('a device opens the detailed view on its player', !home() && state.player === 1, `player ${state.player}`);
T.click(T.q('#toPlayers')); await T.wait(60);
T.check('the screen on show is remembered', JSON.parse(localStorage.getItem('padatlas.v1')).view === 'players', localStorage.getItem('padatlas.v1'));

// The keyboard: on every player MAME has keys for, and taken off one by its ×
const kbOn2 = () => /KEYCODE_/.test(seqOf('P2_BUTTON1'));
T.check('the keyboard is under player 2, where MAME has keys for it', kbOn2() && names(2).some(x => /Keyboard/.test(x)), names(2).join());
T.click(card(2).querySelector('[data-unlink="kb"]')); await T.wait(120);
T.check('× takes it off player 2 only: its keys come off player 2\'s controls, waiting for Update', !kbOn2() && /KEYCODE_/.test(seqOf('P1_BUTTON1'))
        && !names(2).some(x => /Keyboard/.test(x)) && names(1).some(x => /Keyboard/.test(x)) && /changes waiting/.test(T.q('#changes').textContent), names(2).join() + ' | ' + seqOf('P2_BUTTON1'));
