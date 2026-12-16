// ---- Device panels (left) --------------------------------------------------------------------
// Where a control starts out: where the controller's config file puts it, until the user drags it
import { capture, useKeys } from './capture.js';
import { cfg } from './config.js';
import { autoDef, ctrlDef, devices, isSel, mameOf, mine, mouseMode, padCount, saveDevice } from './devices.js';
import { link, renderHome } from './players.js';
import { render } from './render.js';
import { BROWSER_BUTTON, DIRS, MOUSE_BUTTONS, data, save, state } from './state.js';
import { t } from './text.js';
import { $, esc, toast } from './util.js';

export function defaultPos(d, id) {
  const layout = ctrlDef(d).layout || {}, at = layout[id === 'stick' ? 'stick' : +id + 1];
  if (at) return { x: at[0], y: at[1] };
  if (id === 'stick') return { x: 20, y: 56 };
  // buttons the file doesn't place go in rows along the bottom
  const k = [...Array(64).keys()].filter(i => !layout[i + 1]).indexOf(+id);
  return { x: 42 + (k % 5) * 11, y: 91 - Math.floor(k / 5) * 11 };
}
export const panels = {};      // device id -> { root, board?, ctls? }
export function makeDraggable(el, board, key) {
  el.addEventListener('pointerdown', e => {
    if (capture) return;      // while choosing an input, a click picks the control instead of moving it
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('dragging');
    const r = board.getBoundingClientRect();
    const move = ev => {
      const x = Math.min(96, Math.max(4, (ev.clientX - r.left) / r.width * 100));
      const y = Math.min(94, Math.max(6, (ev.clientY - r.top) / r.height * 100));
      el.style.left = x + '%'; el.style.top = y + '%'; state.positions[key] = { x, y };
    };
    const up = () => { el.classList.remove('dragging'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); save(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
  });
}
export function makePanel(d) {
  const root = document.createElement('div');
  root.className = 'panel'; root.dataset.dev = d.id;
  root.innerHTML = '<div class="phead"><b></b><span class="sub"></span></div>';
  const p = { root };
  if (d.kind === 'pad') {
    root.querySelector('.phead').insertAdjacentHTML('beforeend',
      `<label class="looks" title="${esc(t('devices.looksTitle'))}">${esc(t('devices.looks'))} <select data-looks="${d.id}"></select></label>` +
      `<button class="small savelayout" data-savelayout="${d.id}" title="Saves where you have put the buttons as a controller file in your config folder">Save layout as a file</button>`);
    p.board = document.createElement('div'); p.board.className = 'board';
    p.board.innerHTML = '<div class="hint">Drag buttons to where they are on your controller. The layout saves automatically.</div>';
    p.ctls = {};
    const stick = document.createElement('div');
    stick.className = 'ctl'; stick.dataset.id = 'stick';
    stick.innerHTML = `<div class="stick" data-a="${d.id}:x ${d.id}:y" data-h="${[...DIRS, 'x', 'y'].map(c => d.id + ':' + c).join(' ')}">${
      DIRS.map(c => `<span class="arrow ${c}" data-a="${d.id}:${c}"></span>`).join('')}<div class="knob"></div></div><div class="tag">Stick</div>`;
    p.board.appendChild(stick); makeDraggable(stick, p.board, d.key + ':stick'); p.ctls.stick = stick;
    // For a controller that sends keys: which of its buttons drives each control, and a button that
    // sets the controls to the keys they send. Filled in by render(). Above the picture, so it is
    // seen without scrolling.
    p.steam = document.createElement('details'); p.steam.className = 'steamkeys'; p.steam.hidden = true;
    p.steam.innerHTML = '<summary></summary><div class="who" role="group"></div><p class="how"></p>'
      + `<div class="make"><button class="small" data-usekeys>${esc(t('sends.used', { who: t('sends.player', { n: state.player }) }))}</button></div><ul></ul>`;
    // Its player buttons put it on that player and switch the right-hand side too: the controls listed are that player's
    p.steam.addEventListener('click', async e => {
      if (e.target.closest('[data-usekeys]')) return useKeys(p.steam.changes || []);
      const b = e.target.closest('[data-steamplayer]'); if (!b) return;
      link(d.key, +b.dataset.steamplayer);       // it plays as that player now
      const to = $('players').querySelector(`[data-player="${b.dataset.steamplayer}"]`);
      if (to && !to.disabled) to.click();
    });
    root.appendChild(p.steam);
    root.appendChild(p.board);
  } else if (d.kind === 'keyboard') {
    p.keys = document.createElement('div'); p.keys.className = 'keys';
    root.appendChild(p.keys);
  } else {
    const box = document.createElement('div'); box.className = 'mousebox';
    box.innerHTML = `<svg viewBox="0 0 150 170">
        <rect class="m" data-a="mouse:x mouse:y" x="25" y="8" width="100" height="154" rx="50"/>
        <path class="m" data-a="mouse:left" d="M25 80 V58 Q25 8 72 8 V80 Z"/>
        <path class="m" data-a="mouse:right" d="M125 80 V58 Q125 8 78 8 V80 Z"/>
        <rect class="m" data-a="mouse:middle" x="67" y="26" width="16" height="34" rx="8"/>
        <rect class="m" data-a="mouse:b4" x="13" y="74" width="12" height="26" rx="5"/>
        <rect class="m" data-a="mouse:b5" x="13" y="104" width="12" height="26" rx="5"/>
        <text x="75" y="126" text-anchor="middle">Move</text></svg><ul></ul>`;
    box.addEventListener('mousedown', e => { const i = BROWSER_BUTTON.indexOf(e.button); if (i < 0) return;
      mouseDown.add(MOUSE_BUTTONS[i]); if (i + 1 > mousePressedMax) { mousePressedMax = i + 1; render(); } });
    box.addEventListener('pointermove', () => { mouseMoved = performance.now(); });
    box.addEventListener('contextmenu', e => e.preventDefault());
    p.list = box.querySelector('ul');
    root.appendChild(box);
  }
  return p;
}
export function syncPanels() {
  const want = devices.filter(d => isSel(d.id));
  for (const id of Object.keys(panels)) if (!want.some(d => d.id === id)) { panels[id].root.remove(); delete panels[id]; }
  want.forEach((d, at) => {
    // A controller found after the page drew a stand-in for it gets its own labels and layout, as does
    // one whose controller file the user has changed
    const sig = d.kind === 'pad' ? `${d.name}|${d.key}|${ctrlDef(d).name}` : d.name;
    if (panels[d.id] && panels[d.id].sig !== sig) { panels[d.id].root.remove(); delete panels[d.id]; }
    const p = panels[d.id] || (panels[d.id] = Object.assign(makePanel(d), { sig }));
    if ($('panels').children[at] !== p.root) $('panels').insertBefore(p.root, $('panels').children[at] || null);   // device order
    if (d.kind !== 'pad') return;
    const count = padCount(d), labels = ctrlDef(d).labels || {};
    for (let i = 0; i < count; i++) if (!p.ctls[i]) {
      const el = document.createElement('div');
      el.className = 'ctl' + (i >= 6 ? ' small' : ''); el.dataset.id = i;
      el.innerHTML = `<div class="btn" data-a="${d.id}:b${i}">${esc(labels[i + 1] || i + 1)}</div><div class="tag"></div>`;
      p.board.appendChild(el); makeDraggable(el, p.board, `${d.key}:${i}`); p.ctls[i] = el;
    }
    for (const [id, el] of Object.entries(p.ctls)) {
      const xy = state.positions[`${d.key}:${id}`] || defaultPos(d, id);
      el.style.left = xy.x + '%'; el.style.top = xy.y + '%';
    }
  });
}

export let mousePressedMax = 0;
// Every button the mouse has: what MAME reports, or the highest one pressed here if that is more
export const mouseButtons = () => Math.min(5, Math.max(3, mousePressedMax, ...mameOf('mouse').map(m => m.items.filter(i => /^BUTTON\d+$/.test(i)).length)));
export const mouseDown = new Set();      // the mouse buttons held over the mouse picture
export let mouseMoved = 0;               // when the mouse last moved over it

// The device being renamed: the list isn't drawn again while its name is being typed
export let renaming = null;
export function renderDevices() {
  renderHome();       // the players screen shows the same devices
  if (renaming) return;
  const detail = d => {
    if (d.kind === 'pad') {
      const m = mameOf('joystick').find(x => x.index === d.n);
      const buttons = m ? m.items.filter(i => /^BUTTON/.test(i)).length : d.pad ? d.pad.buttons.length : 0;
      return [mine(d).name ? d.name : '', `Controller ${d.n}`, d.pad ? 'connected' : 'press a button on it to connect', buttons ? `${buttons} buttons` : '',
              d.pad && d.pad.direct ? t('devices.direct') : ''].filter(Boolean).join(' · ');
    }
    if (d.kind === 'keyboard') { const k = mameOf('keyboard').length; return k > 1 ? `${k} keyboards found, used as one` : 'Any key'; }
    const m = mameOf('mouse')[0];
    return [m ? m.name : '', `${mouseButtons()} buttons`,
            state.target === 'mame' && m ? { off: 'off in MAME', mouse: 'on in MAME as a mouse', gun: 'on in MAME as a light gun' }[mouseMode()] : ''].filter(Boolean).join(' · ');
  };
  // One row per device; clicking a row picks it or puts it back. The tick is there so the choice isn't shown by colour alone.
  // A controller's row also has a light, on while anything on it is pressed, and a button to give it a name of your own.
  $('deviceList').setAttribute('aria-label', t('devices.label'));
  $('deviceList').innerHTML = devices.map(d =>
    `<div class="dev${isSel(d.id) ? ' sel' : ''}"><button type="button" class="pick" data-dev="${d.id}" aria-pressed="${isSel(d.id)}">
     <span class="tick" aria-hidden="true">${isSel(d.id) ? '✓' : ''}</span>${d.kind === 'pad' ? `<span class="light" data-light="${d.id}" aria-hidden="true"></span>` : ''}<b>${esc(d.label)}</b><small title="${esc(detail(d))}">${esc(detail(d))}</small></button>${
     d.kind === 'pad' ? `<button type="button" class="rename" data-rename="${d.id}" title="${esc(t('devices.rename'))}" aria-label="${esc(t('devices.renameNamed', { name: d.label }))}">✎</button>` : ''}</div>`).join('');
}

// Renaming: the row's name becomes a text box. Enter or leaving it saves, Esc puts it back; empty means the name it reports.
export function startRename(d) {
  const row = $('deviceList').querySelector(`[data-dev="${CSS.escape(d.id)}"]`); if (!row) return;
  renaming = d.id;
  const box = document.createElement('input');
  box.className = 'renamebox'; box.maxLength = 40; box.value = mine(d).name || ''; box.placeholder = d.name;
  box.setAttribute('aria-label', t('devices.renameBox', { name: d.name }));
  row.replaceWith(box); box.focus(); box.select();
  let done = false;
  const finish = async keep => {
    if (done) return; done = true; renaming = null;
    if (keep && box.value.trim() !== (mine(d).name || '')) {
      try { await saveDevice(d, { name: box.value.trim() }); } catch (err) { toast(err.message, true); }
    }
    renderDevices(); render();
    const again = $('deviceList').querySelector(`[data-rename="${CSS.escape(d.id)}"]`); if (again) again.focus();
  };
  box.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false);
  });
  box.addEventListener('blur', () => finish(true));
}

// The controller files the user can choose from for a controller, the one found by its name first
export function looksOptions(d) {
  const chosen = mine(d).controller || '', auto = autoDef(d).name;
  const names = [...new Set(cfg.controllers.map(c => c.name))].sort((a, b) => a.localeCompare(b));
  return `<option value=""${chosen ? '' : ' selected'}>${esc(t('devices.looksAuto', { name: auto }))}</option>` +
    names.map(n => `<option value="${esc(n)}"${n === chosen ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
