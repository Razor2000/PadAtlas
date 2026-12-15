// PadAtlas page: the user's devices on the left, the controller an emulator sees on the right,
// read live from the emulator's own settings, with lines joining each control to what it drives.
//
// A device is a game controller ("joy1", "joy2", numbered as MAME numbers them), the keyboard ("kb")
// or the mouse ("mouse"). A source is "<device>:<control>", where the control is:
//   controller  b0..bN (buttons, 0-based), left/right/up/down (stick as a switch), x/y (stick as an axis)
//   keyboard    the browser's code for the key, for example ControlLeft, KeyA, Numpad0
//
// Nothing here knows a particular controller or emulator: both sides are described by the files in
// the config folder (see config\README.md), which arrive from the app as "cfg".
//   mouse       left/right/middle, x/y (movement)
import './names.js';
import './theme.js';
import { api } from './api.js';
import { busy, capture } from './capture.js';
import { isMame, setConfig } from './config.js';
import { device, keyOf, padCount, saveDevice } from './devices.js';
import { showManage } from './emulators.js';
import { loop } from './live.js';
import { init, loadTarget } from './load.js';
import { defaultPos, panels, renderDevices, startRename } from './panels.js';
import { MANAGE, render } from './render.js';
import { data, save, state } from './state.js';
import { $, toast } from './util.js';

// ---- Events ----------------------------------------------------------------------------------
$('deviceList').addEventListener('click', e => {
  const named = e.target.closest('[data-rename]');
  if (named) { const d = device(named.dataset.rename); if (d && !capture) startRename(d); return; }
  const row = e.target.closest('[data-dev]'); if (!row) return;
  const id = row.dataset.dev;
  const key = keyOf(id);
  if (state.selected.has(key)) state.selected.delete(key); else state.selected.add(key);
  save(); renderDevices(); render();
  const again = $('deviceList').querySelector(`[data-dev="${CSS.escape(id)}"]`); if (again) again.focus();     // the rows are drawn anew
});
$('players').addEventListener('click', e => {
  const b = e.target.closest('[data-player]'); if (!b || b.disabled) return;
  state.player = +b.dataset.player; save();
  if (isMame()) render(); else loadTarget();      // MAME's players all arrive together; other emulators are read a port at a time
});
// "Looks like": the controller file chosen by hand for a controller, or "" to go by its name
$('panels').addEventListener('change', async e => {
  const s = e.target.closest('[data-looks]'), d = s && device(s.dataset.looks);
  if (!d) return;
  try { await saveDevice(d, { controller: s.value }); } catch (err) { toast(err.message, true); }
  renderDevices(); render();
});
// Saves where the buttons have been dragged to as a controller file in the user's config folder
$('panels').addEventListener('click', async e => {
  const b = e.target.closest('[data-savelayout]'), d = b && device(b.dataset.savelayout);
  if (!d || busy) return;
  const at = id => { const p = state.positions[`${d.key}:${id}`] || defaultPos(d, id); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; };
  const count = padCount(d), layout = { stick: at('stick') };
  for (let i = 0; i < count; i++) layout[i + 1] = at(i);
  try {
    const r = await api('controller/save', { name: d.name, buttons: count, layout });
    setConfig(r.config); render();
    toast(`Saved as ${r.file}. To share it, add that file to config\\controllers in the project.`, false, 12000);
  } catch (err) { toast(err.message, true); }
});
$('targetSel').onchange = () => {
  const v = $('targetSel').value;
  if (v === MANAGE || !v) { render(); if (v) showManage(true); return; }     // render puts the list back on the emulator in use
  state.target = v; save(); renderDevices(); loadTarget();
};
$('typeSel').onchange = () => { state.type = $('typeSel').value; save(); loadTarget(); };
$('versionSel').onchange = async () => {
  try { Object.assign(data, await api('setpath', { id: state.target, path: $('versionSel').value })); await loadTarget(); }
  catch (err) { toast(err.message, true); render(); }
};
export const loadGame = () => { state.game = $('gameInput').value.trim().toLowerCase(); save(); loadTarget(); };
$('gameLoad').onclick = loadGame;
$('gameInput').addEventListener('keydown', e => { if (e.key === 'Enter') loadGame(); });
$('gameInput').addEventListener('change', loadGame);
$('hideUnconfirmed').onchange = e => { state.hideUnconfirmed = e.target.checked; save(); render(); };
$('showLines').onchange = e => { state.showLines = e.target.checked; save(); };
$('resetFound').onclick = () => { state.confirmed.clear(); save(); render(); };
$('resetLayout').onclick = () => { state.positions = {}; save(); render(); };

window.padatlas = { init, state, data };
init();
requestAnimationFrame(loop);
