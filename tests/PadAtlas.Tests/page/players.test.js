// The players screen: which device each player plays with. A controller belongs to one player, the
// keyboard can be shared; a device is linked by its player buttons or by dragging it onto a player,
// and a device or a player opens the detailed view for that player.
await T.ready();
const PAD_KEY = '1234:5678';
const home = () => T.q('#home').offsetParent !== null && T.q('#wrap').offsetParent === null;
const on = (key, n) => T.q(`#homeDevices [data-link="${key}"][data-n="${n}"]`);
const card = n => T.q(`#homePlayers [data-drop="${n}"]`);
const names = n => [...card(n).querySelectorAll('li')].map(li => li.textContent.replace('×', '').trim());

T.click(T.q('#toPlayers')); await T.wait(100);
T.check('"← Players" opens the players screen in place of the detailed view', home(), `home ${T.q('#home').offsetParent !== null}, wrap ${T.q('#wrap').offsetParent !== null}`);
T.check('the controller is on player 1, as it was ticked before', on(PAD_KEY, 1).getAttribute('aria-pressed') === 'true' && /Picade/.test(names(1).join()), names(1).join());
T.equal('four players for MAME', 4, T.qa('#homePlayers .pcard').length);

T.click(on(PAD_KEY, 2)); await T.wait(80);
T.check('picking 2 on its row moves it to player 2', state.players[2].includes(PAD_KEY) && !state.players[1].includes(PAD_KEY)
        && /Picade/.test(names(2).join()) && !!card(1).querySelector('.empty'), JSON.stringify(state.players));
T.check('and the button keeps the focus', document.activeElement === on(PAD_KEY, 2), document.activeElement && document.activeElement.outerHTML);
const seqOf = tok => padatlas.data.fields.find(f => f.token === tok).seq.standard;
T.check('player 2\'s controls are filled from its buttons, waiting for Update', /JOYCODE_1_BUTTON1/.test(seqOf('P2_BUTTON1')) && !/JOYCODE_1_/.test(seqOf('P1_BUTTON1'))
        && /Picade.* fills Player 2: \d+ controls waiting for Update/.test(T.toast()) && /changes waiting/.test(T.q('#changes').textContent), `${seqOf('P2_BUTTON1')} | ${T.toast()}`);

T.click(on('kb', 1)); await T.wait(60); T.click(on('kb', 2)); await T.wait(60);
T.check('the keyboard can be on two players at once', state.players[1].includes('kb') && state.players[2].includes('kb'), JSON.stringify(state.players));
T.click(card(2).querySelector('[data-unlink="kb"]')); await T.wait(60);
T.check('× takes it off one player only', state.players[1].includes('kb') && !state.players[2].includes('kb'), JSON.stringify(state.players));

T.click(T.q('#swapPlayers')); await T.wait(60);
T.check('"Swap players 1 and 2" swaps their devices, and their controls', state.players[1].includes(PAD_KEY) && state.players[2].includes('kb')
        && /JOYCODE_1_BUTTON1/.test(seqOf('P1_BUTTON1')) && !/JOYCODE_1_/.test(seqOf('P2_BUTTON1')) && /Players 1 and 2 swapped/.test(T.toast()), JSON.stringify(state.players) + ' ' + T.toast());

// Dragging the controller's row onto player 3
const dt = new DataTransfer();
T.q(`#homeDevices [data-key="${PAD_KEY}"]`).dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
card(3).dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
card(3).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); await T.wait(80);
T.check('dragging it onto player 3 moves it there', state.players[3].includes(PAD_KEY) && !state.players[1].includes(PAD_KEY), JSON.stringify(state.players));

// Its light, so a controller can be found by pressing it
PAD.buttons[2] = { pressed: true, value: 1 }; await T.wait(150);
T.check('pressing it lights its row and its place under player 3', T.q('#homeDevices [data-light="joy1"]').classList.contains('on')
        && card(3).querySelector('.light.on'), T.q('#homeDevices .hdev').outerHTML);
PAD.buttons[2] = { pressed: false, value: 0 }; await T.wait(100);

// Opening the detailed view from a player
T.click(card(3).querySelector('[data-openplayer]')); await T.wait(150);
T.check('a player opens the detailed view on that player', !home() && state.player === 3 && /player 3$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.check('with its devices ticked and drawn', T.q('#deviceList [data-dev="joy1"]').getAttribute('aria-pressed') === 'true'
        && T.q('#deviceList [data-dev="kb"]').getAttribute('aria-pressed') === 'false' && !!T.q('#panels .btn[data-a="joy1:b0"]'), T.q('#deviceList').textContent);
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
