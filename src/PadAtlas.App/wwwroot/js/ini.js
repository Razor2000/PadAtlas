// ---- "ini" emulators: the syntax in the emulator's config file says how an input is written ----
// For example Dolphin writes a control as `Name` on the port's own device, or `Device:Name` on any other
import { emuDef, keyCode, typeDef } from './config.js';
import { ctlLabel, device, iniDevice, isStandard, padDevices, padSyn, roleDef } from './devices.js';
import { has } from './mame.js';
import { MOUSE_BUTTONS, data, state } from './state.js';
import { $, fill, keyAt, nums, unfill } from './util.js';

// Some emulators name a controller's buttons by what they are, as SDL does ("FaceSouth", "DPadUp"),
// where others number them. Their config files give the name for each role ("padNames"), and which of
// a controller's buttons plays a role comes from the browser, where it says the controller is numbered
// the standard way, or else from the controller's own file ("roles").
const STANDARD = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'back', 'start', 'l3', 'r3', 'dpad:up', 'dpad:down', 'dpad:left', 'dpad:right', 'guide'];
export function roleCtls(d) {
  const out = {};
  if (isStandard(d)) STANDARD.forEach((role, i) => { out[role] = 'b' + i; });
  else for (const [role, at] of Object.entries(roleDef(d).roles || {})) if (typeof at === 'number') out[role] = 'b' + (at - 1);
  return out;
}
// The emulator's name for one of a controller's controls, or null where it has none. A direction has
// one when it comes from the d-pad (a hat); the stick's are "padStick".
export function padName(syn, d, ctl) {
  const names = syn.padNames || {};
  if (!/^b\d+$/.test(ctl)) return (d.hat && names['dpad:' + ctl]) || null;
  const at = roleCtls(d), role = Object.keys(names).find(r => at[r] === ctl);
  return role ? names[role] : null;
}
// And back: the control a name stands for on that controller. A d-pad it has no buttons for is its stick.
export function padCtl(syn, d, name) {
  const names = syn.padNames || {}, role = Object.keys(names).find(r => names[r] === name);
  if (!role) return null;
  return roleCtls(d)[role] || (role.startsWith('dpad:') ? role.slice(5) : null);
}

