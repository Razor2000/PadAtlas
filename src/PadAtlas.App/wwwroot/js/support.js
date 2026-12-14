// ---- Backups and About, on the Emulators page ---------------------------------------------------
// Backups: the copies kept before each change to an emulator's file, and putting one back.
// About: this app's version, where its log is, and the text to paste into a bug report.
import { api } from './api.js';
import { loadTarget } from './load.js';
import { data } from './state.js';
import { t } from './text.js';
import { $, esc, toast } from './util.js';

const SHOWN = 30;      // the newest copies; older ones are still in the backup folder
export let backups = null;      // { id, kept, total, backups: [{ name, original, when, size }] }
const fileName = path => path.replace(/^.*[\\/]/, '');
const when = iso => new Date(iso).toLocaleString();

function renderBackups(note) {
  const box = $('backupList');
  if (note) { box.innerHTML = `<p class="none">${esc(note)}</p>`; return; }
  if (!backups) { box.innerHTML = ''; return; }
  $('backupKept').textContent = backups.kept;
  const list = backups.backups.slice(0, SHOWN);
  box.innerHTML = list.map((b, i) =>
    `<div class="bk"><span>${esc(when(b.when))}</span><span class="path" title="${esc(b.original)}">${esc(b.original)}</span>
       <button class="small" data-restore="${i}" aria-label="${esc(t('backup.restoreNamed', { file: fileName(b.original), when: when(b.when) }))}">${esc(t('backup.restore'))}</button></div>`).join('')
    + (list.length ? '' : `<p class="none">${esc(t('backup.none'))}</p>`)
    + (backups.total > list.length ? `<p class="note">${esc(t('backup.more', { shown: list.length, total: backups.total }))}</p>` : '');
}

async function loadBackups() {
  const id = $('backupSel').value;
  backups = null; renderBackups();      // an old list must not be clickable while the new one is read
  if (!id) return renderBackups(t('backup.noEmulator'));
  try { const r = await api('backups', { id }); backups = r && r.backups ? r : null; renderBackups(); }
  catch (err) { renderBackups(err.message); }
}

async function loadAbout() {
  try {
    const a = await api('about'); if (!a || !a.version) return;
    $('aboutText').innerHTML = `<b>PadAtlas ${esc(a.version)}</b>, ${esc(t('about.line', { host: a.host, licence: a.licence }))}<br>${esc(t('about.logs'))} <span>${esc(a.logFolder)}</span>`
      + (a.settingsNote ? `<br>${esc(a.settingsNote)}` : '');
  } catch (err) { $('aboutText').textContent = err.message; }
}

// Called when the Emulators page opens, and after the list of emulators changes
export async function refreshSupport() {
  const sel = $('backupSel'), was = sel.value;
  const found = (data.emulators || []).filter(e => e.found);
  sel.innerHTML = found.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
  if (found.some(e => e.id === was)) sel.value = was;
  await Promise.all([loadBackups(), loadAbout()]);
}

$('backupSel').onchange = loadBackups;
$('backupList').addEventListener('click', async e => {
  const b = e.target.closest('[data-restore]'); if (!b || !backups) return;
  const copy = backups.backups[+b.dataset.restore];
  if (!confirm(t('backup.ask', { file: fileName(copy.original), when: when(copy.when) }))) return;
  try {
    backups = await api('backups/restore', { id: backups.id, name: copy.name, path: copy.original });
    renderBackups();
    toast(t('backup.done', { file: fileName(copy.original), when: when(copy.when) }));
    await loadTarget();
  } catch (err) { toast(err.message, true); }
});

$('diagCopy').onclick = async () => {
  try {
    const { text } = await api('diagnostics');
    const box = $('diagText'); box.value = text; box.hidden = false;
    // A page served over plain http from another device has no clipboard, so the text is also shown to copy by hand
    try { await navigator.clipboard.writeText(text); toast(t('diag.copied')); }
    catch { box.focus(); box.select(); toast(t('diag.select')); }
  } catch (err) { toast(err.message, true); }
};
