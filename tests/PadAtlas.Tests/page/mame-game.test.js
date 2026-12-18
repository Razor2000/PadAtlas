// One MAME game (answered by mame-mock.js). The page is opened with #game=sf2ce.
const last = () => CALLS[CALLS.length - 1];
await T.ready(); await T.show('kb', 1);
T.check('a game named in the address opens', /sf2ce, player 1$/.test(T.q('#mapTitle').textContent), T.q('#mapTitle').textContent);
T.check('controls have the game\'s own names', T.row('Jab Punch') >= 0 && T.row('Roundhouse Kick') >= 0, rows.map(r => r.name).join(', '));
T.click(T.q('#toPlayers')); await T.wait(100);
T.equal('the players screen has a card for each player the game has, and no more', 2, T.qa('#homePlayers .pcard').length);
await T.show('kb', 1);

await T.open('Jab Punch');
T.check('a game\'s change can be for this game or all games', T.q('#scopeRow').style.display !== 'none' && T.q('#scopeSel').value === 'game', 'scope choice missing');
T.key('KeyU'); await T.idle();
T.check('by default it is saved for this game only', last().game === 'sf2ce' && last().scope === 'game' && last().token === 'P1_BUTTON1' && /(^| OR )KEYCODE_U$/.test(last().seq), JSON.stringify(last()));
T.check('other devices\' inputs for the control are kept', /JOYCODE_1_BUTTON1/.test(last().seq) && !/KEYCODE_LCONTROL/.test(last().seq), last().seq);

await T.open('Strong Punch');
await T.select('#scopeSel', 'all');
T.key('KeyH'); await T.idle();
T.check('"all MAME games" is passed on', last().scope === 'all' && last().token === 'P1_BUTTON2', JSON.stringify(last()));

await T.open('Fierce Punch');
T.key('KeyU'); await T.wait(120);
T.check('the shared-input warning works in a game', /Key U already drives Jab Punch\./.test(T.bar().warn), T.bar().warn);
T.key('Escape'); await T.wait(60);

await T.show('kb', 2);
T.check('player 2 has its own controls', /sf2ce, player 2$/.test(T.q('#mapTitle').textContent) && T.row('Jab Punch') >= 0, T.q('#mapTitle').textContent);

T.q('#gameInput').value = 'nosuchgame'; T.click(T.q('#gameLoad'));
await T.until(() => T.q('#target .msg.err'), 5000);
T.check('a game MAME can\'t start says so', /couldn't start "nosuchgame"/.test((T.q('#target .msg.err') || {}).textContent || ''), (T.q('#target .msg') || {}).textContent);
