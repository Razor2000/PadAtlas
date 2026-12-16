// ---- Finding emulators on this computer --------------------------------------------------------
// The app looks (at what is running and in the usual places, or in a folder the user chooses) and
// lists what it found. Nothing is added until the user ticks it and says so.
import { api } from './api.js';
import { capture, closeCapture } from './capture.js';
import { cfg, emuDef, setConfig } from './config.js';
import { refreshDevices } from './devices.js';
import { loadTarget } from './load.js';
import { renderDevices } from './panels.js';
import { emu, render } from './render.js';
import { data } from './state.js';
import { refreshSupport } from './support.js';
import { t } from './text.js';
import { $, esc, toast } from './util.js';

export let scan = null, scanning = false;      // scan: { found: [{ id, name, path, version, source }], folder, cut, depth }
export const samePath = (a, b) => a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();
export const isAdded = f => (emu(f.id).installs || []).some(i => samePath(i.path, f.path));
export const HOW = { running: 'running now', known: 'a usual place', installed: 'an installed program', folder: 'in that folder' };
export function renderScan() {
  $('scanAll').disabled = $('scanFolder').disabled = scanning;
  const box = $('scanResults');
  if (scanning) { box.innerHTML = '<p class="note">Looking…</p>'; return; }
  if (!scan) { box.innerHTML = ''; return; }
  const fresh = scan.found.filter(f => !isAdded(f));
  const where = scan.folder ? `in ${scan.folder} or the folders inside it (${scan.depth} deep)` : 'running, installed or in the usual places';
  box.innerHTML = scan.found.map((f, i) =>
    `<label class="hit">${isAdded(f) ? '<span></span>' : `<input type="checkbox" data-hit="${i}" checked>`}
       <b>${esc(f.name)}</b><span>${esc(f.version)}</span><span class="path" title="${esc(f.path)}">${esc(f.path)}</span>
       ${isAdded(f) ? '<span class="badge ok">already added</span>' : `<span class="how">${esc(f.via ? 'in ' + f.via : HOW[f.source] || '')}</span>`}</label>`).join('')
    + (scan.found.length ? '' : `<p class="note">No emulator was found ${esc(where)}.${scan.folder ? '' : ' Start the emulator and look again, or look in the folder it is in.'}</p>`)
    + (scan.cut ? '<p class="note">That folder took too long to look through, so some of it was left out. Choose a folder nearer the emulators.</p>' : '')
    + (fresh.length ? '<div class="findbuttons"><button class="small" id="scanAdd">Add ticked</button></div>'
                    : scan.found.length ? '<p class="note">Everything found is already added.</p>' : '');
}
// body: nothing for the usual places, { path } for a folder, { mode: 'pick' } to ask for the folder in the app's window
export async function runScan(body) {
  if (scanning) return;
  scanning = true; renderScan();
  try { const r = await api('scan', body); if (!r.cancelled) scan = r; }
  catch (err) { toast(err.message, true); }
  scanning = false; renderScan();
}
export async function addFound() {
  const ticked = [...document.querySelectorAll('#scanResults [data-hit]:checked')].map(c => scan.found[+c.dataset.hit]);
  if (!ticked.length) return toast('Tick the ones to add first.', true);
  try { for (const f of ticked) Object.assign(data, await api('install/add', { id: f.id, path: f.path })); toast(ticked.length === 1 ? `Added ${ticked[0].name}.` : `Added ${ticked.length} emulators.`); }
  catch (err) { toast(err.message, true); }
  render(); renderScan(); await loadTarget();
}

// The Emulators page is shown instead of the two screens, which stay as they were underneath. Which
// is open isn't kept in the address: the web host's key arrives there.
export let managing = false;
export function showManage(on, about = false) {
  managing = on;
  if (on && capture) closeCapture();
  document.body.classList.toggle('managing', on);
  $('manage').hidden = !on;
  renderMenu();
  if (on && about) $('aboutCard').scrollIntoView(); else window.scrollTo(0, 0);
  if (on) refreshSupport();
}

