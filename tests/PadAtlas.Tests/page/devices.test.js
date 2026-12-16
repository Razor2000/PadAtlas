// A controller: it is known by its USB IDs, not by where Windows put it in the list; it can be
// given a name of your own and a controller file by hand, and it lights up on the players screen
// while it is pressed. MAME's list (from the pretend MAME) names the first controller; the pretend
// controller in the browser says its IDs.
await T.ready();
const KEY = '1234:5678';
const d = () => device('joy1'), name = () => T.q('#panels .panel[data-dev="joy1"] .phead b');
T.equal('the controller is known by its vendor and product IDs', KEY, d().key);
T.check('what was saved under its number has moved to its key', !state.legacy && state.players[1].includes(KEY) && !state.players[1].some(k => /^joy/.test(k)),
        JSON.stringify(state.players));
T.check('so the page is its own, and its picture is drawn', state.device === KEY && !!T.q('#panels .btn[data-a="joy1:b0"]') && T.qa('#panels .panel').length === 1, state.device);
T.check('every button it has is drawn, pressed yet or not', T.qa('#panels .ctl:not(.hidden) .btn').length === PAD.buttons.length, T.qa('#panels .ctl:not(.hidden) .btn').length);

// Press to find, on the players screen
T.click(T.q('#toPlayers')); await T.wait(100);
const light = () => T.q('#homeDevices [data-light="joy1"]');
T.check('its light is off while nothing is pressed', light() && !light().classList.contains('on'), light() && light().className);
PAD.buttons[2] = { pressed: true, value: 1 };
T.check('and on while a button is held', await T.until(() => light().classList.contains('on'), 2000), light().className);
PAD.buttons[2] = { pressed: false, value: 0 };
T.check('and off again when it is let go', await T.until(() => !light().classList.contains('on'), 2000), light().className);
await T.show('joy1', 1);

// A name of your own: the name box takes the place of the name over its picture; Enter keeps it, Esc doesn't
const rename = async (text, key = 'Enter') => {
  T.click(T.q('#panels [data-rename="joy1"]')); await T.wait(60);
  const box = T.q('#panels .renamebox');
  if (!box) return T.check('the name box opens', false, T.q('#panels .phead').innerHTML);
  box.value = text; box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await T.until(() => !T.q('#panels .renamebox')); await T.wait(80);
};
await rename('Arcade stick');
T.equal('a name of your own is shown over its picture', 'Arcade stick', name().textContent);
T.check('and in the header, beside its player', /Player 1.*Arcade stick/.test(T.q('#who').textContent), T.q('#who').textContent);
T.equal('and it is kept in the settings, under its key', 'Arcade stick', (data.devices[KEY] || {}).name);
T.click(T.q('#toPlayers')); await T.wait(100);
const row = () => T.q(`#homeDevices [data-key="${KEY}"] .open`);
T.check('the players screen shows it too, with the name it reports beside it', row().querySelector('b').textContent === 'Arcade stick' && /Picade Player X USB/.test(row().querySelector('small').textContent), row().textContent);
await T.show('joy1', 1);
await rename('Something else', 'Escape');
T.equal('Esc leaves the name as it was', 'Arcade stick', name().textContent);
await rename('');
T.equal('an empty name goes back to the one it reports', 'Picade Player X USB', name().textContent);
T.check('and leaves nothing in the settings', !data.devices[KEY], JSON.stringify(data.devices));
await rename('Picade');
T.equal('the rename button is named after it', 'Rename Picade', T.q('#panels [data-rename="joy1"]').getAttribute('aria-label'));

// Under its picture: its layout and its detection start again, for this controller alone
state.positions[`${KEY}:3`] = { x: 11, y: 22 }; state.positions['9999:0001:3'] = { x: 33, y: 44 };
T.click(T.q('#panels [data-resetlayout="joy1"]')); await T.wait(60);
T.check('"Reset layout" puts this controller\'s buttons back, and leaves another controller\'s where they were', !state.positions[`${KEY}:3`] && !!state.positions['9999:0001:3'], JSON.stringify(state.positions));
delete state.positions['9999:0001:3'];
await T.press(2); await T.until(() => state.confirmed.has(`${KEY}:b2`), 2000); state.confirmed.add('9999:0001:b0');
T.click(T.q('#panels [data-resetfound="joy1"]')); await T.wait(60);
T.check('"Start detection again" marks this controller\'s buttons as not pressed yet, and no other\'s', !state.confirmed.has(`${KEY}:b2`) && state.confirmed.has('9999:0001:b0')
        && !T.q('#panels .ctl[data-id="2"]').classList.contains('confirmed'), [...state.confirmed].join(' '));

// Looks like: the controller file chosen by hand
const looks = '#panels [data-looks="joy1"]', first = () => T.q('#panels .btn[data-a="joy1:b0"]').textContent;
T.check('it is found by its name to start with', /Found by its name: Picade Player X$/.test(T.q(looks).selectedOptions[0].textContent), T.q(looks).selectedOptions[0].textContent);
T.equal('so its buttons are numbered', '1', first());
await T.select(looks, 'Steam Controller'); await T.until(() => first() === 'A', 3000);
T.equal('choosing another file draws it with that file\'s names', 'A', first());
T.equal('and the choice is kept', 'Steam Controller', (data.devices['1234:5678'] || {}).controller);
T.equal('beside the name', 'Picade', (data.devices['1234:5678'] || {}).name);
await T.select(looks, ''); await T.until(() => first() === '1', 3000);
T.equal('choosing "found by its name" goes back', '1', first());

// Known by its name only (MAME named it before it was pressed here): once its IDs are seen, what was
// saved under the name goes with it
delete state.seenIds['picade player x usb']; state.positions['name:picade player x usb:3'] = { x: 11, y: 22 };
await T.until(() => state.seenIds['picade player x usb'] === '1234:5678', 2000);
T.check('what was saved under its name moves to its IDs', state.positions['1234:5678:3'] && state.positions['1234:5678:3'].x === 11 && !state.positions['name:picade player x usb:3'],
        JSON.stringify(state.positions));
