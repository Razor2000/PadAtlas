// ---- Reading emulator mappings into rows -----------------------------------------------------
// One alternative of a mapping: dev owns it (so capturing from that device replaces it); ctl is set
// when it can be drawn; gone means the device isn't connected, so the emulator will drop it.
import { emuDef, general, keyCode, keyLabel, typeDef } from './config.js';
import { MOUSE, ctlLabel, device, mameOf } from './devices.js';
import { rows } from './render.js';
import { MOUSE_BUTTONS, data, state } from './state.js';
import { t } from './text.js';
import { $ } from './util.js';

export const mameKeyLabel = n => { const code = keyCode('mame', n); return code ? keyLabel(code) : n[0] + n.slice(1).toLowerCase(); };
export function prettyMame(raw) {
  return raw.split(' ').map(c => c.startsWith('KEYCODE_') ? mameKeyLabel(c.slice(8)) : c.replace(/CODE_/, ' ').replace(/_/g, ' ').toLowerCase()).join(' + ');
}
// MAME reads an Xbox controller through XInput and names its buttons its own way: A, B, X, Y and the
// two shoulders are buttons 1 to 6 as anywhere, but the stick clicks are 7 and 8, Back and Start are
// SELECT and START, the d-pad is a hat, and the triggers are sliders 1 and 2, which read below nought
// as they are pulled. The browser numbers them 0 to 15. Told by what MAME lists for the controller:
// a START and a SELECT, and no button 9.
const XINPUT = { b6: 'SLIDER1_NEG_SWITCH', b7: 'SLIDER2_NEG_SWITCH', b8: 'SELECT', b9: 'START', b10: 'BUTTON7', b11: 'BUTTON8', b12: 'HAT1UP', b13: 'HAT1DOWN', b14: 'HAT1LEFT', b15: 'HAT1RIGHT' };
const itemsOf = n => (mameOf('joystick').find(x => x.index === +n) || { items: [] }).items;
export const isXinput = n => { const i = itemsOf(n); return i.includes('START') && i.includes('SELECT') && !i.includes('BUTTON9'); };

export function mameAlt(raw) {
  const a = { raw, dev: null, ctl: null, text: prettyMame(raw), gone: /_UNKNOWN/.test(raw) };
  let m, k;
  if (a.gone) {
    m = raw.match(/(JOY|MOUSE|GUN)CODE_(\d+)_/);
    a.text = m ? `${{ JOY: 'controller', MOUSE: 'mouse', GUN: 'light gun' }[m[1]]} ${m[2]} (not connected)` : 'a device that is not connected';
    return a;
  }
  if (raw.includes(' ')) return a;      // a combination of inputs: shown, and left as it is
  if ((m = raw.match(/^KEYCODE_(.+)$/))) { a.dev = 'kb'; a.ctl = keyCode('mame', m[1]) || null; }
  else if ((m = raw.match(/^JOYCODE_(\d+)_(.+)$/))) {
    a.dev = 'joy' + m[1];
    const x = isXinput(m[1]) && Object.keys(XINPUT).find(c => XINPUT[c] === m[2]);
    // a trigger as itself, how far it is pulled, not as a button: what a pedal takes
    const pull = isXinput(m[1]) && m[2].match(/^SLIDER([12])_NEG$/);
    if (x) a.ctl = x;
    else if (pull) { a.ctl = 'b' + (5 + +pull[1]); a.pull = true; }
    else if ((k = m[2].match(/^BUTTON(\d+)$/))) a.ctl = 'b' + (k[1] - 1);
    else if ((k = m[2].match(/^[XY]AXIS_(LEFT|RIGHT|UP|DOWN)_SWITCH$/) || m[2].match(/^HAT1(UP|DOWN|LEFT|RIGHT)$/))) a.ctl = k[1].toLowerCase();
    else if ((k = m[2].match(/^([XY])AXIS$/))) a.ctl = k[1].toLowerCase();
  } else if ((m = raw.match(/^(?:MOUSECODE|GUNCODE)_1_(.+)$/))) {
    a.dev = 'mouse';
    if ((k = m[1].match(/^BUTTON([1-5])$/))) a.ctl = MOUSE_BUTTONS[k[1] - 1];
    else if ((k = m[1].match(/^([XY])AXIS$/))) a.ctl = k[1].toLowerCase();
  }
  if (a.dev && a.ctl) a.text = ctlLabel(a.dev, a.ctl) + (a.pull ? ' (analog)' : '');
  return a;
}
export const mameAlts = seq => (seq || '').split(' OR ').map(s => s.trim()).filter(s => s && s !== 'NONE').map(mameAlt);

