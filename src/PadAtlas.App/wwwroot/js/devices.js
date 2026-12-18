// ---- Devices ---------------------------------------------------------------------------------
import { api } from './api.js';
import { cfg, emuDef, keyLabel } from './config.js';
import { data, save, state } from './state.js';
import { xboxSeen } from './xbox.js';
import { $, fill } from './util.js';

// A device has two ids. "id" is for this session: joy1, joy2… as MAME numbers the controllers, which is
// what an emulator's mapping names. "key" is what is saved for it (its name, layout, the buttons found):
// "vendor:product" from its USB IDs, or "name:" and its name when those aren't known, with "#2", "#3"
// for a second and third of the same model. Windows can number the controllers differently next time;
// the key stays. "label" is what it is called on the page: the user's name for it, or the one it reports.
export const KB = { id: 'kb', key: 'kb', kind: 'keyboard', name: 'Keyboard', label: 'Keyboard' };
export const MOUSE = { id: 'mouse', key: 'mouse', kind: 'mouse', name: 'Mouse', label: 'Mouse' };
export let devices = [KB, MOUSE], devSig = '', devSeen = null;
export const padName = p => p.id.replace(/\s*\(.*\)\s*$/, '').trim() || 'Controller';
// "vendor:product" from what PadAtlas read, or from the browser's id for a controller ("… (Vendor: 1234 Product: 5678)")
export function idsOf(p) {
  if (!p) return null;
  if (p.vendor && p.product) return `${p.vendor}:${p.product}`.toLowerCase();
  const m = p.id.match(/Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})/i);
  return m ? `${m[1]}:${m[2]}`.toLowerCase() : null;
}
export const device = id => devices.find(d => d.id === id);
export const keyOf = id => (device(id) || { key: id }).key;
// Whether it is the device whose own page is on show (state.device): the one drawn there, and the only
// one an input is taken from
export const isSel = id => state.view === 'detail' && !!state.device && keyOf(id) === state.device;
export const mine = d => data.devices[d.key] || {};      // what the user has said about it
export const padDevices = () => devices.filter(d => d.kind === 'pad');
// Every player's list of devices, for every emulator and controller type (state.js)
const allLinks = () => Object.values(state.links).flatMap(players => Object.values(players));

// A browser only sees the controllers of the device it is on. When the page is open on another device
// than the one PadAtlas is running on, the controllers plugged in there are asked for instead.
// ?input=host or ?input=browser in the address chooses one or the other.
export let hostPads = null;
export const useHost = () => {
  const asked = new URLSearchParams(location.search).get('input');
  if (!data.hostInput || data.canBrowse !== false || asked === 'browser') return false;
  return asked === 'host' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
};
const asPad = p => ({ id: p.name, vendor: p.vendor, product: p.product, hat: p.hat, axes: p.axes, direct: p.direct,
  buttons: p.buttons.map(b => ({ pressed: b, value: b ? 1 : 0 })) });
export async function watchHost() {
  for (;;) {
    try { hostPads = (await api('input')).pads.map(asPad); } catch { hostPads = []; }
    await new Promise(r => setTimeout(r, 50));
  }
}
// The controllers PadAtlas reads itself (a Steam Controller without Steam) are added to the browser's own,
// unless ?input=browser asks for the browser's alone. Looked for once a second, and read as often as the browser's once one is there.
export const useDirect = () => !!data.hostInput && new URLSearchParams(location.search).get('input') !== 'browser';
export let directPads = [];
export async function watchDirect() {
  for (;;) {
    try {
      const r = await api('input/direct');
      directPads = r.pads.map(asPad);
      // Whether a Steam Controller is, or could be, shown to Windows as an Xbox controller instead
      xboxSeen(r.xbox, directPads);
    } catch { directPads = []; }
    await new Promise(r => setTimeout(r, directPads.length ? 50 : 1000));
  }
}

