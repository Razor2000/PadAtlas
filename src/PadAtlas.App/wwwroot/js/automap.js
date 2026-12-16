// ---- Filling a player from the controller linked to it -----------------------------------------
// Each controller file says what its buttons are for ("roles": west is button 1), and each emulator
// type which role drives each of its controls ("defaults": BUTTON1 is west). Linking a controller
// to a player fills that player's controls from the two, as changes waiting for Update. Moving it
// to another player takes its inputs off the old one's controls.
//
// A button changed by hand is kept with the controller, by the role it plays, so the next fill (for
// any player) uses it: state.roles["16d0:0ec4"]["west"] = "b6". A stick direction is kept as
// "dpad:up". A controller that sends keys (sends.js) fills the controls with the keys it sends.
//
// MAME's general controls only, for now: those are the ones that wait for Update.
import { general, isMame, typeDef } from './config.js';
import { ctrlDef, device } from './devices.js';
import { isAnalogAxis, mameCodes, mameRows, playerFields } from './mame.js';
import { queue } from './pending.js';
import { emulatorKey, sendsKeys, sendsOf } from './sends.js';
import { data, save, state } from './state.js';

export const canFill = () => isMame() && general() && !!data.fields;

// The role that drives a control, with the stick's direction: "west", "dpad:up". Null for one the
// type gives no role, or an analog control.
export function roleKey(row) {
  if (row.edit.kind !== 'mame' || isAnalogAxis(row) || row.edit.seqType !== 'standard') return null;
  const def = (typeDef() || {}).defaults || {}, g = row.edit.field.g || '';
  const m = g.match(/^JOYSTICK_(UP|DOWN|LEFT|RIGHT)$/);
  if (m) return def.JOYSTICK ? `${def.JOYSTICK}:${m[1].toLowerCase()}` : null;
  return def[g] || null;
}
// The control on a controller for a role: changed by hand first, then its file's
export function controlFor(d, key) {
  const own = (state.roles[d.key] || {})[key];
  if (own) return own;
  const [role, dir] = key.split(':'), at = (ctrlDef(d).roles || {})[role];
  if (at === 'stick') return dir || null;
  return typeof at === 'number' && !dir ? 'b' + (at - 1) : null;
}
// A control changed by hand to a controller's button: kept with the controller
export function remember(d, row, ctl) {
  const k = roleKey(row);
  if (!k || !d || d.kind !== 'pad' || !ctl || ctl === 'x' || ctl === 'y') return;
  if (controlFor(d, k) === ctl) return;
  (state.roles[d.key] || (state.roles[d.key] = {}))[k] = ctl;
  save();
}

// Whether one of a control's inputs is this controller's: its own, or a key it sends
const owns = (d, a) => sendsKeys(d) ? a.dev === 'kb' && Object.values(sendsOf(d)).includes(a.ctl) : a.dev === d.id;

// Fills player n's controls from controller d. Says how many are waiting and which were left
// (a button with no key learnt yet, or one that sends a key the emulator keeps for itself).
export function fill(d, n) {
  const out = { set: 0, left: [] };
  for (const row of mameRows(playerFields(n))) {
    // Its inputs come off every control first: one it doesn't fill keeps none of them, or pressing
    // that button (or the key it sends) would drive both
    const keep = row.alts.filter(a => !owns(d, a)).map(a => a.raw);
    const k = roleKey(row), ctl = k && controlFor(d, k);
    let codes = [];
    if (ctl && sendsKeys(d)) {
      const key = sendsOf(d)[ctl];
      if (!key || emulatorKey(key)) out.left.push(row.name);
      else codes = mameCodes(row, device('kb'), key);
    } else if (ctl) codes = mameCodes(row, d, ctl);
    const seq = [...keep, ...codes].join(' OR '), was = row.edit.field.seq[row.edit.seqType] || '';
    if (seq !== was && (codes.length || keep.length < row.alts.length)) { queue(row, seq); if (codes.length) out.set++; }
  }
  return out;
}
// Takes controller d's inputs off player n's controls. Says how many changed.
export function clear(d, n) {
  let changed = 0;
  for (const row of mameRows(playerFields(n))) {
    const keep = row.alts.filter(a => !owns(d, a));
    if (keep.length === row.alts.length) continue;
    queue(row, keep.map(a => a.raw).join(' OR '));
    changed++;
  }
  return changed;
}
