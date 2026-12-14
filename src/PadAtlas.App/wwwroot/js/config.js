// ---- Config: the controllers, emulators, drawings and key names in the config folder -----------
import { state } from './state.js';

export let cfg = { keys: {}, controllers: [], emulators: [], drawings: {}, problems: [], folders: {} };
export let keyCodes = {}, drawings = {};      // worked out from cfg when first needed
export function setConfig(c) { cfg = c; keyCodes = {}; drawings = {}; }
export const emuDef = id => cfg.emulators.find(e => e.id === id) || { id, name: id, adapter: '', types: [], keys: {} };
export const isMame = () => emuDef(state.target).adapter === 'mame';
// What an emulator can be set up as; one that also keeps settings per game offers "One game…" too
export const typesOf = id => { const e = emuDef(id); return [...e.types, ...(e.perGame ? [{ id: 'game', name: 'One game…' }] : [])]; };
export const typeDef = () => emuDef(state.target).types.find(t => t.id === state.type);
// MAME's types are its general controls, used by every game without settings of its own
export const general = () => isMame() && state.type !== 'game';
export const typeLabel = () => (typesOf(state.target).find(t => t.id === state.type) || { name: '' }).name;

// A key is known by the browser's code for it; each emulator's config file gives its own name for it
export const keyLabel = code => cfg.keys[code] || code;
export const keyCode = (emuId, name) => (keyCodes[emuId] || (keyCodes[emuId] =
  Object.fromEntries(Object.entries(emuDef(emuId).keys).map(([code, n]) => [n.toUpperCase(), code]))))[String(name).toUpperCase()];

// ---- Drawings of the emulated controller: SVG files from the config folder --------------------
// In a drawing, data-c="X" marks a part lines can join to (it becomes id "t-X" and lights up when
// driven), data-if / data-unless show or hide a part by which controls are in use, and data-name
// is text replaced by a control's name. Only plain shapes are kept: no script, links or images.
export const SVG_OK = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'title', 'desc',
                        'defs', 'linearGradient', 'radialGradient', 'stop']);
export function drawingOf(file) {
  if (file in drawings) return drawings[file];
  const doc = new DOMParser().parseFromString(cfg.drawings[file] || '<x/>', 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'svg') return drawings[file] = '';
  for (const el of [...doc.querySelectorAll('*')]) {
    if (!SVG_OK.has(el.localName)) { el.remove(); continue; }
    for (const at of [...el.attributes])
      if (/^on/i.test(at.name) || /href$/i.test(at.name) || /url\((?!#)|javascript:/i.test(at.value)) el.removeAttribute(at.name);
  }
  return drawings[file] = new XMLSerializer().serializeToString(doc.documentElement);
}
