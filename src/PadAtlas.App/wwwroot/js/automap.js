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
// MAME: its general controls (one game's are written at once, so aren't filled). Other emulators:
// the player's port, read first when it isn't the one on show. RetroArch has a profile of its own
// for each controller, so a controller of its own only becomes the port's controller there
// ("padIndex"); a controller that sends keys fills its keys as anywhere else.
import { api } from './api.js';
import { emuDef, general, isMame, typeDef } from './config.js';
import { ctrlDef, device, iniDevice, mameOf } from './devices.js';
import { iniRows, iniWrites } from './ini.js';
import { generic, isAnalogAxis, mameAlts, mameCodes, mameRows, playerFields } from './mame.js';
import { lineOf, overlay, padIndexKey, pendingOf, queue, queueLine, setLine } from './pending.js';
import { emulatorKey, sendsKeys, sendsOf } from './sends.js';
import { data, save, state } from './state.js';

const defaults = () => (typeDef() || {}).defaults || {};
export const canFill = () => isMame() ? general() && !!data.fields
  : !!(data.pad && typeDef() && (Object.keys(defaults()).length || typeDef().padIndex));

// The role that drives a control, with the stick's direction: "west", "dpad:up". Null for one the
// type gives no role, or an analog control.
export function roleKey(row) {
  if (row.edit.kind === 'ini') return defaults()[row.edit.ctl] || null;
  if (row.edit.kind !== 'mame' || isAnalogAxis(row) || row.edit.seqType !== 'standard') return null;
  const def = defaults(), g = row.edit.field.g || '';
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
// An analog control (a wheel, a pedal) is filled from the controller's stick or triggers, where the
// type says so: "PADDLE": "axis:x", "PEDAL": "axis:rt". MAME names a trigger differently from one
// version and kind of controller to the next, so the name is taken from MAME's own controls: what
// already drives that control for any player ("JOYCODE_1_ZAXIS_NEG" for player 1's pedal), with
// this controller's number. Where no player has one, the names MAME has long used. Null when the
// type fills nothing there or the controller sends keys; "left" when MAME lists no such axis for it.
const AXES = { x: 'XAXIS', y: 'YAXIS', rt: 'ZAXIS_NEG', lt: 'ZAXIS_POS' };
function analogCodes(d, row) {
  const m = isAnalogAxis(row) && /^axis:(x|y|rt|lt)$/.exec(defaults()[row.edit.field.g] || '');
  if (!m || sendsKeys(d) || !d.n) return null;
  const g = row.edit.field.g;
  // Before the changes now waiting too: linking a controller takes the others off first
  const seqs = (data.fields || []).filter(f => f.analog && generic(f.token) === g).flatMap(f => [f.seq.standard, (pendingOf(`${f.token} standard`) || {}).was]);
  const used = seqs.flatMap(s => mameAlts(s)).map(a => /^JOYCODE_\d+_([A-Z0-9]+AXIS\w*|SLIDER\w*)$/.exec(a.raw)).find(Boolean);
  const item = used ? used[1] : AXES[m[1]];
  const seen = mameOf('joystick').find(x => x.index === d.n);
  if (seen && seen.items.length && !seen.items.includes(item.replace(/_(NEG|POS)$/, ''))) return 'left';
  return [`JOYCODE_${d.n}_${item}`];
}
// What drives a control's role on controller d: [the device, its control], the keyboard and a key for
// one that sends keys. Null when the type gives the control no role or d has nothing for it; "left"
// when it has a button whose key isn't learnt yet, or is one the emulator keeps for itself.
function source(d, row) {
  const k = roleKey(row), ctl = k && controlFor(d, k);
  if (!ctl) return null;
  if (!sendsKeys(d)) return [d, ctl];
  const key = sendsOf(d)[ctl];
  return !key || emulatorKey(key) ? 'left' : [device('kb'), key];
}

// How device d is linked to a player, read from that player's controls (rows): null when it drives
// none of them; full when it drives every one it has something for (for a controller, every control
// its buttons fill; for the keyboard or the mouse, any); else partly. used/of: how many of those.
export function linkOf(d, rows) {
  const used = rows.filter(r => r.alts.some(a => owns(d, a)));
  if (!used.length) return null;
  const able = d.kind === 'pad' ? rows.filter(r => source(d, r) !== null || (isMame() && analogCodes(d, r) !== null)) : [];
  const missing = able.filter(r => !used.includes(r)).length;
  return { full: !missing, used: used.length - (able.length ? used.filter(r => !able.includes(r)).length : 0), of: able.length || used.length };
}

// Fills player n's controls from controller d. Says how many are waiting and which were left
// (a button with no key learnt yet, or one that sends a key the emulator keeps for itself), and,
// for RetroArch, that the port now uses it.
export async function fill(d, n) {
  return isMame() ? fillMame(d, n) : atPort(n, pad => fillPort(d, pad));
}
// Takes controller d's inputs off player n's controls. Says how many changed.
export async function clear(d, n) {
  return isMame() ? clearMame(d, n) : atPort(n, pad => clearPort(d, pad));
}

function fillMame(d, n) {
  const out = { set: 0, left: [] }, rows = mameRows(playerFields(n));
  // What its inputs were before the changes now waiting: a controller coming back to a player it
  // left (moved away and back, or swapped twice) gets those back rather than its defaults, so
  // nothing is left to write
  const before = row => { const it = pendingOf(`${row.edit.field.token} ${row.edit.seqType}`); return it ? mameAlts(it.was).filter(a => owns(d, a)).map(a => a.raw) : []; };
  const back = rows.some(row => before(row).length && !row.alts.some(a => owns(d, a)));
  for (const row of rows) {
    // Its inputs come off every control first: one it doesn't fill keeps none of them, or pressing
    // that button (or the key it sends) would drive both
    const keep = row.alts.filter(a => !owns(d, a)).map(a => a.raw), src = back ? null : analogCodes(d, row) || source(d, row);
    if (src === 'left') out.left.push(row.name);
    // An analog control's codes are ready made; a button's are made from the device and its control
    const codes = back ? before(row) : !Array.isArray(src) ? [] : typeof src[0] === 'string' ? src : mameCodes(row, src[0], src[1]);
    const seq = [...keep, ...codes].join(' OR '), was = row.edit.field.seq[row.edit.seqType] || '';
    if (seq !== was && (codes.length || keep.length < row.alts.length)) { queue(row, seq); if (codes.length) out.set++; }
  }
  return out;
}
function clearMame(d, n) {
  let changed = 0;
  for (const row of mameRows(playerFields(n))) {
    const keep = row.alts.filter(a => !owns(d, a));
    if (keep.length === row.alts.length) continue;
    queue(row, keep.map(a => a.raw).join(' OR '));
    changed++;
  }
  return changed;
}

// Another emulator: works on port n as if it were the one on show, reading it first if it isn't
async function atPort(n, fn) {
  let pad = data.pad && data.pad.port === n ? data.pad : null;
  if (!pad) {
    const def = emuDef(state.target);
    pad = overlay(await api('ini/read', { id: def.id, type: state.type, port: n }), false);
  }
  const was = { player: state.player, pad: data.pad };
  state.player = n; data.pad = pad;
  try { return fn(pad); }
  finally { state.player = was.player; data.pad = was.pad; save(); }
}
// Queues the lines one control's change touches; says whether any changed
function put(pad, writes) {
  let changed = false;
  for (const w of writes) if (lineOf(pad, w.key) !== w.value) { queueLine(pad, w.key, w.value); changed = true; }
  return changed;
}
const perDevice = () => emuDef(state.target).syntax.style === 'perDevice';
function fillPort(d, pad) {
  const out = { set: 0, left: [], port: false };
  if (perDevice() && !sendsKeys(d)) {
    const key = padIndexKey(pad.port);
    if (key && d.n) out.port = put(pad, [{ key, value: String(d.n - 1) }]);
    return out;
  }
  const syn = emuDef(state.target).syntax, rows = iniRows(pad, typeDef(), syn), before = beforePort(pad), was = iniRows(before, typeDef(), syn);
  // Coming back to a port it left while changes wait: what it had there goes back, not its defaults
  const back = rows.some((row, i) => was[i].alts.some(a => owns(d, a)) && !row.alts.some(a => owns(d, a)));
  if (back) {
    const k = typeDef().deviceKey;       // its inputs may be written as on the port's own device
    if (k && before.device !== pad.device) put(pad, [{ key: k, value: before.device }]);
    rows.forEach((row, i) => {
      const had = was[i].alts.filter(a => owns(d, a));
      if (!had.length) return;
      const keep = row.alts.filter(a => !owns(d, a) && !a.gone).map(a => a.raw);
      // one line holding every device's inputs (Dolphin), or a line for each kind of device (RetroArch)
      const writes = syn.style === 'perDevice' ? had.flatMap(a => perDeviceLine(row, a)) : [{ key: row.edit.key, value: [...keep, ...had.map(a => a.raw)].join(syn.or) }];
      if (put(pad, writes)) out.set++;
    });
    return out;
  }
  for (const row of rows) {
    const src = source(d, row), mine = row.alts.some(a => owns(d, a));
    if (src === 'left') out.left.push(row.name);
    if (!Array.isArray(src) && !mine) continue;
    const keep = row.alts.filter(a => !owns(d, a) && !a.gone).map(a => a.raw);
    try {
      const writes = Array.isArray(src) ? iniWrites(row, src[0], src[1], keep) : iniWrites(row, sendsKeys(d) ? device('kb') : d, null, keep);
      if (put(pad, writes) && Array.isArray(src)) out.set++;
    } catch { out.left.push(row.name); }       // a key or button this emulator can't write
  }
  return out;
}
// The port as it was before the changes now waiting
function beforePort(pad) {
  const was = { ...pad, map: { ...pad.map } };
  for (const key of [...Object.keys(pad.map), typeDef().deviceKey, padIndexKey(pad.port)].filter(Boolean)) {
    const it = pendingOf(`${pad.port} ${key}`);
    if (it) setLine(was, key, it.was);
  }
  return was;
}
// A line of RetroArch's for one input as it was read: its slot and its value
const perDeviceLine = (row, a) => a.slot ? [{ key: a.slot, value: emuDef(state.target).syntax.quote.replace('{input}', () => a.raw) }] : [];
function clearPort(d, pad) {
  if (perDevice() && !sendsKeys(d)) return 0;       // RetroArch's port keeps the controller it names until another is linked
  let changed = 0;
  for (const row of iniRows(pad, typeDef(), emuDef(state.target).syntax)) {
    if (!row.alts.some(a => owns(d, a))) continue;
    const keep = row.alts.filter(a => !owns(d, a) && !a.gone).map(a => a.raw);
    try { if (put(pad, iniWrites(row, sendsKeys(d) ? device('kb') : d, null, keep))) changed++; } catch { /* nothing it can write */ }
  }
  // A port given this controller's device by a change still waiting goes back to what it had
  const k = typeDef().deviceKey, it = k && pendingOf(`${pad.port} ${k}`);
  if (it && !sendsKeys(d) && pad.device === iniDevice(d)) put(pad, [{ key: k, value: it.was }]);
  return changed;
}
