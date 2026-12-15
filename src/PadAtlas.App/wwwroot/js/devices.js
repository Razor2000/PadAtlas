// ---- Devices ---------------------------------------------------------------------------------
import { api } from './api.js';
import { cfg, emuDef, keyLabel } from './config.js';
import { data, state } from './state.js';
import { $, fill } from './util.js';

export const KB = { id: 'kb', kind: 'keyboard', name: 'Keyboard' };
export const MOUSE = { id: 'mouse', kind: 'mouse', name: 'Mouse' };
export let devices = [KB, MOUSE], devSig = '', devSeen = null;
export const padName = p => p.id.replace(/\s*\(.*\)\s*$/, '').trim() || 'Controller';
export const device = id => devices.find(d => d.id === id);
export const isSel = id => state.selected.has(id);
export const padDevices = () => devices.filter(d => d.kind === 'pad');

// A browser only sees the controllers of the device it is on. When the page is open on another device
// than the one PadAtlas is running on, the controllers plugged in there are asked for instead.
// ?input=host or ?input=browser in the address chooses one or the other.
export let hostPads = null;
export const useHost = () => {
  const asked = new URLSearchParams(location.search).get('input');
  if (!data.hostInput || data.canBrowse !== false || asked === 'browser') return false;
  return asked === 'host' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
};
const asPad = p => ({ id: p.name, hat: p.hat, axes: p.axes, direct: p.direct,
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
    try { directPads = (await api('input/direct')).pads.map(asPad); } catch { directPads = []; }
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
  for (const d of list) if (!d.pad && free.length) d.pad = free.shift();
  let n = list.reduce((m, d) => Math.max(m, d.n), 0);
  for (const p of free) { n++; list.push({ id: 'joy' + n, kind: 'pad', n, name: padName(p), pad: p }); }
  if (!list.length) {
    const syn = emuDef(state.target).syntax || {};
    const known = ((data.pad && data.pad.knownDevices) || []).find(k => k !== syn.keyboardDevice && k !== syn.mouseDevice);
    list.push({ id: 'joy1', kind: 'pad', n: 1, name: known ? known.replace(/^.*\//, '') : 'Controller 1', pad: null });
  }
  devices = [...list, KB, MOUSE];
  const sig = devices.map(d => `${d.id}|${d.name}|${d.pad ? d.pad.buttons.length : '-'}`).join(';');
  const changed = sig !== devSig || devSeen !== data.mameDevices; devSig = sig; devSeen = data.mameDevices;
  return changed;
}
export const sameNameIndex = d => padDevices().filter(x => x.name === d.name && x.n < d.n).length;
// The name an "ini" emulator gives a device, from the syntax in its config file
export function iniDevice(d) {
  const syn = emuDef(state.target).syntax;
  if (d.kind === 'keyboard') return syn.keyboardDevice;
  if (d.kind === 'mouse') return syn.mouseDevice;
  const k = sameNameIndex(d);
  const known = ((data.pad && data.pad.knownDevices) || []).find(x => x.endsWith('/' + d.name));
  return known && k === 0 ? known : fill(syn.padDevice, { index0: k, index1: k + 1, name: d.name });
}

// The config file for a controller: the one whose "match" fits the most of its name ("*" fits anything)
export function ctrlDef(d) {
  const name = d.name.toLowerCase();
  let best = null, fit = -1;
  for (const c of cfg.controllers) for (const m of c.match) {
    const f = m === '*' ? 0 : name.includes(m.toLowerCase()) ? m.length : -1;
    if (f > fit) { best = c; fit = f; }
  }
  return best || { name: d.name, buttons: 12, layout: {}, labels: {} };
}
export const padCount = d => state.counts[d.id] || ctrlDef(d).buttons;

export function ctlLabel(devId, ctl) {
  const d = device(devId);
  if (devId === 'kb') return 'Key ' + keyLabel(ctl);
  if (devId === 'mouse') return { left: 'Mouse left button', right: 'Mouse right button', middle: 'Mouse middle button', b4: 'Mouse button 4', b5: 'Mouse button 5',
                                  x: 'Mouse left / right', y: 'Mouse up / down' }[ctl];
  const who = padDevices().length > 1 && d ? `Controller ${d.n}: ` : '';
  if (/^b\d+$/.test(ctl)) return `${who}Button ${+ctl.slice(1) + 1}`;
  if (ctl === 'x' || ctl === 'y') return `${who}Stick ${ctl === 'x' ? 'left / right' : 'up / down'} (analog)`;
  return `${who}Stick ${ctl}`;
}

// How MAME sees the mouse: off, as a mouse (trackballs, spinners) or as a light gun (aims at the pointer)
export const mameOf = c => (data.mameDevices || []).filter(x => x.class === c);
export const mouseMode = () => mameOf('lightgun').some(x => x.enabled) ? 'gun' : mameOf('mouse').some(x => x.enabled) ? 'mouse' : 'off';
