// ---- Saved view state ------------------------------------------------------------------------
import { hashArgs } from './api.js';

export const STORE = 'padatlas.v1';
export const store = (() => { try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return localStorage; }
                       catch { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; } })();
export let saved = {}; try { saved = JSON.parse(store.getItem(STORE) || '{}'); } catch { saved = {}; }
if (!saved.v) {   // from before devices had names: everything belonged to the first controller
  saved.positions = Object.fromEntries(Object.entries(saved.positions || {}).map(([k, v]) => ['joy1:' + k, v]));
  saved.confirmed = (saved.confirmed || []).map(x => 'joy1:' + (x === 'stick' ? 'stick' : 'b' + x));
}
export const state = {
  target: saved.target || 'mame', type: saved.type || 'arcade', game: saved.game || '', player: saved.player || 1,
  positions: saved.positions || {}, confirmed: new Set(saved.confirmed || []),
  selected: new Set(saved.selected || ['joy1']), counts: saved.counts || {},
  hideUnconfirmed: !!saved.hideUnconfirmed, showLines: saved.showLines !== false,
  theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system',
  // Before version 3, what was saved for a controller was under its number ("joy1:…"); now it is under
  // its key (see devices.js). The move is made once a real controller is in the list: until then, true.
  legacy: (saved.v || 0) < 3,
  seenIds: saved.seenIds || {},       // a controller's name -> its "vendor:product", for when only the name is seen
};
// A game named on the command line arrives as #game=<name> and wins over the remembered one
export const hashGame = hashArgs.get('game');
if (hashGame) { state.target = 'mame'; state.type = 'game'; state.game = hashGame.toLowerCase(); }
export const save = () => store.setItem(STORE, JSON.stringify({ v: state.legacy ? 2 : 3, target: state.target, type: state.type, game: state.game, player: state.player,
  positions: state.positions, confirmed: [...state.confirmed], selected: [...state.selected], counts: state.counts, seenIds: state.seenIds,
  hideUnconfirmed: state.hideUnconfirmed, showLines: state.showLines, theme: state.theme }));

// devices: what the user has said about each controller (their name for it, the controller file chosen), by key
export const data = { emulators: [], mameGames: [], fields: null, mameDevices: null, pad: null, devices: {} };

export const DIRS = ['left', 'right', 'up', 'down'];
export const MOUSE_BUTTONS = ['left', 'right', 'middle', 'b4', 'b5'];    // in the order emulators number them
export const BROWSER_BUTTON = [0, 2, 1, 3, 4];     // the browser numbers them left, middle, right, back, forward
