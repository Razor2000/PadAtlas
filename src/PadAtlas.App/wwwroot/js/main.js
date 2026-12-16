// PadAtlas page: the user's devices on the left, the controller an emulator sees on the right,
// read live from the emulator's own settings, with lines joining each control to what it drives.
//
// A device is a game controller ("joy1", "joy2", numbered as MAME numbers them), the keyboard ("kb")
// or the mouse ("mouse"). A source is "<device>:<control>", where the control is:
//   controller  b0..bN (buttons, 0-based), left/right/up/down (stick as a switch), x/y (stick as an axis)
//   keyboard    the browser's code for the key, for example ControlLeft, KeyA, Numpad0
//
// Nothing here knows a particular controller or emulator: both sides are described by the files in
// the config folder (see config\README.md), which arrive from the app as "cfg".
//   mouse       left/right/middle, x/y (movement)
import './names.js';
import './theme.js';
import { api } from './api.js';
import { canFill, clear, fill } from './automap.js';
import { busy, capture, updateMame } from './capture.js';
import { isMame, setConfig } from './config.js';
import { device, devices, isSel, keyOf, padCount, refreshDevices, saveDevice } from './devices.js';
import { showManage } from './emulators.js';
import { loop } from './live.js';
import { init, loadTarget } from './load.js';
import { defaultPos, panels, renderDevices, startRename } from './panels.js';
import { discard, emuName, keepTheirs, putBack, renderChanges, toggleReview, waiting } from './pending.js';
import { link, playersOf, shared, swap, unlink } from './players.js';
import { MANAGE, render } from './render.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { $, toast } from './util.js';

// ---- Events ----------------------------------------------------------------------------------
$('deviceList').addEventListener('click', e => {
  const named = e.target.closest('[data-rename]');
  if (named) { const d = device(named.dataset.rename); if (d && !capture) startRename(d); return; }
  const row = e.target.closest('[data-dev]'); if (!row) return;
  const id = row.dataset.dev;
  const key = keyOf(id);
  // Ticking a device adds it to the player on show; a controller another player had moves over
  const again = () => { const el = $('deviceList').querySelector(`[data-dev="${CSS.escape(id)}"]`); if (el) el.focus(); };     // the rows are drawn anew
  if (isSel(id)) { unlink(key, state.player); say(follow(key, [state.player], 0), '', again); }
  else {
    const from = link(key, state.player), moved = from.map(p => t('players.moved', { name: device(id).label, from: t('sends.player', { n: p }), to: t('sends.player', { n: state.player }) }));
    say(follow(key, from, state.player), moved.join(' '), again);
  }
  renderDevices(); render(); again();
});

// A controller's controls go with it (automap.js): off the players it left, filled in on the one it
// joined, as changes waiting for Update. Says what happened, or null for a keyboard or mouse.
// Another emulator than MAME may read a port first, so this waits.
async function follow(key, from, to) {
  const d = devices.find(x => x.key === key);
  // The keyboard and the mouse are never filled, but taking them off a player takes their inputs off
  if (!d || (d.kind !== 'pad' && to)) return null;
  const who = n => t('sends.player', { n });
  if (!canFill()) return { n: 0, text: to ? t('players.notFilled', { name: d.label }) : '' };
  let n = 0;
  for (const p of from) n += await clear(d, p);
  if (!to) return { n, text: n ? t('players.cleared', { name: d.label, who: who(from[0]), n }) : '' };
  // One controller for each player: any other on that player comes off it
  const bumped = [];
  for (const o of devices.filter(x => x.kind === 'pad' && x.key !== key && playersOf(x.key).includes(to))) {
    n += await clear(o, to); unlink(o.key, to); bumped.push(t('players.bumped', { name: o.label, who: who(to) }));
  }
  const r0 = await fillTo(d, to, n);
  return bumped.length ? { n: r0.n, text: `${bumped.join(' ')} ${r0.text}` } : r0;
}
async function fillTo(d, to, n) {
  const who = p => t('sends.player', { n: p });
  const r = await fill(d, to);
  if (r.port) return { n: n + 1, text: t('players.port', { name: d.label, who: who(to), emu: emuName() }) };
  n += r.set;
  const text = r.set ? t('players.filled', { name: d.label, who: who(to), n: r.set }) : t('players.filledNone', { name: d.label, who: who(to) });
  return { n, text: r.left.length ? `${text} ${t('players.left', { list: r.left.join(', ') })}` : text };
}
// Says what following did once it has, and draws the page again (again: puts the focus back)
async function say(p, before = '', again = null) {
  let r = null;
  try { r = await p; } catch (e) { toast(e.message, true); }
  const text = [before, r && r.text].filter(Boolean).join(' ');
  if (text) toast(text, false, 8000);
  renderDevices(); render();
  if (again) again();
}