// MAME describes every input by a generic type, so the drawing is chosen from the types a player has
export const playerOf = tok => { const m = tok.match(/^P(\d+)_/) || tok.match(/^(?:START|COIN)(\d+)$/); return m ? +m[1] : 0; };
export const generic = tok => tok.replace(/^P\d+_/, '').replace(/^(START|COIN)\d+$/, '$1');
export const mamePlayers = () => [...new Set((data.fields || []).map(f => playerOf(f.token)).filter(Boolean))].sort();
export function playerFields(n = state.player) {
  const show = general() ? new RegExp(typeDef().show) : null;      // a type shows the inputs its config file lists
  return (data.fields || []).filter(f => playerOf(f.token) === n).map(f => ({ ...f, g: generic(f.token) }))
    .filter(f => !show || (show.test(f.g) && !/^P\d+_START$/.test(f.token)));    // P1_START is a console's Start, not the arcade one
}
export const has = (fields, re) => fields.some(f => re.test(f.g));
// The type being shown or, for one game, the first type whose "usedWhen" fits the game's inputs
export function mameType(fields) {
  const types = emuDef('mame').types;
  return general() ? typeDef() : types.find(t => t.usedWhen && has(fields, new RegExp(t.usedWhen))) || types[0];
}
// The part of the drawing an input joins: one of the type's "targets", otherwise the part named after it
export function mameDst(g, type) {
  for (const [target, pattern] of Object.entries(type.targets || {})) if (new RegExp(pattern).test(g)) return 't-' + target;
  return 't-' + g;
}
export function mameOrder(g) {
  let m;
  if ((m = g.match(/^JOYSTICK_(UP|DOWN|LEFT|RIGHT)$/))) return ['UP', 'DOWN', 'LEFT', 'RIGHT'].indexOf(m[1]);
  if ((m = g.match(/^BUTTON(\d+)$/))) return 20 + +m[1];
  return g === 'START' ? 90 : g === 'COIN' ? 91 : 10;
}
export const cleanName = n => n.replace(/^P\d+ /, '');
export function mameRows(fields) {
  const type = mameType(fields), out = [];
  for (const f of [...fields].sort((a, b) => mameOrder(a.g) - mameOrder(b.g) || a.g.localeCompare(b.g))) {
    const isPedal = /PEDAL/.test(f.g);
    const parts = f.analog
      ? [['standard', 'analog axis'], ['increment', isPedal ? 'press' : 'right / more'], ['decrement', isPedal ? 'release' : 'left / less']]
      : [['standard', '']];
    for (const [seqType, label] of parts) {
      const alts = mameAlts(f.seq[seqType]);
      if (isPedal && seqType === 'decrement' && !alts.length) continue;      // releasing a pedal is rarely mapped
      out.push({ alts, dst: mameDst(f.g, type), name: cleanName(f.name) + (label ? `: ${label}` : ''), edit: { kind: 'mame', field: f, seqType } });
    }
  }
  return out;
}

export const mameGame = () => general() ? '' : state.game;      // an empty game means MAME's general controls
export const isAnalogAxis = row => row.edit.kind === 'mame' && row.edit.field.analog && row.edit.seqType === 'standard';

export function mameCodes(row, d, ctl) {
  const axis = ctl === 'x' || ctl === 'y';
  // An Xbox controller's triggers are analog too: MAME reads how far each is pulled, as a slider
  const pull = d.kind === 'pad' && isXinput(d.n) && { b6: 'SLIDER1_NEG', b7: 'SLIDER2_NEG' }[ctl];
  if (isAnalogAxis(row) && pull) return [`JOYCODE_${d.n}_${pull}`];
  if (isAnalogAxis(row) && !axis) throw new Error('An analog axis needs the stick, a trigger or mouse movement, not a button or key. Use the other rows for those.');
  if (d.kind === 'keyboard') {
    const name = emuDef('mame').keys[ctl];
    if (!name) throw new Error('That key has no MAME name yet. Add it to "keys" in config\\emulators\\mame.json.');
    return ['KEYCODE_' + name];
  }
  if (d.kind === 'mouse') {
    // MAME can see the mouse as a mouse and as a light gun; map both so it works whichever is on
    const item = axis ? ctl.toUpperCase() + 'AXIS' : 'BUTTON' + (MOUSE_BUTTONS.indexOf(ctl) + 1);
    const seen = c => mameOf(c).some(x => x.index === 1 && (!x.items.length || x.items.includes(item)));
    const codes = [seen('lightgun') && `GUNCODE_1_${item}`, seen('mouse') && `MOUSECODE_1_${item}`].filter(Boolean);
    if (!codes.length) throw new Error('MAME doesn\'t see a mouse.');
    return codes;
  }
  const j = `JOYCODE_${d.n}_`;
  if (axis) return [j + ctl.toUpperCase() + 'AXIS'];
  if (/^b\d+$/.test(ctl)) {
    const item = isXinput(d.n) && ctl in XINPUT ? XINPUT[ctl] : 'BUTTON' + (+ctl.slice(1) + 1), listed = itemsOf(d.n);
    // One MAME doesn't list for the controller would be dropped when MAME next saved its controls
    if (listed.length && !listed.includes(item.replace(/_NEG_SWITCH$/, ''))) throw new Error(t('mame.noButton'));
    return [j + item];
  }
  if (d.hat) return [j + 'HAT1' + ctl.toUpperCase()];
  return [`${j}${ctl === 'left' || ctl === 'right' ? 'X' : 'Y'}AXIS_${ctl.toUpperCase()}_SWITCH`];
}
