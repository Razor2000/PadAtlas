// ---- Loading ---------------------------------------------------------------------------------
import { api } from './api.js';
import { rebuild } from './automap.js';
import { capture, closeCapture } from './capture.js';
import { cfg, emuDef, general, setConfig } from './config.js';
import { refreshDevices, useDirect, useHost, watchDirect, watchHost } from './devices.js';
import { has, mameGame } from './mame.js';
import { renderDevices } from './panels.js';
import { setGeneral, setPad } from './pending.js';
import { emu, message, render } from './render.js';
import { data, state } from './state.js';
import { t } from './text.js';
import { $, esc, short, toast } from './util.js';

export let loads = 0;
// While an emulator's controls are being read, what is on show is about to be replaced: it is greyed
// and can't be clicked or reached with the keyboard, so nothing is changed on the strength of it.
// The header stays in use, to choose another emulator meanwhile.
const STALE = ['changes', 'homeCols', 'left', 'below'];
function setLoading(on) {
  document.body.classList.toggle('loading', on);
  for (const id of STALE) { $(id).inert = on; $(id).setAttribute('aria-busy', String(on)); }
}
export async function loadTarget() {
  const mine = ++loads;       // a later load makes this one's answer stale
  if (capture) closeCapture();
  setLoading(true);
  data.fields = null; data.pad = null; render();
  try {
    // Nothing set up yet (a first run, or the last copy was removed): one thing to do, and a button for it
    if (cfg.emulators.length && !data.emulators.some(e => e.found))
      return message('No emulator is set up yet. PadAtlas can look for the ones on this computer.', false, 'find');
    if (state.target === 'mame') {
      if (!emu('mame').found) return message('Choose the folder where MAME is installed, on the Emulators page.', false, true);
      if (!general() && !state.game) return message('Type a game\'s short name (for example sf2ce) and press Load.');
      message(general() ? 'Reading the general controls from MAME…' : `Reading the controls for "${state.game}" from MAME…`);
      const r = await api('mame/read', { game: mameGame() });
      if (mine !== loads) return;
      if (!r.fields.length) return message(general() ? 'MAME reported no controls.' : `"${state.game}" has no player controls.`);
      data.mameDevices = r.devices || null;
      setGeneral(r.fields);      // with the changes waiting for Update on top
    } else {
      const def = emuDef(state.target);
      if (!def.adapter) return message('No emulators are set up. Check the config folder (see the Emulators page).', true, true);
      if (!emu(def.id).found) return message(`Choose the folder where ${def.name} is installed, on the Emulators page.`, false, true);
      const pad = await api('ini/read', { id: def.id, type: state.type, port: state.player });
      if (mine !== loads) return;
      setPad(pad);       // with the changes waiting for Update on top
    }
    refreshDevices();
    // Changes waiting since before this read may name inputs MAME doesn't have (automap.js)
    if (state.target === 'mame' && rebuild()) toast(t('changes.rebuilt'));
    renderDevices(); render();
  } catch (e) { if (mine === loads) message(e.message, true); }
  // Drawn again once it is over: which screen shows is only settled then (players.js)
  finally { if (mine === loads) { setLoading(false); renderDevices(); render(); } }
}
export async function init() {
  let failure = null;
  try { setConfig(await api('config')); Object.assign(data, await api('state')); } catch (e) { failure = e.message; }
  refreshDevices(); renderDevices(); render();
  if (failure) { $('emulators').innerHTML = `<p class="none">${esc(failure)}</p>`; message(failure, true); return; }
  if (data.settingsNote) toast(data.settingsNote, true, 20000);
  if (useHost()) watchHost(); else if (useDirect()) watchDirect();
  await loadTarget();
  // MAME is also what lists the connected devices, so ask it even when another emulator is showing
  if (!data.mameDevices && emu('mame').found)
    api('mame/read', { game: '' }).then(r => { if (!data.mameDevices) { data.mameDevices = r.devices || null; renderDevices(); render(); } }).catch(() => {});
}
