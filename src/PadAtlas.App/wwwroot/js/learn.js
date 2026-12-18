// ---- Learning the keys a controller sends, as a step of its own --------------------------------
// A controller that reaches emulators as keys (sends.js) can only be set up once PadAtlas knows the
// key each of its buttons sends, and it learns one by seeing the button and the key together. That
// is asked for here, in a box that opens when such a controller is linked to a player with buttons
// still unknown, and from its own page: it lists the buttons the emulator's controls use, says what
// each sends as it is pressed, and which are still to press. Learning itself is sends.js's: the
// box only shows it.
import { controlFor } from './automap.js';
import { keyLabel, typeDef } from './config.js';
import { padCount, roleDef } from './devices.js';
import { ctlName, ctlRecently, emulatorKey, sendsKeys, sendsOf } from './sends.js';
import { DIRS } from './state.js';
import { t } from './text.js';
import { $, esc } from './util.js';

// The controls to ask for: the ones the controller type on show fills (its "defaults", by role),
// or every control the controller's file gives a role when the type fills none, or all of them
function controls(d) {
  const roles = roleDef(d).roles || {};
  const wanted = Object.values((typeDef() || {}).defaults || {});
  const keys = (wanted.length ? wanted : Object.keys(roles)).flatMap(r => !r.includes(':') && roles[r] === 'stick' ? DIRS.map(dir => `${r}:${dir}`) : [r]);
  const found = [...new Set(keys.map(k => controlFor(d, k)).filter(Boolean))];
  const all = found.length ? found : [...[...Array(padCount(d)).keys()].map(i => 'b' + i), ...DIRS];
  const order = c => /^b\d+$/.test(c) ? +c.slice(1) : 100 + DIRS.indexOf(c);
  return all.sort((a, b) => order(a) - order(b));
}
// Whether linking it would leave buttons out for want of their keys
export const needsKeys = d => sendsKeys(d) && controls(d).some(c => !sendsOf(d)[c]);

let timer = 0, finish = null;
function draw(d) {
  const list = controls(d), sends = sendsOf(d);
  const row = c => {
    const key = sends[c];
    const say = !key ? t('learn.press') : emulatorKey(key) ? t('learn.kept', { key: keyLabel(key) }) : t('learn.sends', { key: keyLabel(key) });
    return `<li class="${!key ? 'todo' : emulatorKey(key) ? 'kept' : 'ok'}"><b>${esc(ctlName(d, c))}</b><span>${key && !emulatorKey(key) ? '✓ ' : ''}${esc(say)}</span></li>`;
  };
  const html = list.map(row).join('');
  if ($('learnList').dataset.html !== html) { $('learnList').innerHTML = html; $('learnList').dataset.html = html; }
  const got = list.filter(c => sends[c]).length;
  $('learnCount').textContent = got === list.length ? t('learn.all', { n: got }) : t('learn.count', { n: got, of: list.length });
}

// Opens the box for controller d. The promise is kept when it is closed.
export function learnKeys(d) {
  if (finish) finish();
  const box = $('learn');
  $('learnTitle').textContent = t('learn.title', { name: d.label });
  $('learnText').textContent = t('learn.text', { name: d.label });
  $('learnDone').textContent = t('learn.done');
  delete $('learnList').dataset.html;
  draw(d);
  timer = setInterval(() => draw(d), 150);      // what is learnt shows as it is pressed
  box.showModal();
  return new Promise(resolve => {
    finish = () => { clearInterval(timer); finish = null; if (box.open) box.close(); resolve(); };
  });
}
$('learnDone').onclick = () => { if (finish) finish(); };
// A button can send any key, Esc, Enter and Space included, and the box must not act on those: Esc
// doesn't close it, and Enter or Space only press the button in focus when no control on a
// controller went down with them. Tab still moves the focus, so it can be closed from the keyboard.
$('learn').addEventListener('cancel', e => e.preventDefault());
$('learn').addEventListener('keydown', e => {
  if (e.key === 'Tab') return;
  e.preventDefault();
  if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
    const el = document.activeElement;
    setTimeout(() => { if (!ctlRecently(700) && el && $('learn').contains(el)) el.click(); }, 350);
  }
});
$('learnDone').textContent = t('learn.done');
