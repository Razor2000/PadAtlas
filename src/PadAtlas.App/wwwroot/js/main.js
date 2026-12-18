// PadAtlas page. It opens on the players screen: which controller each player plays with (players.js).
// Clicking a device there opens that device's own page: its picture on the left, the controller the
// emulator sees on the right, read live from the emulator's own settings, with lines joining each of
// its controls to what it drives for that player.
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
import { busy, capture, closeCapture, updateMame } from './capture.js';
import { isMame, setConfig } from './config.js';
import { device, devices, padCount, refreshDevices, saveDevice } from './devices.js';
import { showManage } from './emulators.js';
import { learnKeys, needsKeys } from './learn.js';
import { loop } from './live.js';
import { init, loadTarget } from './load.js';
import { defaultPos, renderDevices, startRename } from './panels.js';
import { discard, emuName, keepTheirs, putBack, renderChanges, toggleReview, waiting } from './pending.js';
import { link, playerCount, playersOf, shared, swap, unlink } from './players.js';
import { MANAGE, render } from './render.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { sendsKeys } from './sends.js';
import { $, toast } from './util.js';

// ---- Events ----------------------------------------------------------------------------------
// A controller's controls go with it (automap.js): filled in on the player it joined and taken off
// every other player's controls, so pressing it drives that player alone. All as changes waiting
// for Update. Says what happened, or null for a keyboard or mouse.
// Another emulator than MAME may read a port first, so this waits.
async function follow(key, from, to, ask = true) {
  const d = devices.find(x => x.key === key);
  // The keyboard and the mouse are never filled, but taking them off a player takes their inputs off
  if (!d || (d.kind !== 'pad' && to)) return null;
  const who = n => t('sends.player', { n });
  if (!canFill()) return { n: 0, text: to ? t('players.notFilled', { name: d.label }) : '' };
  // A controller that sends keys can only be filled with the keys PadAtlas has seen it send: the ones
  // still unknown are asked for first (learn.js). Not on a swap, which moves what is already set up.
  if (to && ask && needsKeys(d)) await learnKeys(d);
  let n = 0;
  // A controller that sends keys shares them with the keyboard: the arrow keys it sends are also the
  // player's own keys. Taken off a player and put on no other, its keys stay as that player's keys.
  // Clearing them took a player's arrow keys away with the controller. Moved to another player they
  // do come off, or pressing it would drive both.
  if (to || !sendsKeys(d)) for (const p of from) n += await clear(d, p);
  if (!to) return { n, text: n ? t('players.cleared', { name: d.label, who: who(from[0]), n }) : '' };
  // Its inputs on a player it wasn't linked to (the emulator's own defaults, or a key it sends that
  // another player's control also has) come off too
  const freed = [];
  for (let p = 1; p <= playerCount(); p++) {
    if (p === to || from.includes(p)) continue;
    try { const c = await clear(d, p); if (c) { n += c; freed.push(who(p)); } } catch { /* a port that can't be read keeps what it has */ }
  }
  // One controller for each player: any other on that player comes off it
  const said = [];
  for (const o of devices.filter(x => x.kind === 'pad' && x.key !== key && playersOf(x.key).includes(to))) {
    if (!sendsKeys(o)) n += await clear(o, to);
    unlink(o.key, to); said.push(t('players.bumped', { name: o.label, who: who(to) }));
  }
  const r = await fillTo(d, to, n);
  if (freed.length) said.push(t('players.freed', { name: d.label, list: freed.join(', ') }));
  return { n: r.n, text: [r.text, ...said].join(' ') };
}
async function fillTo(d, to, n) {
  const who = t('sends.player', { n: to });
  const r = await fill(d, to);
  if (r.port) return { n: n + 1, text: t('players.port', { name: d.label, who, emu: emuName() }) };
  n += r.set;
  const text = r.set ? t('players.filled', { name: d.label, who, n: r.set }) : t('players.filledNone', { name: d.label, who });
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

// ---- The two screens --------------------------------------------------------------------------
export function setView(view) {
  state.view = view; save();
  if (capture) closeCapture();
  renderDevices(); render();
}
// Opens a device's own page for player n: its picture, and what it drives for that player. Other
// emulators than MAME read their controls a port at a time.
export function openDevice(d, n) {
  const port = n !== state.player;
  state.player = n; state.device = d.key; setView('detail');
  if (port && !isMame()) loadTarget();
  window.scrollTo(0, 0);
}
$('home').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.unlink) {
    unlink(b.dataset.unlink, +b.dataset.n); say(follow(b.dataset.unlink, [+b.dataset.n], 0)); renderDevices(); render();
  } else if (b.dataset.opendev) {
    // A device's page is for the player it plays as, so one with no player has none yet
    const d = device(b.dataset.opendev), n = +b.dataset.n;
    if (d && n) openDevice(d, n); else if (d) toast(t('players.linkFirst', { name: d.label }), true);
  } else if (b.id === 'swapPlayers') {
    const one = [...(state.players[1] || [])], two = [...(state.players[2] || [])];
    swap(1, 2);
    renderDevices(); render();
    // One at a time: another emulator reads each port before changing it
    say((async () => {
      let n = 0;
      for (const k of one) { const r = await follow(k, [1], 2, false); n += r ? r.n : 0; }
      for (const k of two) { const r = await follow(k, [2], 1, false); n += r ? r.n : 0; }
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
// Under a controller's picture: its buttons back where its controller file puts them, and its buttons
// marked as not pressed yet. Beside its name: a name of your own for it.
$('panels').addEventListener('click', e => {
  const b = e.target.closest('[data-resetlayout], [data-resetfound], [data-rename], [data-learn]'); if (!b || capture) return;
  const d = device(b.dataset.resetlayout || b.dataset.resetfound || b.dataset.rename || b.dataset.learn); if (!d) return;
  if (b.dataset.learn) return void learnKeys(d).then(() => { render(); b.focus(); });
  if (b.dataset.rename) return startRename(d);
  const its = k => k.startsWith(d.key + ':');
  if (b.dataset.resetlayout) for (const k of Object.keys(state.positions)) { if (its(k)) delete state.positions[k]; }
  else for (const k of [...state.confirmed]) if (its(k)) state.confirmed.delete(k);
  save(); render();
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

window.padatlas = { init, state, data, openDevice };
document.body.classList.toggle('home', state.view === 'players');       // settled once the devices are known (render.js)
init();
requestAnimationFrame(loop);
