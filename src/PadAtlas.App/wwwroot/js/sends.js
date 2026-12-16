// ---- Keys a controller sends -----------------------------------------------------------------
// A Steam Controller reaches emulators as the keys Steam's desktop layout sends for it, not as a
// controller: no emulator started outside Steam sees it as one. PadAtlas reads the controller itself
// and sees the keys arrive while it is in front, so a control that goes down at the same moment as one
// key, with nothing else pressed, is taken to send that key. What is learnt is kept in the settings
// with the device, and a press that sends a different key replaces it, so a change in Steam needs no reset.
import { api } from './api.js';
import { keyLabel } from './config.js';
import { ctrlDef, mine } from './devices.js';
import { data } from './state.js';
import { t } from './text.js';
import { toast } from './util.js';

// Only a controller PadAtlas reads itself: one the browser sees is seen by the emulators too, as a controller
export const sendsKeys = d => !!(d && d.pad && d.pad.direct);
export const sendsOf = d => (d && d.key && mine(d).keys) || {};
// The control on a key-sending controller that sends this key, if one does
export const senderOf = (d, code) => Object.keys(sendsOf(d)).find(c => sendsOf(d)[c] === code);

const NEAR = 200;      // ms: a key and a press this close together are one press
const WAIT = 300;      // ms: how long to wait for a key that comes after the press
const keys = [], ctls = [];
export const keyWent = code => keys.push({ code, t: performance.now() });
export const ctlWent = (d, ctl) => ctls.push({ d, ctl, t: performance.now() });

// The name of a control on its controller: its label in the controller file, or its number
export function ctlName(d, ctl) {
  if (!/^b\d+$/.test(ctl)) return t('sends.stick', { dir: ctl });
  const n = +ctl.slice(1) + 1;
  return (ctrlDef(d).labels || {})[n] || t('sends.button', { n });
}

// Which button of the controller drives each control, to use the keys it sends. MAME's controls by
// their name without the player: the stick on the stick, buttons 1 to 4 on A B X Y, then the
// shoulders, triggers and grips; Start and Coin on Start and Back. Any other control (another
// emulator's) by its name where it says, else the next free button. "list" is [{ name, g }], g being
// MAME's name; each gets "on", the button, or none when there are no more.
const BY_MAME = { JOYSTICK_UP: 'up', JOYSTICK_DOWN: 'down', JOYSTICK_LEFT: 'left', JOYSTICK_RIGHT: 'right',
  BUTTON1: 'b0', BUTTON2: 'b1', BUTTON3: 'b2', BUTTON4: 'b3', BUTTON5: 'b5', BUTTON6: 'b7', BUTTON7: 'b4', BUTTON8: 'b6',
  BUTTON9: 'b11', BUTTON10: 'b12', START: 'b9', COIN: 'b8' };
const SPARE = ['b0', 'b1', 'b2', 'b3', 'b5', 'b7', 'b4', 'b6', 'b11', 'b12', 'b13', 'b14'];
export function buttonsFor(list) {
  const used = new Set();
  const by = w => BY_MAME[w.g] || (/start/i.test(w.name) ? 'b9' : /coin|select|back/i.test(w.name) ? 'b8'
    : (/(^|\s)(up|down|left|right)$/i.exec(w.name) || [])[2]?.toLowerCase());
  for (const w of list) { const c = by(w); if (c && !used.has(c)) { used.add(c); w.on = c; } }
  for (const w of list) if (!w.on) { const c = SPARE.find(s => !used.has(s)); if (c) { used.add(c); w.on = c; } }
  return list;
}
// Keys MAME keeps for itself whatever the mapping: Esc quits, Tab opens the menu, P pauses, the F keys,
// ` and Scroll Lock do other things. A button that sends one is no use for a game control.
export const emulatorKey = code => /^(Escape|Tab|KeyP|Backquote|ScrollLock|Pause|F\d+)$/.test(code);

// Pairs presses with keys once each has had time to arrive. True when something new was learnt.
export function learn(now = performance.now()) {
  let learnt = false;
  for (const c of ctls) {
    if (c.done || now - c.t < WAIT) continue;
    c.done = true;
    const ks = keys.filter(k => Math.abs(k.t - c.t) < NEAR), cs = ctls.filter(o => Math.abs(o.t - c.t) < NEAR);
    // Two presses or two keys at once can't be told apart. A press with no key teaches nothing: it may
    // drive the mouse, or PadAtlas may not have been in front.
    if (cs.length !== 1 || ks.length !== 1) continue;
    if (remember(c.d, c.ctl, ks[0].code)) learnt = true;
  }
  while (keys.length && now - keys[0].t > 1000) keys.shift();
  while (ctls.length && ctls[0].done && now - ctls[0].t > 1000) ctls.shift();
  return learnt;
}

let timer = 0;
const toSave = new Map();
function remember(d, ctl, code) {
  const had = sendsOf(d);
  if (had[ctl] === code) return false;
  // One key comes from one control: a control that sent it before has been changed in Steam
  const now = Object.fromEntries(Object.entries(had).filter(([, k]) => k !== code));
  now[ctl] = code;
  data.devices[d.key] = { ...mine(d), keys: now };
  toast(t('sends.learnt', { name: d.label, ctl: ctlName(d, ctl), key: keyLabel(code) }), false, 2500);
  // Saved once the presses stop, so learning a whole controller is one save
  toSave.set(d.key, d);
  clearTimeout(timer);
  timer = setTimeout(saveLearnt, 800);
  return true;
}
async function saveLearnt() {
  for (const [key, d] of [...toSave]) {
    toSave.delete(key);
    const m = data.devices[key] || {};
    try {
      const r = await api('device/save', { key, name: m.name || '', controller: m.controller || '', seen: d.name, keys: m.keys || {} });
      // Only what was saved: anything learnt meanwhile is in toSave and saved next
      if (!toSave.has(key)) data.devices = r.devices || data.devices;
    } catch (e) { toast(e.message, true); }
  }
}
