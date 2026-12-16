// ---- Changing a mapping ----------------------------------------------------------------------
import { api } from './api.js';
import { remember } from './automap.js';
import { scopeRows, usesOf } from './clash.js';
import { emuDef, general, isMame } from './config.js';
import { ctlLabel, device, devices, isSel, padDevices, refreshDevices } from './devices.js';
import { iniWrites } from './ini.js';
import { isAnalogAxis, mameCodes, mameGame } from './mame.js';
import { panels, renderDevices } from './panels.js';
import { queue, queueLine, setGeneral, setPad, waiting, written } from './pending.js';
import { render, rows, srcsOf } from './render.js';
import { ctlName, sendsKeys, sendsOf } from './sends.js';
import { BROWSER_BUTTON, DIRS, MOUSE_BUTTONS, data, state } from './state.js';
import { t } from './text.js';
import { $, esc, toast } from './util.js';

export let capture = null;     // the control an input is being chosen for: { k, row, armed, seq, pending }
export let busy = false;       // a change is being saved

// Choosing is not a pop-up: a bar docks at the bottom so the pictures stay usable. The user presses the input they
// want, or clicks it in its picture on the left. "seq" is a list of rows to go through one after another.
export function openCapture(k, seq) {
  const row = rows[k]; if (!row || busy) return;
  if (document.activeElement) document.activeElement.blur();
  const many = !!seq && seq.list.length > 1;
  capture = { k, row, armed: false, seq: seq || null };
  const who = `${state.target === 'mame' ? 'Player' : 'Port'} ${state.player}`;
  $('modalTitle').textContent = many ? `${who}, ${seq.at + 1} of ${seq.list.length}: ${row.name}` : `Change: ${row.name}`;
  const pads = padDevices().filter(d => isSel(d.id)), analog = isAnalogAxis(row);
  const ways = [];
  if (pads.length) ways.push(analog ? 'move the stick on a controller along the direction that should drive this, or click that side of the stick in its picture'
                                    : 'press a button or move the stick on a controller, or click it in its picture on the left');
  if (isSel('kb') && !analog) ways.push('press a key');
  if (isSel('mouse')) ways.push(analog ? 'click the mouse picture' : 'click a button on the mouse picture');
  const now = [...row.srcs.map(s => ctlLabel(...s.split(':'))), ...row.other].join(', ') || 'nothing';
  $('modalNow').textContent = `Now: ${now}`;
  $('modalText').textContent = ways.length
    ? ways.join(', or ').replace(/^./, c => c.toUpperCase()) + '. It replaces what that device does here now.' + (many ? ' Skip leaves it as it is.' : '') + ' Esc stops.'
    : 'Tick a device on the left first.';
  $('mouseZone').hidden = !isSel('mouse') || analog;
  $('mouseMove').hidden = !isSel('mouse') || !analog;
  $('scopeRow').style.display = row.edit.kind === 'mame' && !general() && !row.edit.field.analog ? '' : 'none';
  if (!seq) $('scopeSel').value = 'game';
  const owners = devices.filter(d => isSel(d.id) && row.alts.some(a => a.dev === d.id));
  $('modalRemoves').innerHTML = owners.map(d => `<button class="small" data-remove="${d.id}">Remove ${esc(d.kind === 'pad' ? d.label : d.label.toLowerCase())}</button>`).join('');
  $('pickSkip').hidden = !many;
  $('pickWarn').hidden = $('pickAnyway').hidden = true;
  $('modalCancel').textContent = many ? 'Stop' : 'Cancel';
  // For a screen reader: what is being asked for, said once when the bar opens
  $('announce').textContent = `${$('modalTitle').textContent}. ${$('modalText').textContent}`;
  document.body.classList.add('picking');
  $('modal').hidden = false;
}
export function closeCapture() { capture = null; $('modal').hidden = true; document.body.classList.remove('picking'); }

