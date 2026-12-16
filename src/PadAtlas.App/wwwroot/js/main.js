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
import { discard, keepTheirs, putBack, toggleReview } from './pending.js';
import { link, playersOf, swap, unlink } from './players.js';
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
  if (isSel(id)) { unlink(key, state.player); say(follow(key, [state.player], 0)); }
  else {
    const from = link(key, state.player), moved = from.map(p => t('players.moved', { name: device(id).label, from: t('sends.player', { n: p }), to: t('sends.player', { n: state.player }) }));
    say(follow(key, from, state.player), moved.join(' '));
  }
  renderDevices(); render();
  const again = $('deviceList').querySelector(`[data-dev="${CSS.escape(id)}"]`); if (again) again.focus();     // the rows are drawn anew
});

// A controller's controls go with it (automap.js): off the players it left, filled in on the one it
// joined, as changes waiting for Update. Says what happened, or null for a keyboard or mouse.
function follow(key, from, to) {
  const d = devices.find(x => x.key === key);
  if (!d || d.kind !== 'pad') return null;
  const who = n => t('sends.player', { n });
  if (!canFill()) return { n: 0, text: to ? t('players.notFilled', { name: d.label }) : '' };
  let n = 0;
  for (const p of from) n += clear(d, p);
  if (!to) return { n, text: n ? t('players.cleared', { name: d.label, who: who(from[0]), n }) : '' };
  const r = fill(d, to);
  n += r.set;
  const text = r.set ? t('players.filled', { name: d.label, who: who(to), n: r.set }) : t('players.filledNone', { name: d.label, who: who(to) });
  return { n, text: r.left.length ? `${text} ${t('players.left', { list: r.left.join(', ') })}` : text };
}
const say = (r, before = '') => { const text = [before, r && r.text].filter(Boolean).join(' '); if (text) toast(text, false, 8000); };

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
  if (b.dataset.link) {       // a player's number on a device's row: links it, or takes it off when it was on
    const key = b.dataset.link, n = +b.dataset.n;
    if (b.getAttribute('aria-pressed') === 'true') { unlink(key, n); say(follow(key, [n], 0)); } else say(follow(key, link(key, n), n));
    renderDevices(); render();
    const again = $('home').querySelector(`[data-link="${CSS.escape(key)}"][data-n="${n}"]`); if (again) again.focus();
  } else if (b.dataset.unlink) {
    unlink(b.dataset.unlink, +b.dataset.n); say(follow(b.dataset.unlink, [+b.dataset.n], 0)); renderDevices(); render();
  } else if (b.dataset.openplayer) openPlayer(+b.dataset.openplayer);
  else if (b.dataset.opendev) {
    const d = device(b.dataset.opendev);
    openPlayer(d ? playersOf(d.key)[0] || state.player : state.player);
  } else if (b.id === 'swapPlayers') {
    const one = [...(state.players[1] || [])], two = [...(state.players[2] || [])];
    swap(1, 2);
    const n = [...one.map(k => follow(k, [1], 2)), ...two.map(k => follow(k, [2], 1))].reduce((s, r) => s + (r ? r.n : 0), 0);
    if (n) toast(t('players.swapped', { n }), false, 6000);
    renderDevices(); render();
  }
});
// Dragging a device's row onto a player links it to that player
$('home').addEventListener('dragstart', e => {
  const row = e.target.closest('[data-key]'); if (!row) return;
  e.dataTransfer.setData('text/plain', row.dataset.key); e.dataTransfer.effectAllowed = 'move';
});
$('home').addEventListener('dragover', e => {
  const card = e.target.closest('[data-drop]'); if (!card) return;
  e.preventDefault(); card.classList.add('over');
});
$('home').addEventListener('dragleave', e => { const card = e.target.closest('[data-drop]'); if (card && !card.contains(e.relatedTarget)) card.classList.remove('over'); });
$('home').addEventListener('drop', e => {
  const card = e.target.closest('[data-drop]'), key = e.dataTransfer.getData('text/plain'); if (!card || !key) return;
  e.preventDefault(); card.classList.remove('over');
  say(follow(key, link(key, +card.dataset.drop), +card.dataset.drop)); renderDevices(); render();
});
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
$('targetSel').onchange = () => {
  const v = $('targetSel').value;
  if (v === MANAGE || !v) { render(); if (v) showManage(true); return; }     // render puts the list back on the emulator in use
  state.target = v; save(); renderDevices(); loadTarget();
};
$('typeSel').onchange = () => { state.type = $('typeSel').value; save(); loadTarget(); };
$('versionSel').onchange = async () => {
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
