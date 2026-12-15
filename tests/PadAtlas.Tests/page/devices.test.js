// The list of devices: a controller is known by its USB IDs, not by where Windows put it in the
// list; it can be given a name of your own and a controller file by hand, and its row lights up
// while it is pressed. MAME's list (from the pretend MAME) names the first controller; the pretend
// controller in the browser says its IDs.
await T.ready();
const d = () => device('joy1'), row = () => T.q('#deviceList [data-dev="joy1"]');
T.equal('the controller is known by its vendor and product IDs', '1234:5678', d().key);
T.check('what was saved under its number has moved to its key', !state.legacy && state.selected.has('1234:5678') && ![...state.selected].some(k => /^joy/.test(k)),
        JSON.stringify([...state.selected]));
T.check('so it is picked and its panel is drawn', row().getAttribute('aria-pressed') === 'true' && !!T.q('#panels .btn[data-a="joy1:b0"]'), row().outerHTML);

// Press to find
const light = () => T.q('#deviceList [data-light="joy1"]');
T.check('its light is off while nothing is pressed', light() && !light().classList.contains('on'), light() && light().className);
PAD.buttons[2] = { pressed: true, value: 1 };
T.check('and on while a button is held', await T.until(() => light().classList.contains('on'), 2000), light().className);
PAD.buttons[2] = { pressed: false, value: 0 };
T.check('and off again when it is let go', await T.until(() => !light().classList.contains('on'), 2000), light().className);

// A name of your own: the name box takes the place of the row's name; Enter keeps it, Esc doesn't
const rename = async (text, key = 'Enter') => {
  T.click(T.q('#deviceList [data-rename="joy1"]')); await T.wait(60);
  const box = T.q('#deviceList .renamebox');
  if (!box) return T.check('the name box opens', false, T.q('#deviceList').innerHTML);
  box.value = text; box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await T.until(() => !T.q('#deviceList .renamebox')); await T.wait(80);
};
await rename('Arcade stick');
T.equal('a name of your own is shown in the list', 'Arcade stick', row().querySelector('b').textContent);
T.check('with the name it reports beside it', /Picade Player X USB/.test(row().querySelector('small').textContent), row().querySelector('small').textContent);
T.equal('and over its panel', 'Arcade stick', T.q('#panels .panel[data-dev="joy1"] .phead b').textContent);
T.equal('and it is kept in the settings, under its key', 'Arcade stick', (data.devices['1234:5678'] || {}).name);
await rename('Something else', 'Escape');
T.equal('Esc leaves the name as it was', 'Arcade stick', row().querySelector('b').textContent);
await rename('');
T.equal('an empty name goes back to the one it reports', 'Picade Player X USB', row().querySelector('b').textContent);
T.check('and leaves nothing in the settings', !data.devices['1234:5678'], JSON.stringify(data.devices));
await rename('Picade');
T.equal('the rename button is named after it', 'Rename Picade', T.q('#deviceList [data-rename="joy1"]').getAttribute('aria-label'));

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
