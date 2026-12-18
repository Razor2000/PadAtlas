// ---- A Steam Controller taken over and shown as an Xbox controller -----------------------------
// PadAtlas can read a Steam Controller itself and show it to Windows as an Xbox controller, which
// every emulator sees: analog stick and triggers, and no keys to learn (VirtualPad.cs). It is the
// user's choice, offered in a bar on the players screen when a Steam Controller is found, and kept
// in the settings. Steam has the controller while it runs, so then the bar asks for Steam to be
// closed and the change happens when it has gone. The bar is also where it is given back.
import { api } from './api.js';
import { t } from './text.js';
import { $, esc, toast } from './util.js';

// Where things stand, as VirtualPad.Status says: 'nodriver', 'off', 'steam', 'ready' or 'on'
let status = '', present = false, busy = false;

function draw() {
  // 'ready' has nothing to say: chosen, and no controller is switched on
  const what = status === 'on' ? 'on' : status === 'steam' ? 'steam' : !present ? '' : status === 'off' ? 'offer' : status === 'nodriver' ? 'noDriver' : '';
  const bar = $('xboxBar');
  if (bar.dataset.what === what) return;
  bar.dataset.what = what;
  bar.hidden = !what;
  if (!what) { bar.innerHTML = ''; return; }
  // Each state's words, and its button: what it says and whether it turns the takeover on
  const [head, text, say, on] = {
    offer: [t('xbox.offerHead'), t('xbox.offer'), t('xbox.take'), true],
    noDriver: [t('xbox.noDriverHead'), t('xbox.noDriver')],
    steam: [t('xbox.steamHead'), t('xbox.steam'), t('xbox.cancel'), false],
    on: [t('xbox.onHead'), t('xbox.on'), t('xbox.giveBack'), false],
  }[what];
  bar.innerHTML = `<p><b>${esc(head)}</b> ${esc(text)}</p>`
    + (say ? `<button class="small${on ? ' primary' : ''}" data-xbox="${on}">${esc(say)}</button>` : '');
}

// What the last look at the controllers found: the status, and whether a Steam Controller is among them
export function xboxSeen(now, pads) {
  status = now || '';
  present = pads.some(p => /Steam Controller/i.test(p.id || ''));
  draw();
}

$('xboxBar').addEventListener('click', async e => {
  const b = e.target.closest('[data-xbox]'); if (!b || busy) return;
  busy = true;
  try { status = (await api('input/xbox', { on: b.dataset.xbox === 'true' })).xbox || ''; draw(); }
  catch (err) { toast(err.message, true); }
  finally { busy = false; }
  // The bar is drawn again with another button: the focus goes to it
  const next = $('xboxBar').querySelector('button'); if (next) next.focus();
});
