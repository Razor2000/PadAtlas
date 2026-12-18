// ---- Players: which controller each player plays with -----------------------------------------
// The page opens on the players screen: the controllers on the left, one card for each player the
// emulator has on the right, and a line from each controller to the player it drives. The lines are
// read from the emulator's controls (with the changes waiting for Update): a solid line when the
// controller drives every control of that player it has a button for, a dashed one when only some.
// Clicking a device opens its own page (its picture, the lines and the list of mappings) for the
// player it is linked to: that page shows that one device and that one player, and neither is changed there.
//
// Most of the time a controller plays as one player and a player has one controller: linking one to
// a player moves it there and takes any other controller off that player. The keyboard and the mouse
// are the exception (a light gun set-up, or keys for two players on one keyboard): they can drive
// several players, so they are listed apart and their lines are drawn thinner.
import { api } from './api.js';
import { linkOf } from './automap.js';
import { emuDef, general, isMame, typeDef } from './config.js';
import { devices, KB, MOUSE, mine, mouseMode } from './devices.js';
import { iniRows, portPad } from './ini.js';
import { mamePlayers, mameRows, playerFields } from './mame.js';
import { overlay } from './pending.js';
import { sendsKeys } from './sends.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { $, esc } from './util.js';
import { otherForm } from './xbox.js';

export const shared = key => key === 'kb' || key === 'mouse';
// Whether what is kept for a player (k) is this device. A first install keeps "joy1", the first
// controller, until a real one is seen and it is moved to that controller's key (devices.js).
const same = (k, key) => k === key || (/^joy\d+$/.test(k) && (devices.find(x => x.id === k) || {}).key === key);
// Every player has the keyboard: their keys are their own set, not one keyboard shared between them
const has = (n, key) => key === 'kb' || (state.players[n] || []).some(k => same(k, key));
// The players a device plays as, lowest first
export const playersOf = key => Object.keys(state.players).map(Number).filter(n => has(n, key)).sort((a, b) => a - b);
// How many players the emulator on show has: the players MAME lists controls for (four until they are
// read), or the controller type's number of ports
export const playerCount = () => isMame() ? (mamePlayers().length ? Math.max(...mamePlayers()) : 4) : Math.max(1, (typeDef() || {}).ports || 4);

// Links a device to player n. A controller leaves any other player; says which, so it can be told.
export function link(key, n) {
  const from = shared(key) ? [] : playersOf(key).filter(p => p !== n);
  for (const p of from) state.players[p] = state.players[p].filter(k => !same(k, key));
  if (!has(n, key)) (state.players[n] || (state.players[n] = [])).push(key);
  save();
  return from;
}
export function unlink(key, n) {
  state.players[n] = (state.players[n] || []).filter(k => !same(k, key));
  save();
}
export function swap(a, b) {
  [state.players[a], state.players[b]] = [state.players[b] || [], state.players[a] || []];
  save();
}

