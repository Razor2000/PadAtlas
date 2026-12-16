// ---- Loading ---------------------------------------------------------------------------------
import { api } from './api.js';
import { cfg, emuDef, general, setConfig } from './config.js';
import { refreshDevices, useDirect, useHost, watchDirect, watchHost } from './devices.js';
import { has, mameGame } from './mame.js';
import { renderDevices } from './panels.js';
import { setGeneral, setPad } from './pending.js';
import { emu, message, render } from './render.js';
import { data, state } from './state.js';
import { $, esc, short, toast } from './util.js';

export let loads = 0;
export async function loadTarget() {
  const mine = ++loads;       // a later load makes this one's answer stale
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
      setGeneral(r.fields); data.mameDevices = r.devices || null;      // with the changes waiting for Update on top
    } else {
      const def = emuDef(state.target);
      if (!def.adapter) return message('No emulators are set up. Check the config folder (see the Emulators page).', true, true);
      if (!emu(def.id).found) return message(`Choose the folder where ${def.name} is installed, on the Emulators page.`, false, true);
      const pad = await api('ini/read', { id: def.id, type: state.type, port: state.player });
      if (mine !== loads) return;
      setPad(pad);       // with the changes waiting for Update on top
    }
    refreshDevices(); renderDevices(); render();
  } catch (e) { if (mine === loads) message(e.message, true); }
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