// ---- The players screen ----------------------------------------------------------------------
export function setView(view) {
  state.view = view; save();
  document.body.classList.toggle('home', view === 'players');
  renderDevices(); render();
}
// Opens the detailed view on a player: other emulators than MAME read their controls a port at a time
function openPlayer(n) {
  const port = n !== state.player;
  state.player = n; setView('detail');
  if (port && !isMame()) loadTarget();
  window.scrollTo(0, 0);
}
$('home').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.unlink) {
    unlink(b.dataset.unlink, +b.dataset.n); say(follow(b.dataset.unlink, [+b.dataset.n], 0)); renderDevices(); render();
  } else if (b.dataset.openplayer) openPlayer(+b.dataset.openplayer);
  else if (b.dataset.opendev) {
    const d = device(b.dataset.opendev);
    openPlayer(d ? playersOf(d.key)[0] || state.player : state.player);
  } else if (b.id === 'swapPlayers') {
    const one = [...(state.players[1] || [])], two = [...(state.players[2] || [])];
    swap(1, 2);
    renderDevices(); render();
    // One at a time: another emulator reads each port before changing it
    say((async () => {
      let n = 0;
      for (const k of one) { const r = await follow(k, [1], 2); n += r ? r.n : 0; }
      for (const k of two) { const r = await follow(k, [2], 1); n += r ? r.n : 0; }
      return { n, text: n ? t('players.swapped', { n }) : '' };
    })());
  }
});
// A device's list on the left: the player it plays as. A controller moves there (or comes off, on
// "Not linked"); the keyboard and the mouse are added to the player picked.
$('home').addEventListener('change', e => {
  const s = e.target.closest('select[data-link]'); if (!s) return;
  const key = s.dataset.link, n = +s.value;
  const again = () => { const el = $('home').querySelector(`select[data-link="${CSS.escape(key)}"]`); if (el) el.focus(); };
  if (n) say(follow(key, link(key, n), n), '', again);
  else if (!shared(key)) { const was = playersOf(key); for (const p of was) unlink(key, p); say(follow(key, was, 0), '', again); }
  renderDevices(); render(); again();
});
// Dragging a device's row onto a player links it to that player. A device under a player can be
// dragged to another player (it moves) or back onto the list on the left (it comes off that player).
const DRAG = 'application/x-padatlas-device';
$('home').addEventListener('dragstart', e => {
  const row = e.target.closest('[data-key]'); if (!row) return;
  e.dataTransfer.setData(DRAG, JSON.stringify({ key: row.dataset.key, from: +row.dataset.from || 0 }));
  e.dataTransfer.setData('text/plain', row.dataset.key); e.dataTransfer.effectAllowed = 'move';
  $('home').classList.add('dragging');
});
$('home').addEventListener('dragend', () => { $('home').classList.remove('dragging'); $('home').querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
const dropOn = e => e.target.closest('[data-drop], #homeDevices');
$('home').addEventListener('dragover', e => {
  const zone = dropOn(e); if (!zone) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move'; zone.classList.add('over');
});
$('home').addEventListener('dragleave', e => { const zone = dropOn(e); if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
$('home').addEventListener('drop', e => {
  const zone = dropOn(e); if (!zone) return;
  e.preventDefault(); $('home').classList.remove('dragging'); zone.classList.remove('over');
  let it; try { it = JSON.parse(e.dataTransfer.getData(DRAG)); } catch { it = { key: e.dataTransfer.getData('text/plain'), from: 0 }; }
  if (!it || !it.key) return;
  const to = zone.id === 'homeDevices' ? 0 : +zone.dataset.drop;
  if (!to) {                                  // back onto the list: off the player it was dragged from
    if (!it.from) return;
    unlink(it.key, it.from); say(follow(it.key, [it.from], 0));
  } else if (to === it.from) return;
  else {
    // Dragged from one player to another: the keyboard and the mouse move too, rather than being added
    if (it.from && shared(it.key)) unlink(it.key, it.from);
    const from = link(it.key, to);
    say(follow(it.key, it.from && shared(it.key) ? [it.from] : from, to));
  }
  renderDevices(); render();
});
// Pointing at a device (its row, or its place under a player) picks out its lines
function hoverLinks(key) {
  const box = $('homeCols');
  if ((box.dataset.hover || '') === key) return;
  if (key) box.dataset.hover = key; else delete box.dataset.hover;
  $('homeLines').querySelectorAll('path').forEach(p => p.toggleAttribute('data-hover', p.dataset.key === key));
}
$('homeCols').addEventListener('mouseover', e => { const r = e.target.closest('[data-key]'); hoverLinks(r ? r.dataset.key : ''); });
$('homeCols').addEventListener('mouseleave', () => hoverLinks(''));
$('homeCols').addEventListener('focusin', e => { const r = e.target.closest('[data-key]'); hoverLinks(r ? r.dataset.key : ''); });
$('toPlayers').onclick = () => setView('players');
// The bar of changes waiting for Update
$('changes').addEventListener('click', e => {
  const b = e.target.closest('[data-changes]'); if (!b || busy) return;
  const what = b.dataset.changes;
  if (what === 'update') return updateMame();
  if (what === 'review') toggleReview();
  else if (what === 'discard') discard();
  else if (what === 'putback') putBack();
  else if (what === 'keep') keepTheirs();
  refreshDevices(); renderDevices(); render();
  const again = $('changes').querySelector(`[data-changes="${what}"]`); if (again) again.focus();
});
$('players').addEventListener('click', e => {
  const b = e.target.closest('[data-player]'); if (!b || b.disabled) return;
  state.player = +b.dataset.player; save(); renderDevices();       // each player has its own devices
  if (isMame()) render(); else loadTarget();      // MAME's players all arrive together; other emulators are read a port at a time
});
// "Looks like": the controller file chosen by hand for a controller, or "" to go by its name
$('panels').addEventListener('change', async e => {
  const s = e.target.closest('[data-looks]'), d = s && device(s.dataset.looks);
  if (!d) return;
  try { await saveDevice(d, { controller: s.value }); } catch (err) { toast(err.message, true); }
  renderDevices(); render();
});
// Saves where the buttons have been dragged to as a controller file in the user's config folder
$('panels').addEventListener('click', async e => {
  const b = e.target.closest('[data-savelayout]'), d = b && device(b.dataset.savelayout);
  if (!d || busy) return;
  const at = id => { const p = state.positions[`${d.key}:${id}`] || defaultPos(d, id); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; };
  const count = padCount(d), layout = { stick: at('stick') };
  for (let i = 0; i < count; i++) layout[i + 1] = at(i);
  try {
    const r = await api('controller/save', { name: d.name, buttons: count, layout });
    setConfig(r.config); render();
    toast(`Saved as ${r.file}. To share it, add that file to config\\controllers in the project.`, false, 12000);
  } catch (err) { toast(err.message, true); }
});
// Changes wait for the emulator, type and folder they were made for. Leaving those with changes
// waiting asks first: yes drops them (the other one is read as it is), no stays put.
function leaveChanges() {
  const n = waiting().length;
  if (!n) return true;
  if (!window.confirm(n === 1 ? t('changes.leaveOne', { emu: emuName() }) : t('changes.leaveMany', { emu: emuName(), n }))) { render(); return false; }      // render puts the lists back
  discard(); renderChanges();
  return true;
}
$('targetSel').onchange = () => {
  const v = $('targetSel').value;
  if (v === MANAGE || !v) { render(); if (v) showManage(true); return; }     // render puts the list back on the emulator in use
  if (v === state.target || !leaveChanges()) return;
  state.target = v; save(); renderDevices(); loadTarget();
};
// MAME's waiting changes are for its general controls whichever type is on show; another
// emulator's are for one type
$('typeSel').onchange = () => { if (!isMame() && !leaveChanges()) return; state.type = $('typeSel').value; save(); loadTarget(); };
$('versionSel').onchange = async () => {
  if (!leaveChanges()) return;
  try { Object.assign(data, await api('setpath', { id: state.target, path: $('versionSel').value })); await loadTarget(); }
  catch (err) { toast(err.message, true); render(); }
};
export const loadGame = () => { state.game = $('gameInput').value.trim().toLowerCase(); save(); loadTarget(); };
$('gameLoad').onclick = loadGame;
$('gameInput').addEventListener('keydown', e => { if (e.key === 'Enter') loadGame(); });
$('gameInput').addEventListener('change', loadGame);
$('hideUnconfirmed').onchange = e => { state.hideUnconfirmed = e.target.checked; save(); render(); };
$('showLines').onchange = e => { state.showLines = e.target.checked; save(); };
$('resetFound').onclick = () => { state.confirmed.clear(); save(); render(); };
$('resetLayout').onclick = () => { state.positions = {}; save(); render(); };

window.padatlas = { init, state, data };
document.body.classList.toggle('home', state.view === 'players');
init();
requestAnimationFrame(loop);
