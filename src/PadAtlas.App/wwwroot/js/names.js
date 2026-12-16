// Makes a few of the page's values readable by name from outside its modules, as they were when
// the page was one script: the page tests use them, and so can anyone at the browser's console.
// Each is looked up when asked for, so it is always the current value. Nothing can be set this way.
import { busy, capture } from './capture.js';
import { cfg, typeDef } from './config.js';
import { device, devices, watchDirect } from './devices.js';
import { importFiles, scan, scanning } from './emulators.js';
import { generic } from './mame.js';
import { panels } from './panels.js';
import { rows } from './render.js';
import { data, state } from './state.js';

const names = {
  busy: () => busy, capture: () => capture, cfg: () => cfg, typeDef: () => typeDef, device: () => device, devices: () => devices,
  importFiles: () => importFiles, scan: () => scan, scanning: () => scanning, generic: () => generic, panels: () => panels, rows: () => rows, data: () => data, state: () => state,
  watchDirect: () => watchDirect,
};
for (const [name, get] of Object.entries(names)) Object.defineProperty(window, name, { get, configurable: true });