export function iniAlt(raw, pad, syn) {
  const [pre, post] = syn.quote.split('{input}');
  let body = raw.trim();
  if (pre && body.startsWith(pre)) body = body.slice(pre.length);
  if (post && body.endsWith(post)) body = body.slice(0, -post.length);
  const a = { raw, dev: null, ctl: null, text: body, gone: false };
  const sep = syn.onOtherDevice.replace('{device}', '').replace('{input}', '');
  const i = sep ? body.indexOf(sep) : -1;
  const devStr = i > 0 ? body.slice(0, i) : pad.device, name = i > 0 ? body.slice(i + sep.length) : body;
  let n;
  if (devStr && (devStr === syn.keyboardDevice || devStr === syn.mouseDevice)) {
    if (devStr === syn.mouseDevice && (n = (syn.mouseButtons || []).indexOf(name)) >= 0) { a.dev = 'mouse'; a.ctl = MOUSE_BUTTONS[n] || null; }
    else if (devStr === syn.mouseDevice && (n = unfill(syn.mouseButton, name)) !== null) { a.dev = 'mouse'; a.ctl = MOUSE_BUTTONS[n] || null; }
    else if (devStr === syn.mouseDevice && syn.mouseOther && new RegExp(syn.mouseOther).test(name)) a.dev = 'mouse';
    else if (devStr === syn.keyboardDevice) { a.dev = 'kb'; a.ctl = keyCode(state.target, name) || null; }
  } else {
    const d = padDevices().find(x => iniDevice(x) === devStr);
    if (d) {
      const own = padSyn(syn, d);     // a standard controller can have names of its own
      a.dev = d.id;
      if ((a.ctl = padCtl(own, d, name))) { /* a named button */ }
      else if ((n = (own.padButtons || []).indexOf(name)) >= 0) a.ctl = 'b' + n;
      else if ((n = unfill(own.padButton, name)) !== null) a.ctl = 'b' + n;
      else a.ctl = Object.keys(own.padStick || {}).find(k => own.padStick[k] === name) || Object.keys(own.padHat || {}).find(k => own.padHat[k] === name) || null;
    }
  }
  if (a.dev && a.ctl) a.text = ctlLabel(a.dev, a.ctl);
  return a;
}
// The other style: a control has a key of its own for each kind of device, such as RetroArch's
// input_player1_a (a key), input_player1_a_btn (a controller button) and input_player1_a_axis.
// A player's controller is the one its port's setting names (RetroArch's input_player1_joypad_index,
// from 0), or else the one with that player's number.
export function portPad(pad = data.pad) {
  const i = pad && /^\d+$/.test(pad.padIndex || '') ? +pad.padIndex + 1 : pad ? pad.port : state.player;
  return padDevices().find(d => d.n === i) || padDevices()[0];
}
export function perDeviceRows(pad, type, syn) {
  const [pre, post] = syn.quote.split('{input}');
  const val = key => {
    let v = (pad.map[key] || '').trim();
    if (pre && v.startsWith(pre)) v = v.slice(pre.length);
    if (post && v.endsWith(post)) v = v.slice(0, -post.length);
    return v && v !== syn.none ? v : '';
  };
  const dirOf = (table, v) => Object.keys(table || {}).find(k => table[k] === v) || null;
  const p = portPad(pad);
  return type.controls.map(c => {
    const key = keyAt(c.key, pad.port), alts = [];
    const add = (suffix, dev, ctl, v, what) =>
      alts.push({ raw: v, slot: key + suffix, dev, ctl, gone: false, text: ctl ? ctlLabel(dev, ctl) : `${what} ${v}` });
    let v, n;
    if ((v = val(key + syn.keyboardSuffix))) add(syn.keyboardSuffix, 'kb', keyCode(state.target, v) || null, v, 'Key');
    if ((v = val(key + syn.padButtonSuffix))) add(syn.padButtonSuffix, p.id, (n = unfill(syn.padButton, v)) !== null ? 'b' + n : dirOf(syn.padHat, v), v, 'Controller button');
    if ((v = val(key + syn.padAxisSuffix))) add(syn.padAxisSuffix, p.id, dirOf(syn.padStick, v), v, 'Controller axis');
    return { alts, dst: 't-' + c.target, name: c.name, edit: { kind: 'ini', key, ctl: c.key } };
  });
}
// What to write so that one device drives a control (ctl null: so that it doesn't): [{ key, value }]
export function perDeviceWrites(row, d, ctl) {
  const def = emuDef(state.target), syn = def.syntax;
  if (d.kind === 'mouse') throw new Error(`The mouse can't be mapped in ${def.name} from here yet.`);
  if (d.kind === 'pad' && d !== portPad()) throw new Error(`${def.name} gives player ${state.player} controller ${portPad().n}, so only that one can be mapped here.`);
  const slots = d.kind === 'keyboard' ? [syn.keyboardSuffix] : [syn.padButtonSuffix, syn.padAxisSuffix];
  let slot = null, value = '';
  if (ctl && d.kind === 'keyboard') {
    slot = syn.keyboardSuffix; value = def.keys[ctl];
    if (!value) throw new Error(`That key has no ${def.name} name yet. Add it to "keys" in the emulator's config file.`);
  }
  else if (ctl && /^b\d+$/.test(ctl) && syn.padButton) { slot = syn.padButtonSuffix; value = fill(syn.padButton, nums(+ctl.slice(1))); }
  else if (ctl && d.hat && syn.padHat && syn.padHat[ctl]) { slot = syn.padButtonSuffix; value = syn.padHat[ctl]; }
  else if (ctl && syn.padStick && syn.padStick[ctl]) { slot = syn.padAxisSuffix; value = syn.padStick[ctl]; }
  else if (ctl) throw new Error(`That can't drive this control in ${def.name}.`);
  // The device's other key for this control is switched off, so that the two don't both drive it
  const had = s => row.alts.some(a => a.slot === row.edit.key + s);
  return slots.filter(s => s === slot || had(s))
    .map(s => ({ key: row.edit.key + s, value: syn.quote.replace('{input}', () => s === slot ? value : syn.none) }));
}
export function iniRows(pad, type, syn) {
  if (syn.style === 'perDevice') return perDeviceRows(pad, type, syn);
  const or = syn.or.trim();
  return type.controls.map(c => {
    const key = keyAt(c.key, pad.port);
    return { alts: unwrap(syn, pad.map[key]).split(or).map(s => s.trim()).filter(Boolean).map(raw => iniAlt(raw, pad, syn)),
      dst: 't-' + c.target, name: c.name, edit: { kind: 'ini', key, ctl: c.key } };
  });
}
// Some emulators put one pair of quotes round a control's whole value and write a word for "nothing"
// (Supermodel: "KEY_1,JOY1_BUTTON9" and "NONE"). The inputs inside what was read, and a value from inputs.
function unwrap(syn, value) {
  const [pre, post] = (syn.wrap || '{value}').split('{value}');
  let v = (value || '').trim();
  if (pre && v.startsWith(pre)) v = v.slice(pre.length);
  if (post && v.endsWith(post)) v = v.slice(0, -post.length);
  return syn.none && v.trim() === syn.none ? '' : v;
}
export const iniValue = (syn, inputs) => (syn.wrap || '{value}').replace('{value}', () => inputs.filter(Boolean).join(syn.or) || syn.none || '');