// ---- Links read from the emulator's controls ----
// Another emulator than MAME keeps each player's controls in a port of its own: every port is read
// (with the changes waiting on it) for the players screen, again whenever what is waiting changes.
let ports = null, portsKey = '', reading = null;
const portsWanted = () => `${state.target}|${state.type}|${JSON.stringify(state.pending)}|${JSON.stringify(state.written)}`;
export async function readPorts() {
  if (isMame()) return null;
  const key = portsWanted();
  if (ports && portsKey === key) return ports;
  if (reading && reading.key === key) return reading.p;
  const def = emuDef(state.target), count = playerCount();
  const p = (async () => {
    const out = {};
    for (let n = 1; n <= count; n++) {
      try { out[n] = data.pad && data.pad.port === n ? data.pad : overlay(await api('ini/read', { id: def.id, type: state.type, port: n }), false); }
      catch { /* not set up, or no such port: no links for it */ }
    }
    ports = out; portsKey = key; reading = null;
    return out;
  })();
  reading = { key, p };
  return p;
}
const portOf = n => ports && portsKey === portsWanted() ? ports[n] : null;
// Player n's controls as rows, or null when they aren't read yet
function rowsOf(n) {
  if (isMame()) return data.fields ? mameRows(playerFields(n)) : null;
  const pad = portOf(n), def = emuDef(state.target);
  return pad && typeDef() ? iniRows(pad, typeDef(), def.syntax) : null;
}
// How device d is linked to player n (see linkOf), or undefined when that can't be read yet.
// RetroArch names each port's controller and keeps its buttons in a profile of its own: a controller
// drives the port that names it.
export function linkTo(d, n) {
  if (!isMame() && (emuDef(state.target) || {}).syntax && emuDef(state.target).syntax.style === 'perDevice' && d.kind === 'pad' && !sendsKeys(d)) {
    const pad = portOf(n);
    return pad ? (portPad(pad) === d ? { full: true, used: 0, of: 0 } : null) : undefined;
  }
  const rows = rowsOf(n);
  return rows ? linkOf(d, rows) : undefined;
}
// Makes who plays with what match the emulator's controls: a controller is on the players it drives
// and no other; the keyboard and the mouse are also on the players they drive (and stay on the ones
// they were put on, so their keys can be mapped there). Says whether the links could be read.
// A controller that drives nothing yet (one game's controls, or buttons whose keys aren't learnt) stays
// on the player the user put it on, so its own page can be opened to set its buttons there.
function syncLinks(ns) {
  if (!ns.length || rowsOf(1) === null) return false;
  for (const d of devices) {
    if (d.kind === 'pad' && !d.real && !d.pad) continue;      // not connected: kept as it was
    // One that sends keys is on the players the user put it on: the keys it sends are the keyboard's
    // too, so a player's own keys would put it on that player, and back there after it was taken off
    if (sendsKeys(d)) continue;
    const read = ns.map(n => [n, linkTo(d, n)]).filter(([, on]) => on !== undefined);
    const drives = read.some(([, on]) => on);
    for (const [n, on] of read) {
      if (on && !has(n, d.key)) (state.players[n] || (state.players[n] = [])).push(d.key);
      else if (!on && drives && d.kind === 'pad' && has(n, d.key)) state.players[n] = state.players[n].filter(k => !same(k, d.key));
    }
  }
  save();
  return true;
}

// Which of the two screens shows. A device's own page needs its device, linked to its player: one
// that isn't there any more (unplugged, or taken off that player) goes back to the players screen.
// With no device named (a game given on the command line), the first one that player has. Says
// whether the screen on show changed.
export function settleView() {
  // Not while the emulator's controls are being read: who plays with what there isn't known yet
  if (state.view === 'detail' && !document.body.classList.contains('loading')) {
    const mine = () => devices.filter(d => has(state.player, d.key));
    const there = () => mine().some(d => d.key === state.device);
    // The links are kept for each emulator and controller type: after choosing another, they are
    // read from its controls before giving up on the device
    if (!there()) syncLinks([...Array(playerCount()).keys()].map(i => i + 1));
    if (!there()) {
      state.device = state.device ? '' : (mine()[0] || {}).key || '';
      if (!state.device) state.view = 'players';
      save();
    }
  }
  const home = state.view === 'players', changed = document.body.classList.contains('home') !== home;
  document.body.classList.toggle('home', home);
  return changed;
}
// The device whose own page is on show, or null on the players screen
export const shown = () => state.view === 'detail' && devices.find(d => d.key === state.device) || null;
export const playerWord = n => isMame() ? t('sends.player', { n }) : t('sends.port', { n });

// The name to show for a device by its key: the device's own label when it is here, else what was saved about it
const nameOf = key => {
  const d = devices.find(x => x.key === key);
  if (d) return d.label;
  const m = data.devices[key] || {};
  return m.name || m.seen || (key.startsWith('name:') ? key.slice(5) : t('players.unknown'));      // a controller known only by its name
};

