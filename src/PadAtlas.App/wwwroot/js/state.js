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
  counts: saved.counts || {},
  // Which devices each player plays with, by key: { "1": ["16d0:0ec4", "kb"], "2": ["28de:1142"] }. A controller
  // belongs to one player; the keyboard and the mouse can belong to several (see players.js). Nothing
  // is linked until the user links it: links kept before they were made by dragging (linked < 2) came
  // from devices ticked only to see them, so they start over.
  players: (saved.linked || 0) >= 2 && saved.players || {},
  // 'players' for the players screen the page opens on, 'detail' for one player's buttons
  view: saved.view === 'detail' ? 'detail' : 'players',
  // Changes to MAME's general controls waiting for Update, and what PadAtlas last wrote, by MAME folder (pending.js)
  pending: saved.pending || {}, written: saved.written || {},
  // A controller's buttons changed by hand, by its key and the role they play (automap.js): { "16d0:0ec4": { "west": "b6" } }
  roles: saved.roles || {},
  hideUnconfirmed: !!saved.hideUnconfirmed, showLines: saved.showLines !== false,
  theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system',
  // Before version 3, what was saved for a controller was under its number ("joy1:…"); now it is under
  // its key (see devices.js). The move is made once a real controller is in the list: until then, true.
  legacy: (saved.v || 0) < 3,
  seenIds: saved.seenIds || {},       // a controller's name -> its "vendor:product", for when only the name is seen
};
// A game named on the command line arrives as #game=<name> and wins over the remembered one
export const hashGame = hashArgs.get('game');
if (hashGame) { state.target = 'mame'; state.type = 'game'; state.game = hashGame.toLowerCase(); state.view = 'detail'; }
// The devices shown and used for mapping are the player on show's
Object.defineProperty(state, 'selected', { get: () => new Set(state.players[state.player] || []) });
export const save = () => store.setItem(STORE, JSON.stringify({ v: state.legacy ? 2 : 3, target: state.target, type: state.type, game: state.game, player: state.player,
  positions: state.positions, confirmed: [...state.confirmed], players: state.players, linked: 2, view: state.view, pending: state.pending, written: state.written, roles: state.roles, counts: state.counts, seenIds: state.seenIds,
  hideUnconfirmed: state.hideUnconfirmed, showLines: state.showLines, theme: state.theme }));

// devices: what the user has said about each controller (their name for it, the controller file chosen), by key
export const data = { emulators: [], mameGames: [], fields: null, mameDevices: null, pad: null, devices: {} };

export const DIRS = ['left', 'right', 'up', 'down'];
export const MOUSE_BUTTONS = ['left', 'right', 'middle', 'b4', 'b5'];    // in the order emulators number them
export const BROWSER_BUTTON = [0, 2, 1, 3, 4];     // the browser numbers them left, middle, right, back, forward