// ---- The menu in the header --------------------------------------------------------------------
// What is set once and then left alone is kept out of the way: the theme, where the emulators are
// installed, and About (the end of the Emulators page).
export function renderMenu() {
  const problem = cfg.problems.length > 0;
  $('menuToggle').textContent = t('menu.open');
  $('menuToggle').classList.toggle('warn', problem);
  $('menuToggle').title = problem ? t('menu.problem') : '';
  $('manageToggle').textContent = managing ? t('menu.back') : t('menu.emulators');
  $('manageToggle').classList.toggle('warn', problem && !managing);
  $('manageToggle').title = problem ? t('menu.problem') : t('menu.emulatorsTitle');
  $('aboutOpen').textContent = t('menu.about');
  $('manageBack').textContent = t('menu.back');
}
function showMenu(on) {
  $('menu').hidden = !on;
  $('menuToggle').setAttribute('aria-expanded', String(on));
}
$('menuToggle').onclick = () => showMenu($('menu').hidden);
// A click anywhere else closes it, as does Esc, which puts the focus back on its button
document.addEventListener('click', e => { if (!$('menu').hidden && !e.target.closest('#menuBox')) showMenu(false); });
$('menuBox').addEventListener('keydown', e => { if (e.key === 'Escape' && !$('menu').hidden) { e.stopPropagation(); showMenu(false); $('menuToggle').focus(); } });
$('manageToggle').onclick = () => { showMenu(false); showManage(!managing); };
$('aboutOpen').onclick = () => { showMenu(false); showManage(true, true); };
$('manageBack').onclick = () => showManage(false);
for (const box of [$('target'), $('homeMsg')]) box.addEventListener('click', e => {
  const b = e.target.closest('[data-manage]'); if (!b) return;
  showManage(true);
  if (b.dataset.manage === 'find') runScan();
});
// ---- Config files: reading them again, and adding one, without restarting the app ---------------
// Both answer with the whole config and state, which replace what the page has
export async function applyConfig(r) {
  setConfig(r.config); Object.assign(data, r.state);
  refreshDevices(); renderDevices(); render(); renderScan();
  await loadTarget();
}
$('cfgReload').onclick = async () => {
  try {
    await applyConfig(await api('config/reload'));
    toast(cfg.problems.length ? 'Reloaded. Some files were left out: see the list.' : 'Config files reloaded.', cfg.problems.length > 0);
  } catch (err) { toast(err.message, true); }
};
// Drawings go first, so that an emulator file given with its drawing finds it there
export async function importFiles(files) {
  const list = [...files].sort((a, b) => /\.svg$/i.test(b.name) - /\.svg$/i.test(a.name));
  let last = null, failed = null;
  for (const f of list) {
    try { last = await api('config/import', { name: f.name, text: await f.text() }); }
    catch (err) { failed = err.message; break; }
  }
  if (last) await applyConfig(last);
  if (failed) toast(failed, true, 12000);
  else if (last) toast(`Added ${list.map(f => f.name).join(', ')}.`);
}
$('cfgAdd').onclick = () => $('cfgFiles').click();
$('cfgFiles').onchange = () => { const files = [...$('cfgFiles').files]; $('cfgFiles').value = ''; importFiles(files); };
$('configCard').addEventListener('dragover', e => { if (data.canImport !== false) e.preventDefault(); });
$('configCard').addEventListener('drop', e => { if (data.canImport === false) return; e.preventDefault(); importFiles(e.dataTransfer.files); });

$('scanAll').onclick = () => runScan();
$('scanFolder').onclick = () => {
  if (data.canBrowse !== false) return runScan({ mode: 'pick' });
  // In a browser there is no folder picker on the computer the emulators are on, so the folder is typed
  const path = prompt('A folder to look in for emulators, on the computer PadAtlas is running on (for example D:\\Emulators):', '');
  if (path && path.trim()) runScan({ path: path.trim() });
};
$('scanResults').addEventListener('click', e => { if (e.target.closest('#scanAdd')) addFound(); });
$('emulators').addEventListener('click', async e => {
  const p = e.target.closest('[data-plugin]');
  if (p) {
    try {
      const add = p.dataset.plugin === 'add';
      Object.assign(data, await api('mame/plugin', { install: add })); render();
      toast(add ? 'Added. Your controller\'s controls now show for a few seconds when a game starts. To change that, press Tab in a game and open Plugin Options, PadAtlas controls.'
                : 'Removed from MAME.', false, 12000);
    } catch (err) { toast(err.message, true); }
    return;
  }
  const c = e.target.closest('[data-use], [data-forget]');
  if (c) {
    try {
      const forget = 'forget' in c.dataset;
      Object.assign(data, await api(forget ? 'install/remove' : 'setpath', { id: forget ? c.dataset.forget : c.dataset.use, path: c.dataset.path }));
      if (forget) toast('Removed from PadAtlas. Nothing was deleted.');
      render(); renderScan(); await loadTarget();
    } catch (err) { toast(err.message, true); }
    return;
  }
  const b = e.target.closest('[data-browse]'); if (!b) return;
  const id = b.dataset.browse;
  try {
    if (data.canBrowse === false) {
      // In a browser there is no folder picker on the computer the emulators are on, so the folder is typed
      const path = prompt(`The folder that contains ${emuDef(id).exe[0]}, on the computer PadAtlas is running on:`, emu(id).path || '');
      if (!path || !path.trim()) return;
      Object.assign(data, await api('setpath', { id, path: path.trim() }));
    } else Object.assign(data, await api('browse', { id }));
    render(); renderScan(); await loadTarget();
  }
  catch (err) { toast(err.message, true); }
});
