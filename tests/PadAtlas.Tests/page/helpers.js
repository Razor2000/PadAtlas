// Loaded into the page before its own script, for every page test. It gives the page a pretend
// controller and the tests a few helpers (window.T). A test is the body of an async function: it
// calls T.check(name, ok, detail) as it goes, and the runner collects T.results.
window.PAD = { id: 'Test Pad (Vendor: 1234 Product: 5678)', index: 0, connected: true, mapping: '', timestamp: 0,
  buttons: [...Array(16)].map(() => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
navigator.getGamepads = () => [window.PAD];
// The page opens on the players screen; the tests start in the detailed view unless they say otherwise
localStorage.setItem('padatlas.v1', JSON.stringify({ view: 'detail', linked: 2, players: { 1: ['joy1'] } }));

window.T = (() => {
  const results = [];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms = 8000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { try { const v = fn(); if (v) return v; } catch { /* not there yet */ } await wait(30); }
    return false;
  };
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const click = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  const row = name => rows.findIndex(r => r.name === name);
  const idle = async () => { await wait(60); return until(() => !busy); };
  return {
    results, wait, until, q, qa, click, row, idle,
    check(name, ok, detail) { results.push({ name, ok: !!ok, detail: ok ? '' : String(detail ?? '') }); },
    equal(name, expected, actual) { this.check(name, expected === actual, `expected ${JSON.stringify(expected)} but got ${JSON.stringify(actual)}`); },
    key: code => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })),
    // the cells of a row in the list: 0 "From", 2 "Becomes", 3 "Other inputs"
    cell: (name, i) => q(`#mapRows tr[data-k="${row(name)}"]`).children[i].textContent,
    ready: () => until(() => rows.length > 3 && !busy, 20000),
    // ticking one redraws the list, so it is looked at afresh each time
    // ticks a device for the player on show, if it isn't already
    async use(id) { const r = q(`#deviceList [data-dev="${id}"]`); if (r && r.getAttribute('aria-pressed') === 'false') { r.click(); await wait(100); } },
    async tickAll() { for (let row; (row = q('#deviceList [data-dev][aria-pressed="false"]'));) { row.click(); await wait(40); } await wait(80); },
    async select(sel, value) { const s = q(sel); s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); await wait(120); },
    async open(name) { click(q(`#mapRows tr[data-k="${row(name)}"] td`)); await wait(60); },
    async player(n) { click(q(`#players [data-player="${n}"]`)); await wait(150); },
    // a click on one side of the stick in the left-hand picture
    stick(side) {
      const el = q('#panels .stick'), b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      const at = { up: [cx, b.top + 3], down: [cx, b.bottom - 3], left: [b.left + 3, cy], right: [b.right - 3, cy] }[side];
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: at[0], clientY: at[1] }));
    },
    // pressing and letting go of a button on the pretend controller, as the page's own polling sees it
    async press(i) { await wait(120); PAD.buttons[i] = { pressed: true, value: 1 }; await wait(150); PAD.buttons[i] = { pressed: false, value: 0 }; },
    bar: () => ({ open: !q('#modal').hidden, title: q('#modalTitle').textContent, text: q('#modalText').textContent,
                  warn: q('#pickWarn').hidden ? '' : q('#pickWarn').textContent }),
    toast: () => q('#toast').hidden ? '' : q('#toast').textContent,
    warnings: () => qa('#mapRows .warn').map(w => w.textContent),
  };
})();