// The user has chosen: save it, then move on if this is one of several
export async function choose(devId, ctl, anyway) {
  if (!capture || busy) return;
  const { row, seq } = capture, scope = general() ? 'all' : $('scopeSel').value;
  // A controller that sends keys reaches the emulator as those keys: its button chooses the key it sends
  const d = device(devId), picked = ctl;      // the controller and its control, before a key it sends stands in for them
  if (d && ctl && sendsKeys(d)) {
    let sent = sendsOf(d)[ctl];
    if (!sent && ctl && !isAnalogAxis(row)) {
      // Pressed for the first time: its key is learnt a moment after the press (sends.js), so wait for it
      const asked = capture;
      capture.armed = false;
      await new Promise(r => setTimeout(r, 400));
      if (capture !== asked) return;
      sent = sendsOf(d)[ctl];
    }
    if (!sent || isAnalogAxis(row)) {
      capture.armed = false;
      const what = { name: d.label, ctl: ctlName(d, ctl) };
      return toast(sent ? t('sends.analog', what) : t('sends.unknown', what), true, 6000);
    }
    devId = 'kb'; ctl = sent;
  }
  // An input that already drives something else: say so, and save only if the user wants it on both
  if (ctl && !anyway && device(devId)) {
    const c = device(devId).kind === 'pad' && isAnalogAxis(row) && DIRS.includes(ctl) ? (ctl === 'left' || ctl === 'right' ? 'x' : 'y') : ctl;
    const also = usesOf(scopeRows(), row, `${devId}:${c}`);
    if (also.length) {
      capture.pending = { devId, ctl }; capture.armed = false;
      $('pickWarn').textContent = `⚠ ${ctlLabel(devId, c)} already drives ${also.join(' and ')}. Choose a different input, or use it for both.`;
      $('pickWarn').hidden = $('pickAnyway').hidden = false;
      return;
    }
  }
  capture = null;
  if (seq) { $('modalText').textContent = 'Saving…'; $('modalRemoves').innerHTML = ''; } else closeCapture();
  const ok = await applyChange(row, devId, ctl, scope);
  if (ok) remember(d, row, picked);       // a controller's button changed by hand goes with it to other players (automap.js)
  if (!seq) return;
  if (ok) { seq.done++; seq.at++; }       // a refused choice asks for the same control again
  nextStep(seq);
}
export function nextStep(seq) {
  if (seq.at < seq.list.length) return openCapture(seq.list[seq.at], seq);
  closeCapture();
  if (seq.list.length > 1) toast(`Finished: ${seq.done} of ${seq.list.length} controls set.`, false, 6000);
}
export function startSeq(list) {
  if (busy || !list.length) return;
  if (!devices.some(d => isSel(d.id))) return toast('Tick a device on the left first.', true);
  if (list.length === 1) return openCapture(list[0]);
  $('scopeSel').value = 'game';
  nextStep({ list, at: 0, done: 0 });
}

// Replaces what one device does for a control (ctl null removes it); other devices' inputs are kept
export async function applyChange(row, devId, ctl, scope) {
  const d = device(devId);
  if (!d) return false;
  busy = true;
  try {
    if (ctl && d.kind === 'pad' && isAnalogAxis(row) && DIRS.includes(ctl)) ctl = ctl === 'left' || ctl === 'right' ? 'x' : 'y';
    const keep = row.alts.filter(a => a.dev !== devId && !a.gone).map(a => a.raw);
    if (row.edit.kind === 'mame') {
      const seq = [...keep, ...(ctl ? mameCodes(row, d, ctl) : [])].join(' OR ');
      // MAME's general controls wait for Update (pending.js); one game's are written now
      if (general()) {
        queue(row, seq);
        toast(t('changes.queued', { name: row.name }));
        refreshDevices(); renderDevices(); render();
        return true;
      }
      toast('Saving… MAME starts briefly in the background.');
      const f = row.edit.field;
      const r = await api('mame/write', { game: mameGame(), tag: f.tag, mask: f.mask, token: f.token, seqType: row.edit.seqType, seq, scope });
      data.fields = r.fields; data.mameDevices = r.devices || data.mameDevices;
      toast(scope === 'all' ? 'Saved for all MAME games.' : `Saved for ${state.game}.`);
    } else {
      // Another emulator's controls wait for Update too: each line the change touches
      for (const w of iniWrites(row, d, ctl, keep)) queueLine(data.pad, w.key, w.value);
      toast(t('changes.queued', { name: row.name }));
    }
    refreshDevices(); renderDevices(); render();
    return true;
  } catch (e) { toast(e.message, true); return false; }
  finally { busy = false; }
}

