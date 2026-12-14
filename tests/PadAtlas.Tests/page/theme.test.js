// The light and dark themes, and what a keyboard or a screen reader needs: every control has a
// name, text can be read against what is behind it, and a change can be started without a mouse.
await T.ready(); await T.tickAll();
const root = document.documentElement, bg = () => getComputedStyle(document.body).backgroundColor;
const remembered = () => JSON.parse(localStorage.getItem('padatlas.v1') || '{}').theme;

T.equal('the theme starts as the system\'s', 'system', T.q('#themeSel').value);
T.check('and nothing is forced on the page', !root.dataset.theme, root.dataset.theme);

// Text against the surfaces it is written on, in each theme: WCAG asks for 4.5 to 1
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const token = name => getComputedStyle(root).getPropertyValue(name).trim();
const readable = theme => {
  for (const text of ['--text', '--muted', '--dim', '--link', '--ok', '--err', '--warn'])
    for (const surface of ['--bg', '--panel', '--panel2']) {
      const r = ratio(token(text), token(surface));
      T.check(`${theme}: ${text} can be read on ${surface}`, r >= 4.5, `${token(text)} on ${token(surface)} is ${r.toFixed(2)} to 1`);
    }
  T.check(`${theme}: the chosen player's number can be read`, ratio(token('--on-link'), token('--link')) >= 4.5, ratio(token('--on-link'), token('--link')).toFixed(2));
  T.check(`${theme}: a picture's labels can be read on its stage`, ratio(token('--stage-muted'), token('--stage')) >= 4.5, ratio(token('--stage-muted'), token('--stage')).toFixed(2));
};

await T.select('#themeSel', 'light');
T.equal('choosing Light puts it on the page', 'light', root.dataset.theme);
T.equal('the page is light', 'rgb(244, 245, 248)', bg());
T.equal('the picture of the emulated controller stays a dark object', 'rgb(29, 32, 39)', getComputedStyle(T.q('#target')).backgroundColor);
T.equal('and the choice is remembered', 'light', remembered());
readable('light');

await T.select('#themeSel', 'dark');
T.equal('choosing Dark puts it on the page', 'dark', root.dataset.theme);
T.equal('the page is dark', 'rgb(20, 22, 27)', bg());
readable('dark');

await T.select('#themeSel', 'system');
T.check('System takes the choice off again', !root.dataset.theme && remembered() === 'system', root.dataset.theme);

// Names: what a screen reader says for each control
const named = el => el.getAttribute('aria-label') || el.textContent.trim() || el.closest('label') || (el.id && T.q(`label[for="${el.id}"]`));
const unnamed = T.qa('button, select, input:not([type=file])').filter(el => !named(el)).map(el => el.id || el.outerHTML.slice(0, 60));
T.equal('every button, list and box has a name', '', unnamed.join(', '));
T.check('each Change button says which control it changes', T.qa('#mapRows [data-edit]').every(b => /^Change \S/.test(b.getAttribute('aria-label'))), 'a Change button has no control in its name');
T.equal('the chosen player is marked as pressed, not only coloured', '1', T.qa('#players [aria-pressed="true"]').map(b => b.textContent).join(''));

// A change can be started from the keyboard: the Change button is a real button, in the tab order
const change = T.q('#mapRows [data-edit]');
change.focus();
T.check('a Change button takes the keyboard\'s focus', document.activeElement === change, document.activeElement && document.activeElement.tagName);
T.click(change); await T.wait(60);
T.check('and opens the bar', T.bar().open, 'the bar did not open');
T.check('what is asked for is announced', T.q('#announce').textContent.includes(T.bar().title), T.q('#announce').textContent);
T.key('Escape'); await T.wait(60);
T.check('Esc closes it', !T.bar().open, 'the bar is still open');