// How an "ini" emulator writes one of a device's controls, from the syntax in its config file
export function iniCode(d, ctl) {
  const def = emuDef(state.target), syn = d.kind === 'pad' ? padSyn(def.syntax, d) : def.syntax;
  let name;
  if (d.kind === 'keyboard') { name = def.keys[ctl]; if (!name) throw new Error(`That key has no ${def.name} name yet. Add it to "keys" in the emulator's config file.`); }
  else if (d.kind === 'mouse') {
    const i = MOUSE_BUTTONS.indexOf(ctl);
    if (i >= 0 && (syn.mouseButtons || [])[i]) name = syn.mouseButtons[i];       // named, not numbered
    else if (i < 0 || !syn.mouseButton) throw new Error(i < 0 ? `Mouse movement can't drive this control in ${def.name}.` : `That mouse button can't drive this control in ${def.name}.`);
    else name = fill(syn.mouseButton, nums(i));
  }
  else if ((name = padName(syn, d, ctl))) { /* a named button */ }
  else if (/^b\d+$/.test(ctl) && (syn.padButtons || [])[+ctl.slice(1)]) name = syn.padButtons[+ctl.slice(1)];
  else if (/^b\d+$/.test(ctl) && syn.padButton) name = fill(syn.padButton, nums(+ctl.slice(1)));
  else if (/^b\d+$/.test(ctl) && syn.padNames && Object.keys(syn.padNames).length)
    throw new Error(`${def.name} names a controller's buttons by what they are, and PadAtlas doesn't know what this one is on ${d.label}. Say what its buttons are for in the controller's config file ("roles").`);
  else if (d.hat && syn.padHat && syn.padHat[ctl]) name = syn.padHat[ctl];
  else if (syn.padStick && syn.padStick[ctl]) name = syn.padStick[ctl];
  else throw new Error(`That can't drive this control in ${def.name}.`);
  const mine = iniDevice(d), own = data.pad.device || mine;
  const quote = s => syn.quote.replace('{input}', () => s);
  // An emulator with no device of the port's own names the device in every input ("deviceAlways")
  return { code: quote(mine === own && !syn.deviceAlways ? name : fill(syn.onOtherDevice, { device: mine, input: name })), device: data.pad.device ? '' : mine };
}

// The lines one change touches, [{ key, value }]: replacing what device d does for a control (ctl
// null: so that it does nothing), keeping the other devices' inputs. For the expression style, a
// port with no device of its own yet gets d's, as the emulator does.
export function iniWrites(row, d, ctl, keep) {
  const syn = emuDef(state.target).syntax;
  if (syn.style === 'perDevice') return perDeviceWrites(row, d, ctl);
  const c = ctl ? iniCode(d, ctl) : { code: '', device: '' }, out = [];
  if (c.device && typeDef().deviceKey) out.push({ key: typeDef().deviceKey, value: c.device });
  out.push({ key: row.edit.key, value: iniValue(syn, [...keep, c.code]) });
  return out;
}