// Update: writes every waiting change in one go: for MAME's general controls, one MAME run
export async function updateMame() {
  const items = waiting();
  if (busy || !items.length) return;
  busy = true;
  try {
    if (isMame()) {
      toast(t('changes.saving', { n: items.length }));
      const writes = items.map(({ token, seqType, seq }) => ({ token, seqType, seq }));
      const r = await api('mame/writegeneral', { writes });
      written(items);
      if (general()) setGeneral(r.fields);
      data.mameDevices = r.devices || data.mameDevices;
      toast(t('changes.saved', { n: writes.length }));
    } else {
      toast(t('changes.savingIni', { n: items.length }));
      const def = emuDef(state.target);
      const pads = await api('ini/writemany', { id: def.id, type: state.type, changes: items.map(({ port, key, seq }) => ({ port, key, value: seq })) });
      written(items);
      const shown = pads.find(p => p.port === state.player);
      if (shown) setPad(shown);
      toast(t('changes.savedIni', { emu: def.name, n: items.length }));
    }
  } catch (e) { toast(e.message, true); }
  finally { busy = false; refreshDevices(); renderDevices(); render(); }
}

// ---- Events: starting a choice, and making one ------------------------------------------------
// Three ways to start: a row, a control in the right-hand picture (all of its rows in turn), or every control for this player
$('mapRows').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) { closeCapture(); openCapture(+tr.dataset.k); } });
$('target').addEventListener('click', e => { const c = e.target.closest('.c'); if (!c || busy) return;
  closeCapture(); startSeq(rows.map((r, k) => r.dst === c.id ? k : -1).filter(k => k >= 0)); });
$('setAll').onclick = () => { closeCapture(); startSeq(rows.map((r, k) => k)); };
$('pickAnyway').onclick = () => { if (capture && capture.pending) choose(capture.pending.devId, capture.pending.ctl, true); };
$('pickSkip').onclick = () => { if (!capture || !capture.seq) return; const seq = capture.seq; seq.at++; capture = null; nextStep(seq); };
// While choosing, a click on a control in a left-hand picture is the choice
$('panels').addEventListener('click', e => {
  if (!capture) return;
  const el = e.target.closest('[data-a]'); if (!el) return;
  const srcs = srcsOf(el), dev = srcs[0].split(':')[0], row = capture.row;
  if (srcs.length === 1) return choose(dev, srcs[0].split(':')[1]);
  if (dev === 'mouse') {      // the body of the mouse means its movement
    if (!isAnalogAxis(row)) return toast('Click one of the buttons on the mouse picture.', true);
    return choose('mouse', /_(Y|V)$/.test(row.edit.field.g) ? 'y' : 'x');
  }
  // the stick: the side that was clicked is the direction
  const b = el.getBoundingClientRect(), x = e.clientX - (b.left + b.width / 2), y = e.clientY - (b.top + b.height / 2);
  choose(dev, Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down'));
});
// The mouse switch in the Mouse panel: MAME's own option, for every game or for the one being shown
$('panels').addEventListener('change', async e => {
  if (!e.target.matches('[data-mousemode]') || busy) return;
  busy = true;
  try {
    toast('Saving… MAME starts briefly in the background.');
    const r = await api('mame/mouse', { game: mameGame(), mode: e.target.value });
    setGeneral(r.fields); data.mameDevices = r.devices || data.mameDevices;
    toast(`Saved in ${r.file.replace(/^.*[\\/]/, '')}${general() ? ', for all MAME games' : ''}.`);
  } catch (err) { toast(err.message, true); }
  finally { busy = false; refreshDevices(); renderDevices(); render(); }
});
$('modalCancel').onclick = closeCapture;
$('modalRemoves').addEventListener('click', e => { const b = e.target.closest('[data-remove]'); if (b && capture) choose(b.dataset.remove, null); });
$('mouseZone').addEventListener('mousedown', e => { e.preventDefault(); const i = BROWSER_BUTTON.indexOf(e.button); if (capture && i >= 0) choose('mouse', MOUSE_BUTTONS[i]); });
$('mouseZone').addEventListener('contextmenu', e => e.preventDefault());
$('mouseMove').onclick = () => { if (capture) choose('mouse', capture.row.edit.field && /_(Y|V)$/.test(capture.row.edit.field.g) ? 'y' : 'x'); };
