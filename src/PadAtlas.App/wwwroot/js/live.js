// ---- Lines -----------------------------------------------------------------------------------
import { capture, choose, closeCapture } from './capture.js';
import { cfg } from './config.js';
import { hostPads, isSel, padDevices, refreshDevices } from './devices.js';
import { managing, showManage } from './emulators.js';
import { mouseDown, mouseMoved, panels, renderDevices } from './panels.js';
import { render, rows, srcsOf } from './render.js';
import { ctlWent, keyWent, learn, sendsKeys } from './sends.js';
import { data, save, state } from './state.js';
import { $, esc, toast } from './util.js';

export const links = $('links'), wrap = $('wrap');
export function anchorOf(src) {
  const el = document.querySelector(`#panels [data-a~="${CSS.escape(src)}"]`);
  return el && el.getClientRects().length ? el : null;      // hidden buttons have no box
}
export function drawLinks(active) {
  if (!state.showLines) { links.innerHTML = ''; return; }
  const w = wrap.getBoundingClientRect();
  let out = '';
  rows.forEach((r, k) => {
    const d = document.getElementById(r.dst); if (!d) return;
    const dr = d.getBoundingClientRect(), x2 = dr.left + dr.width / 2 - w.left, y2 = dr.top + dr.height / 2 - w.top;
    for (const src of r.srcs) {
      const a = anchorOf(src); if (!a) continue;
      const ar = a.getBoundingClientRect(), x1 = ar.left + ar.width / 2 - w.left, y1 = ar.top + ar.height / 2 - w.top;
      const on = active.has(k) ? ' class="on"' : '', dx = Math.max(60, Math.abs(x2 - x1) * 0.45);
      out += `<path${on} d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}"/><circle${on} cx="${x2}" cy="${y2}" r="4"/>`;
    }
  });
  links.innerHTML = out;
}

// ---- Live input ------------------------------------------------------------------------------
export function hatDir(v) {
  if (v === undefined || v > 1.05 || v < -1.05) return null;
  const dirs = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
  return dirs[Math.round((v + 1) / (2 / 7))] || null;
}
export let hover = -1;         // the row the pointer is over
const heldBefore = {};         // controller id -> what was held on it last frame
export const keysDown = new Set();
export const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
window.addEventListener('keydown', e => {
  const key = e.code in cfg.keys ? e.code : null;
  // maybe sent by a controller: see sends.js. Any key, so a button that sends one MAME keeps for itself (Esc) can be warned about
  if (/^[A-Za-z][A-Za-z0-9]{0,29}$/.test(e.code) && !e.repeat && !typing(e)) keyWent(e.code);
  if (e.key === 'Escape') { if (capture) closeCapture(); else if (managing) showManage(false); return; }
  if (capture) {
    e.preventDefault();
    if (e.repeat || !isSel('kb')) return;
    if (!key) return toast(`That key (${e.code}) isn't in config\\keys.json yet.`, true);
    return choose('kb', key);
  }
  if (typing(e) || !key || !isSel('kb')) return;
  keysDown.add(key);
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();     // don't scroll or move focus while testing keys
});
window.addEventListener('keyup', e => keysDown.delete(e.code));
window.addEventListener('mouseup', () => mouseDown.clear());
window.addEventListener('blur', () => { keysDown.clear(); mouseDown.clear(); });