// Controllers are numbered as MAME numbers them when it has told us; ones only the browser sees come after
export function refreshDevices() {
  const pads = hostPads || [...[...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean), ...directPads];
  const joys = (data.mameDevices || []).filter(d => d.class === 'joystick').sort((a, b) => a.index - b.index);
  const list = joys.map(j => ({ id: 'joy' + j.index, kind: 'pad', n: j.index, name: j.name, pad: null }));
  const free = [...pads];
  for (const d of list) { const i = free.findIndex(p => padName(p) === d.name); if (i >= 0) d.pad = free.splice(i, 1)[0]; }
  // Failing a name, a guess by order (a browser can name a controller differently from MAME). Never one
  // PadAtlas reads itself: MAME doesn't see those, so it can't be any of MAME's. Without this, a Steam
  // Controller took the place of an arcade stick the browser hadn't been shown yet.
  for (const d of list) {
    const i = d.pad ? -1 : free.findIndex(p => !p.direct);
    if (i >= 0) d.pad = free.splice(i, 1)[0];
  }
  let n = list.reduce((m, d) => Math.max(m, d.n), 0);
  for (const p of free) { n++; list.push({ id: 'joy' + n, kind: 'pad', n, name: padName(p), pad: p }); }
  if (!list.length) {
    const syn = emuDef(state.target).syntax || {};
    const known = ((data.pad && data.pad.knownDevices) || []).find(k => k !== syn.keyboardDevice && k !== syn.mouseDevice);
    list.push({ id: 'joy1', kind: 'pad', n: 1, name: known ? known.replace(/^.*\//, '') : 'Controller 1', pad: null });
  }
  nameDevices(list);
  devices = [...list, KB, MOUSE];
  const sig = devices.map(d => `${d.id}|${d.key}|${d.label}|${d.pad ? d.pad.buttons.length : '-'}`).join(';');
  const changed = sig !== devSig || devSeen !== data.mameDevices; devSig = sig; devSeen = data.mameDevices;
  return changed;
}
// Gives each controller its key and label. The IDs of one seen before are remembered by its name, so
// it keeps its key while only MAME's list names it (unplugged, or not pressed yet).
function nameDevices(list) {
  const kept = Object.entries(data.devices);
  let learnt = false;
  for (const d of list) {
    const ids = idsOf(d.pad), lower = d.name.toLowerCase();
    if (ids) {
      // One pair of IDs is one model: a name that had them by mistake loses them
      for (const [other, was] of Object.entries(state.seenIds)) if (was === ids && other !== lower) { delete state.seenIds[other]; learnt = true; }
      if (state.seenIds[lower] !== ids) { state.seenIds[lower] = ids; learnt = true; moveKey('name:' + lower, ids); }
    }
    const known = kept.find(([, v]) => v.seen && v.seen.toLowerCase() === lower);
    d.base = ids || state.seenIds[lower] || (known && known[0].replace(/#\d+$/, '')) || 'name:' + lower;
    d.real = !!d.pad || (data.mameDevices || []).some(j => j.class === 'joystick' && j.index === d.n);
  }
  for (const d of list) {
    const k = list.filter(x => x.base === d.base && x.n < d.n).length;
    d.key = k ? `${d.base}#${k + 1}` : d.base;
  }
  const called = new Map(list.map(d => [d, mine(d).name || d.name]));
  for (const d of list) {     // two that are called the same get a number each
    const same = list.filter(x => called.get(x) === called.get(d));
    d.label = same.length > 1 ? `${called.get(d)} ${same.indexOf(d) + 1}` : called.get(d);
  }
  if (state.legacy) moveLegacy(list);
  if (learnt) save();
}
// A controller known only by its name until now (MAME named it before it was pressed here) has its IDs:
// what was saved under its name goes with it. Its first, and any second or third of the same model.
function moveKey(from, to) {
  const keyed = k => k === from || k.startsWith(from + ':') || k.startsWith(from + '#');
  const moved = k => to + k.slice(from.length);
  for (const [k, v] of Object.entries(state.positions)) if (keyed(k)) { if (!(moved(k) in state.positions)) state.positions[moved(k)] = v; delete state.positions[k]; }
  for (const k of [...state.confirmed]) if (keyed(k)) { state.confirmed.add(moved(k)); state.confirmed.delete(k); }
  for (const k of Object.keys(state.counts)) if (keyed(k)) { if (!(moved(k) in state.counts)) state.counts[moved(k)] = state.counts[k]; delete state.counts[k]; }
  for (const list of allLinks()) list.forEach((k, i) => { if (keyed(k)) list[i] = moved(k); });
  if (keyed(state.device)) state.device = moved(state.device);
  // and the user's name for it, kept in the settings
  for (const [k, v] of Object.entries(data.devices)) if (keyed(k) && !(moved(k) in data.devices)) {
    data.devices[moved(k)] = v; delete data.devices[k];
    api('device/save', { key: moved(k), name: v.name || '', controller: v.controller || '', seen: v.seen || '', keys: v.keys || {} })
      .then(() => api('device/save', { key: k, name: '', controller: '', keys: {} })).catch(() => {});
  }
}
// From before keys: what was saved under joy1, joy2… is copied to the key of the controller with that
// number now. The old entries go once a real controller is in the list, which is the best guess there is.
function moveLegacy(list) {
  const old = id => k => k.startsWith(id + ':');
  for (const d of list) {
    const from = 'joy' + d.n, at = old(from), to = k => d.key + k.slice(from.length);
    for (const [k, v] of Object.entries(state.positions)) if (at(k) && !(to(k) in state.positions)) state.positions[to(k)] = v;
    for (const k of [...state.confirmed]) if (at(k)) state.confirmed.add(to(k));
    if (from in state.counts && !(d.key in state.counts)) state.counts[d.key] = state.counts[from];
    for (const list of allLinks()) if (list.includes(from) && !list.includes(d.key)) list.push(d.key);
  }
  if (!list.some(d => d.real)) return;
  const joy = k => /^joy\d+(:|$)/.test(k);
  for (const k of Object.keys(state.positions)) if (joy(k)) delete state.positions[k];
  for (const k of [...state.confirmed]) if (joy(k)) state.confirmed.delete(k);
  for (const k of Object.keys(state.counts)) if (joy(k)) delete state.counts[k];
  for (const players of Object.values(state.links)) for (const [p, list] of Object.entries(players)) players[p] = list.filter(k => !joy(k));
  state.legacy = false;
  save();
}
// Keeps the user's name for a controller (empty for the one it reports) and the controller file chosen for it
export async function saveDevice(d, change) {
  const now = { name: mine(d).name || '', controller: mine(d).controller || '', ...change };
  const r = await api('device/save', { key: d.key, name: now.name, controller: now.controller, seen: d.name });
  data.devices = r.devices || {};
  refreshDevices();
}

export const sameNameIndex = d => padDevices().filter(x => x.name === d.name && x.n < d.n).length;
// Whether the browser says a controller is numbered the standard way, which on Windows is one read
// through XInput: an Xbox controller, or one shown as one
export const isStandard = d => !!(d.pad && d.pad.mapping === 'standard');
// An emulator's syntax as it is for one controller: "standardPad" says what differs for a standard one
export function padSyn(syn, d) {
  if (!syn.standardPad || !isStandard(d)) return syn;
  const out = { ...syn };
  for (const [k, v] of Object.entries(syn.standardPad)) if (v != null) out[k] = v;
  return out;
}
// The name an "ini" emulator gives a device, from the syntax in its config file
export function iniDevice(d) {
  const all = emuDef(state.target).syntax;
  if (d.kind === 'keyboard') return all.keyboardDevice;
  if (d.kind === 'mouse') return all.mouseDevice;
  const syn = padSyn(all, d), k = sameNameIndex(d);
  // {x0}: its number, from 0, among the controllers of its own sort (standard, or not)
  const x0 = padDevices().filter(x => isStandard(x) === isStandard(d) && x.n < d.n).length;
  const known = ((data.pad && data.pad.knownDevices) || []).find(x => x.endsWith('/' + d.name));
  return known && k === 0 ? known : fill(syn.padDevice, { index0: k, index1: k + 1, name: d.name, n: d.n, n0: d.n - 1, x0 });
}

// The config file for a controller: the one whose "match" fits the most of its name ("*" fits anything)
// unless the user has chosen one for it ("Looks like…")
export function ctrlDef(d) {
  const chosen = d.key && mine(d).controller && cfg.controllers.find(c => c.name === mine(d).controller);
  return chosen || autoDef(d);
}
export function autoDef(d, only = () => true) {
  const name = d.name.toLowerCase();
  let best = null, fit = -1;
  for (const c of cfg.controllers.filter(only)) for (const m of c.match) {
    const f = m === '*' ? 0 : name.includes(m.toLowerCase()) ? m.length : -1;
    if (f > fit) { best = c; fit = f; }
  }
  return best || { name: d.name, buttons: 12, layout: {}, labels: {} };
}
// The file that says what a controller's buttons are for ("roles") and whether it is an arcade stick.
// A file PadAtlas saved for a layout moved by hand has only the layout: then the best fit among the
// files that do say, so a Picade whose layout was changed is still filled as a Picade. Linking it
// filled nothing before this.
export function roleDef(d) {
  const c = ctrlDef(d), says = x => x.roles && Object.keys(x.roles).length > 0;
  if (says(c)) return c;
  const other = autoDef(d, says);
  return says(other) ? other : c;
}
export const padCount = d => state.counts[d.key] || ctrlDef(d).buttons;

export function ctlLabel(devId, ctl) {
  const d = device(devId);
  if (devId === 'kb') return 'Key ' + keyLabel(ctl);
  if (devId === 'mouse') return { left: 'Mouse left button', right: 'Mouse right button', middle: 'Mouse middle button', b4: 'Mouse button 4', b5: 'Mouse button 5',
                                  x: 'Mouse left / right', y: 'Mouse up / down' }[ctl];
  const who = padDevices().length > 1 && d ? `${d.label}: ` : '';
  // A controller that sends keys says which: that key is what the emulator is told
  const sent = d && mine(d).keys && mine(d).keys[ctl], via = sent ? ` (key ${keyLabel(sent)})` : '';
  if (/^b\d+$/.test(ctl)) return `${who}Button ${+ctl.slice(1) + 1}${via}`;
  if (ctl === 'x' || ctl === 'y') return `${who}Stick ${ctl === 'x' ? 'left / right' : 'up / down'} (analog)`;
  return `${who}Stick ${ctl}${via}`;
}

// How MAME sees the mouse: off, as a mouse (trackballs, spinners) or as a light gun (aims at the pointer)
export const mameOf = c => (data.mameDevices || []).filter(x => x.class === c);
export const mouseMode = () => mameOf('lightgun').some(x => x.enabled) ? 'gun' : mameOf('mouse').some(x => x.enabled) ? 'mouse' : 'off';
