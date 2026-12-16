// ---- Players: which controller each player plays with -----------------------------------------
// The page opens on the players screen: the devices on the left, each with the player it plays as,
// and the players on the right with their devices. Clicking a device or a player opens the detailed
// view (the pictures, the lines and the list of mappings) for that player.
//
// A controller belongs to one player: linking it to another moves it. The keyboard and the mouse
// can belong to several, since each player uses different keys or buttons on them.
import { isMame, typeDef } from './config.js';
import { devices, mine } from './devices.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { $, esc } from './util.js';

export const shared = key => key === 'kb' || key === 'mouse';
// Whether what is kept for a player (k) is this device. A first install keeps "joy1", the first
// controller, until a real one is seen and it is moved to that controller's key (devices.js).
const same = (k, key) => k === key || (/^joy\d+$/.test(k) && (devices.find(x => x.id === k) || {}).key === key);
const has = (n, key) => (state.players[n] || []).some(k => same(k, key));
// The players a device plays as, lowest first
export const playersOf = key => Object.keys(state.players).map(Number).filter(n => has(n, key)).sort((a, b) => a - b);
// How many players the emulator on show has: four, or its number of ports
export const playerCount = () => isMame() ? 4 : Math.max(1, Math.min(4, (typeDef() || {}).ports || 4));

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

// The name to show for a device by its key: the device's own label when it is here, else what was saved about it
const nameOf = key => {
  const d = devices.find(x => x.key === key);
  if (d) return d.label;
  const m = data.devices[key] || {};
  return m.name || m.seen || (key.startsWith('name:') ? key.slice(5) : t('players.unknown'));      // a controller known only by its name
};

export function renderHome() {
  const count = playerCount(), ns = [...Array(count).keys()].map(i => i + 1);
  const word = n => isMame() ? t('sends.player', { n }) : t('sends.port', { n });
  // Left: each device, with a button for each player it can play as
  $('homeDevices').innerHTML = devices.map(d => {
    const on = playersOf(d.key);
    const what = d.kind === 'pad' ? [mine(d).name ? d.name : '', d.pad ? '' : t('players.notConnected')].filter(Boolean).join(' · ')
      : t('players.shared');
    return `<div class="hdev" role="listitem" draggable="true" data-key="${esc(d.key)}">${d.kind === 'pad' ? `<span class="light" data-light="${d.id}" aria-hidden="true"></span>` : '<span class="nolight"></span>'}
      <button type="button" class="open" data-opendev="${d.id}" title="${esc(t('players.openDevice'))}"><b>${esc(d.label)}</b><small>${esc(what)}</small></button>
      <span class="playas" role="group" aria-label="${esc(t('players.playsAs', { name: d.label }))}">${ns.map(n =>
        `<button type="button" data-link="${esc(d.key)}" data-n="${n}" aria-pressed="${on.includes(n)}" aria-label="${esc(word(n))}">${n}</button>`).join('')}</span></div>`;
  }).join('');
  // Right: each player, with its devices
  $('homePlayers').innerHTML = ns.map(n => {
    // A key from before keys (joy1) is the controller with that number until a real one is seen
    const keys = [...new Set((state.players[n] || []).map(k => (devices.find(x => x.id === k && /^joy\d+$/.test(k)) || { key: k }).key))];
    const items = keys.map(k => {
      const d = devices.find(x => x.key === k);
      return `<li>${d && d.kind === 'pad' ? `<span class="light" data-light="${d.id}" aria-hidden="true"></span>` : '<span class="nolight"></span>'}<span class="${d ? '' : 'gone'}">${esc(nameOf(k))}${d ? '' : ` (${esc(t('players.notConnected'))})`}</span>
        <button type="button" class="unlink" data-unlink="${esc(k)}" data-n="${n}" aria-label="${esc(t('players.unlink', { name: nameOf(k), who: word(n) }))}" title="${esc(t('players.unlink', { name: nameOf(k), who: word(n) }))}">×</button></li>`;
    }).join('');
    return `<section class="pcard" data-drop="${n}"><button type="button" class="open" data-openplayer="${n}" title="${esc(t('players.openPlayer'))}">${esc(word(n))}</button>
      ${keys.length ? `<ul>${items}</ul>` : `<p class="empty">${esc(t('players.empty'))}</p>`}</section>`;
  }).join('');
  $('swapPlayers').textContent = isMame() ? t('players.swap') : t('players.swapPorts');
  $('swapPlayers').hidden = count < 2;
  $('homeDevHead').textContent = t('players.devices'); $('homeDevHint').textContent = t('players.devicesHint');
  $('homePlayersHead').textContent = t('players.players');
  $('toPlayers').textContent = t('players.back');
  $('detailHint').textContent = t('players.detailHint', { who: word(state.player) });
}