// Whether the mouse is listed. MAME puts its buttons on player 1's first three for every game, used
// or not, so on MAME's general controls it is listed only for a type that says it uses it (the light
// gun). For one game, when the game has it and MAME's mouse is switched on. Elsewhere, when a port
// has it.
function mouseShown(ns) {
  if ((typeDef() || {}).mouse) return true;
  if (isMame() && (general() || mouseMode() === 'off')) return false;
  return ns.some(n => linkTo(MOUSE, n));
}

export function renderHome() {
  const count = playerCount(), ns = [...Array(count).keys()].map(i => i + 1);
  const word = playerWord;
  if (!isMame() && document.body.classList.contains('home') && portsKey !== portsWanted()) readPorts().then(() => { if (document.body.classList.contains('home')) renderHome(); });
  const read = document.body.classList.contains('home') && syncLinks(ns);
  const mouse = read && mouseShown(ns);
  const linkText = (d, n) => {
    const on = read && linkTo(d, n);
    return !on ? '' : on.full ? t('players.linkFull') : t('players.linkPart', { n: on.used, of: on.of });
  };
  const row = d => {
    const on = playersOf(d.key).filter(n => n <= count), many = shared(d.key);
    const what = d.kind === 'pad' ? [mine(d).name ? d.name : '', d.pad || d.real ? '' : t('players.notConnected')].filter(Boolean).join(' · ')
      : on.length ? on.map(word).join(', ') : t('players.shared');
    // A controller plays as one player, picked here; the keyboard and the mouse are added to one more at a time
    const opts = many
      ? [`<option value="">${esc(on.length ? t('players.addOne') : t('players.notLinked'))}</option>`,
         ...ns.filter(n => !on.includes(n)).map(n => `<option value="${n}">${esc(t('players.addTo', { who: word(n) }))}</option>`)]
      : [`<option value=""${on.length ? '' : ' selected'}>${esc(t('players.notLinked'))}</option>`,
         ...ns.map(n => `<option value="${n}"${on[0] === n ? ' selected' : ''}>${esc(word(n))}</option>`)];
    return `<div class="hdev${on.length ? ' linked' : ''}${many ? ' kbm' : ''}" role="listitem" draggable="true" data-key="${esc(d.key)}">${d.kind === 'pad' ? `<span class="light" data-light="${d.id}" aria-hidden="true"></span>` : '<span class="nolight"></span>'}
      <button type="button" class="open" data-opendev="${d.id}" data-n="${on[0] || 0}" title="${esc(t('players.openDevice'))}"><b>${esc(d.label)}</b><small>${esc(what)}</small></button>
      <select class="playas" data-link="${esc(d.key)}" aria-label="${esc(t('players.playsAs', { name: d.label }))}">${opts.join('')}</select><span class="pin" aria-hidden="true"></span></div>`;
  };
  // Left: the controllers, then the keyboard and the mouse apart
  // The keyboard isn't in the list: each player's keys are on their card. The mouse is, where it is used.
  const pads = devices.filter(d => !shared(d.key)), kbm = devices.filter(d => d.key === 'mouse' && mouse);
  $('homeDevices').innerHTML = pads.map(row).join('')
    + (kbm.length ? `<div class="hsub" role="presentation">${esc(t('players.mouseHead'))}</div>${kbm.map(row).join('')}` : '');
  // Right: one card for each player the emulator has, with the devices linked to it. A device can be
  // dragged from one player to another, or back onto the list on the left to take it off. Its name
  // opens its own page for that player.
  $('homePlayers').innerHTML = ns.map(n => {
    // A key from before keys (joy1) is the controller with that number until a real one is seen
    const keys = [...new Set((state.players[n] || []).map(k => (devices.find(x => x.id === k && /^joy\d+$/.test(k)) || { key: k }).key))]
      .filter(k => k !== 'kb' && (k !== 'mouse' || mouse))
      .filter(k => devices.some(x => x.key === k) || !otherForm(k, nameOf(k)))      // one controller, shown once (xbox.js)
      .sort((a, b) => shared(a) - shared(b));
    const items = keys.map(k => {
      const d = devices.find(x => x.key === k), how = d && !shared(k) ? linkText(d, n) : '';
      return `<li draggable="true" class="${shared(k) ? 'kbm' : ''}" data-key="${esc(k)}" data-from="${n}">${d && d.kind === 'pad' ? `<span class="light" data-light="${d.id}" aria-hidden="true"></span>` : '<span class="nolight"></span>'}${d ? `<button type="button" class="open" data-opendev="${d.id}" data-n="${n}" title="${esc(t('players.openDevice'))}">${esc(nameOf(k))}</button>`
          : `<span class="gone">${esc(nameOf(k))} (${esc(t('players.notConnected'))})</span>`}${how ? `<small>${esc(how)}</small>` : ''}
        <button type="button" class="unlink" data-unlink="${esc(k)}" data-n="${n}" aria-label="${esc(t('players.unlink', { name: nameOf(k), who: word(n) }))}" title="${esc(t('players.unlink', { name: nameOf(k), who: word(n) }))}">×</button></li>`;
    }).join('');
    // Their keys come first, and are always there: the entry opens the keyboard's page for this player
    const keyed = read && linkTo(KB, n);
    const own = `<li class="keys" data-key="kb"><span class="nolight"></span><button type="button" class="open" data-opendev="kb" data-n="${n}" title="${esc(t('players.openKeys'))}">${esc(t('players.keys'))}</button>${
      keyed ? `<small>${esc(t('players.keysCount', { n: keyed.used }))}</small>` : ''}</li>`;
    return `<section class="pcard" data-drop="${n}"><span class="pin" aria-hidden="true"></span><h3>${esc(word(n))}</h3>
      <ul>${own}${items}</ul>${keys.length ? '' : `<p class="empty">${esc(t('players.empty'))}</p>`}</section>`;
  }).join('');
  $('swapPlayers').textContent = isMame() ? t('players.swap') : t('players.swapPorts');
  $('swapPlayers').hidden = count < 2;
  // One game's controls are written as they are changed, so linking there only links
  $('homeDevHead').textContent = t('players.devices');
  $('homeDevHint').textContent = isMame() && !general() ? t('players.hintGame') : t('players.devicesHint');
  $('homePlayersHead').textContent = t('players.players');
  drawLinks(read);
}