export function loop() {
  if (refreshDevices()) { renderDevices(); render(); }
  const live = new Set(), connected = [];
  let changed = false;
  for (const d of padDevices()) {
    const pad = d.pad; if (!pad) continue;
    connected.push(d.label);
    if (state.counts[d.key] !== pad.buttons.length) { state.counts[d.key] = pad.buttons.length; changed = true; }
    const confirm = what => { const key = `${d.key}:${what}`; if (!state.confirmed.has(key)) { state.confirmed.add(key); changed = true; } };
    pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) { live.add(`${d.id}:b${i}`); confirm('b' + i); } });
    let x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    d.hat = false;
    if (Math.abs(x) < 0.3 && Math.abs(y) < 0.3) {
      const h = pad.hat ? (pad.hat[0] || pad.hat[1] ? pad.hat : null) : hatDir(pad.axes[9]);
      if (h) { [x, y] = h; d.hat = true; }
    }
    const dx = Math.abs(x) > 0.5 ? Math.sign(x) : 0, dy = Math.abs(y) > 0.5 ? Math.sign(y) : 0;
    if (dx) { live.add(`${d.id}:${dx < 0 ? 'left' : 'right'}`); live.add(d.id + ':x'); }
    if (dy) { live.add(`${d.id}:${dy < 0 ? 'up' : 'down'}`); live.add(d.id + ':y'); }
    if (dx || dy) confirm('stick');
    // What goes down on a controller that sends keys, to be paired with the key that arrives
    if (sendsKeys(d)) {
      const held = new Set(pad.buttons.flatMap((b, i) => b.pressed || b.value > 0.5 ? ['b' + i] : []));
      if (dx) held.add(dx < 0 ? 'left' : 'right');
      if (dy) held.add(dy < 0 ? 'up' : 'down');
      for (const c of held) if (!(heldBefore[d.id] || new Set()).has(c)) ctlWent(d, c);
      heldBefore[d.id] = held;
    }
    const knob = panels[d.id] && panels[d.id].ctls.stick.querySelector('.knob');
    if (knob) knob.style.transform = `translate(calc(-50% + ${dx * 60}%), calc(-50% + ${dy * 60}%))`;
    // Its row in the list lights up while anything on it is used, picked or not, so a controller can be found by pressing it
    const used = dx || dy || pad.buttons.some(b => b.pressed || b.value > 0.5);
    for (const light of document.querySelectorAll(`[data-light="${CSS.escape(d.id)}"]`))     // in the list, and on the players screen
      if (light.classList.contains('on') !== !!used) light.classList.toggle('on', !!used);
  }
  $('dot').classList.toggle('on', connected.length > 0);
  const where = hostPads ? ` plugged into ${esc(data.hostName || 'the computer PadAtlas is running on')}` : '';
  const status = connected.length ? `Connected: <b>${esc(connected.join(', '))}</b>${where}`
    : hostPads ? `No controller is${where}` : 'Press any button on your controller to connect it';
  if ($('statusText').innerHTML !== status) $('statusText').innerHTML = status;
  if (learn()) render();
  if (changed) { save(); render(); }
  if (isSel('kb')) for (const k of keysDown) live.add('kb:' + k);
  if (isSel('mouse')) {
    for (const b of mouseDown) live.add('mouse:' + b);
    if (performance.now() - mouseMoved < 150) { live.add('mouse:x'); live.add('mouse:y'); }
  }

  // Waiting for the user to use the control they want: a controller needs everything released first
  if (capture) {
    const held = [...live].filter(s => s.startsWith('joy') && isSel(s.split(':')[0]) && !/:[xy]$/.test(s));
    if (!capture.armed) { if (!held.length) capture.armed = true; }
    else if (held.length) choose(...held[0].split(':'));
  }

  const active = new Set();
  rows.forEach((r, k) => { if (k === hover || r.srcs.some(s => live.has(s))) active.add(k); });
  const activeSrcs = new Set([...active].flatMap(k => rows[k].srcs));
  document.querySelectorAll('#panels [data-a]').forEach(el => {
    const srcs = srcsOf(el);
    el.classList.toggle('pressed', srcs.some(s => live.has(s)));
    el.classList.toggle('hl', srcs.some(s => activeSrcs.has(s)));
  });
  const pick = capture ? capture.k : -1, pickDst = pick >= 0 && rows[pick] ? rows[pick].dst : null;
  document.querySelectorAll('#target .c').forEach(c => { c.classList.toggle('on', [...active].some(k => rows[k].dst === c.id)); c.classList.toggle('pick', c.id === pickDst); });
  document.querySelectorAll('#mapRows tr').forEach(tr => { tr.classList.toggle('on', active.has(+tr.dataset.k)); tr.classList.toggle('pick', +tr.dataset.k === pick); });
  drawLinks(active);
  requestAnimationFrame(loop);
}

// ---- What the pointer is over ---------------------------------------------------------------
$('panels').addEventListener('pointerover', e => { const el = e.target.closest('[data-a]'); if (!el) return;
  const srcs = (el.dataset.h || el.dataset.a).split(' '); hover = rows.findIndex(r => r.srcs.some(s => srcs.includes(s))); });
$('panels').addEventListener('pointerout', e => { if (e.target.closest('[data-a]')) hover = -1; });
$('target').addEventListener('pointerover', e => { const c = e.target.closest('.c'); if (c) hover = rows.findIndex(r => r.dst === c.id); });
$('target').addEventListener('pointerout', () => { hover = -1; });
$('mapRows').addEventListener('pointerover', e => { const tr = e.target.closest('tr'); if (tr) hover = +tr.dataset.k; });
$('mapRows').addEventListener('pointerout', () => { hover = -1; });
