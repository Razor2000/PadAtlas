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
  // belongs to one player; the keyboard and the mouse can belong to several (see players.js). Kept
  // apart for each emulator and controller type (and each MAME game), under linksKey(): a mouse that
  // aims the light gun isn't player 1's on the arcade stick. state.players is the one on show.
  // Nothing is linked until the user links it or the emulator's controls say so.
  links: saved.links || {},
  // 'players' for the players screen the page opens on, 'detail' for one device's own page: its buttons
  // and what they drive for "player". "device" is that device's key.
  view: saved.view === 'detail' ? 'detail' : 'players', device: saved.device || '',
  // Changes to MAME's general controls waiting for Update, and what PadAtlas last wrote, by MAME folder (pending.js)
  pending: saved.pending || {}, written: saved.written || {},
  // A controller's buttons changed by hand, by its key and the role they play (automap.js): { "16d0:0ec4": { "west": "b6" } }
  roles: saved.roles || {},
  theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system',
  // Before version 3, what was saved for a controller was under its number ("joy1:…"); now it is under
  // its key (see devices.js). The move is made once a real controller is in the list: until then, true.
  legacy: (saved.v || 0) < 3,
  seenIds: saved.seenIds || {},       // a controller's name -> its "vendor:product", for when only the name is seen
};
// A game named on the command line arrives as #game=<name> and wins over the remembered one
export const hashGame = hashArgs.get('game');
if (hashGame) { state.target = 'mame'; state.type = 'game'; state.game = hashGame.toLowerCase(); state.view = 'detail'; }
// The links of the emulator and controller type on show
export const linksKey = () => `${state.target}|${state.type}${state.type === 'game' ? `|${state.game}` : ''}`;
Object.defineProperty(state, 'players', { get: () => state.links[linksKey()] || (state.links[linksKey()] = {}) });
// From before links were kept apart: the one list there was (made by dragging: linked 2) is the
// links of the emulator and type that were on show
if (!saved.links && (saved.linked || 0) >= 2 && saved.players) state.links[linksKey()] = saved.players;
export const save = () => store.setItem(STORE, JSON.stringify({ v: state.legacy ? 2 : 3, target: state.target, type: state.type, game: state.game, player: state.player,
  positions: state.positions, confirmed: [...state.confirmed], links: state.links, view: state.view, device: state.device, pending: state.pending, written: state.written, roles: state.roles, counts: state.counts, seenIds: state.seenIds,
  theme: state.theme }));

// devices: what the user has said about each controller (their name for it, the controller file chosen), by key
export const data = { emulators: [], mameGames: [], fields: null, mameDevices: null, pad: null, devices: {} };

export const DIRS = ['left', 'right', 'up', 'down'];
export const MOUSE_BUTTONS = ['left', 'right', 'middle', 'b4', 'b5'];    // in the order emulators number them
export const BROWSER_BUTTON = [0, 2, 1, 3, 4];     // the browser numbers them left, middle, right, back, forward