// ---- The lines from each device to the players it drives ----
// Solid: every control it could fill; dashed: only some. The keyboard and the mouse have none: they
// often drive every player, and their lines hid the controllers' own. Their rows name their players.
export function drawLinks(read = true) {
  const svg = $('homeLines'), box = $('homeCols');
  if (!svg || !box || !document.body.classList.contains('home')) return;
  const at = box.getBoundingClientRect();
  svg.setAttribute('width', at.width); svg.setAttribute('height', at.height);
  const paths = [];
  const cards = [...$('homePlayers').querySelectorAll('.pcard')];
  for (const card of cards) {
    const n = +card.dataset.drop, c = card.getBoundingClientRect();
    const items = [...card.querySelectorAll('li[data-key]')];
    items.forEach(li => {
      const key = li.dataset.key, d = devices.find(x => x.key === key);
      const from = $('homeDevices').querySelector(`.hdev[data-key="${CSS.escape(key)}"]`);
      if (!d || !from || shared(key)) return;       // the keyboard and the mouse say who they are on in words
      const on = read ? linkTo(d, n) : null;
      const r = from.getBoundingClientRect(), i = li.getBoundingClientRect();
      const x1 = r.right - at.left, y1 = r.top + r.height / 2 - at.top, x2 = c.left - at.left, y2 = i.top + i.height / 2 - at.top;
      const mid = (x1 + x2) / 2;
      const cls = [on && !on.full ? 'part' : '', !on ? 'unread' : ''].filter(Boolean).join(' ');
      paths.push(`<path class="${cls}" data-key="${esc(key)}" d="M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}"/>`);
    });
  }
  svg.innerHTML = paths.join('');
}
window.addEventListener('resize', () => drawLinks());
