// ---- Changes waiting for Update --------------------------------------------------------------
// A change to MAME's general controls isn't written when it is made: it waits, shown as if made,
// until the user clicks Update in the bar under the header. Then all of them are written in one
// MAME run. A change for one game is still written at once (capture.js).
//
// Kept by MAME folder, so they survive closing PadAtlas:
//   state.pending[folder]["P1_BUTTON1 standard"] = { token, seqType, seq, was, name, player }
//   state.written[folder]["P1_BUTTON1 standard"] = the sequence PadAtlas last wrote
// What was written is compared with what MAME has each time its controls are read, so a change
// made outside PadAtlas (in MAME's own menu, say) is noticed and can be put back.
import { general } from './config.js';
import { cleanName, mameAlts, playerOf } from './mame.js';
import { emu } from './render.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { $, esc } from './util.js';

const folder = () => emu('mame').path || '';
const listOf = store => store[folder()] || (store[folder()] = {});
export const waiting = () => Object.values(state.pending[folder()] || {}).sort((a, b) => (a.player || 9) - (b.player || 9) || (a.at || 0) - (b.at || 0));
let made = 0;               // the order changes were made in, for Review and the tests
export let drift = [];      // controls PadAtlas wrote that MAME now has otherwise: { token, seqType, seq, now, name, player }
let reviewing = false;

// Keeps a change to a general control as waiting, and shows it as made. Back to what it was: nothing waits.
export function queue(row, seq) {
  const f = row.edit.field, type = row.edit.seqType, id = `${f.token} ${type}`, list = listOf(state.pending);
  const was = id in list ? list[id].was : (f.seq[type] || '');
  if (seq === was) delete list[id];
  else list[id] = { token: f.token, seqType: type, seq, was, name: row.name, player: playerOf(f.token), at: ++made };
  f.seq[type] = seq;
  save();
}

// MAME's general controls as just read: what waits goes on top, and what PadAtlas wrote that MAME
// no longer has is noted. A waiting change whose control MAME changed meanwhile says so in Review.
export function setGeneral(fields) {
  data.fields = fields;
  if (!fields || !general()) return;
  const list = state.pending[folder()] || {}, wrote = state.written[folder()] || {};
  const field = token => fields.find(f => f.token === token);
  for (const it of Object.values(list)) {
    const f = field(it.token); if (!f) continue;
    const now = f.seq[it.seqType] || '';
    it.elsewhere = now !== it.was && now !== it.seq;
    f.seq[it.seqType] = it.seq;
  }
  drift = Object.entries(wrote).filter(([id]) => !(id in list)).map(([id, seq]) => {
    const [token, seqType] = id.split(' '), f = field(token), now = f ? f.seq[seqType] || '' : seq;
    return now === seq ? null : { token, seqType, seq, now, name: cleanName(f.name), player: playerOf(token) };
  }).filter(Boolean);
}

// After Update: what was written is remembered, and nothing waits
export function written(writes) {
  const wrote = listOf(state.written);
  for (const w of writes) wrote[`${w.token} ${w.seqType}`] = w.seq;
  state.pending[folder()] = {};
  reviewing = false;
  save();
}
// Puts each waiting control back to what it was
export function discard() {
  for (const it of waiting()) {
    const f = general() && (data.fields || []).find(x => x.token === it.token);
    if (f) f.seq[it.seqType] = it.was;
  }
  state.pending[folder()] = {};
  reviewing = false;
  save();
}
// A change made outside PadAtlas: put PadAtlas's back (as waiting changes), or keep MAME's
export function putBack() {
  const list = listOf(state.pending);
  for (const d of drift) {
    list[`${d.token} ${d.seqType}`] = { token: d.token, seqType: d.seqType, seq: d.seq, was: d.now, name: d.name, player: d.player };
    const f = general() && (data.fields || []).find(x => x.token === d.token);
    if (f) f.seq[d.seqType] = d.seq;
  }
  drift = [];
  save();
}
export function keepTheirs() {
  const wrote = listOf(state.written);
  for (const d of drift) wrote[`${d.token} ${d.seqType}`] = d.now;
  drift = [];
  save();
}
export const toggleReview = () => { reviewing = !reviewing; };

// "Player 1: Button 1, Button 2 and 3 more. Player 2: Coin."
function summary(items) {
  const by = new Map();
  for (const it of items) by.set(it.player, [...(by.get(it.player) || []), it.name]);
  return [...by.entries()].sort((a, b) => (a[0] || 9) - (b[0] || 9)).map(([p, names]) => {
    const shown = names.length > 4 ? t('changes.more', { list: names.slice(0, 3).join(', '), n: names.length - 3 }) : names.join(', ');
    return `${p ? t('sends.player', { n: p }) : t('changes.other')}: ${shown}.`;
  }).join(' ');
}
const said = seq => [...new Set(mameAlts(seq).map(a => a.text))].join(', ') || t('changes.nothing');      // a mouse and a light gun can read the same
const who = it => it.player ? `${t('sends.player', { n: it.player })} ${it.name}` : it.name;

// The bar under the header, on the players screen and in the detailed view alike
export function renderChanges() {
  const bar = $('changes'), items = waiting();
  bar.classList.toggle('waiting', items.length > 0);
  bar.classList.toggle('drift', !items.length && drift.length > 0);
  if (items.length) {
    const head = items.length === 1 ? t('changes.one') : t('changes.many', { n: items.length });
    bar.innerHTML = `<p><b>${esc(head)}</b> ${esc(summary(items))}</p>
      <div class="acts"><button class="small primary" data-changes="update">${esc(t('changes.update'))}</button>
      <button class="small" data-changes="review" aria-expanded="${reviewing}">${esc(reviewing ? t('changes.hide') : t('changes.review'))}</button>
      <button class="small" data-changes="discard">${esc(t('changes.discard'))}</button></div>${reviewing ? `<ul>${items.map(it =>
        `<li><b>${esc(who(it))}</b>: ${esc(said(it.was))} → ${esc(said(it.seq))}${it.elsewhere ? ` <span class="warn">${esc(t('changes.elsewhere'))}</span>` : ''}</li>`).join('')}</ul>` : ''}`;
  } else if (drift.length) {
    bar.innerHTML = `<p><b>${esc(t('changes.drift', { n: drift.length }))}</b> ${esc(drift.slice(0, 3).map(d => `${who(d)}: ${said(d.now)} (${t('changes.yours', { seq: said(d.seq) })})`).join('; '))}${drift.length > 3 ? '…' : ''}</p>
      <div class="acts"><button class="small" data-changes="putback">${esc(t('changes.putBack'))}</button>
      <button class="small" data-changes="keep">${esc(t('changes.keep'))}</button></div>`;
  } else if (general() && data.fields && Object.keys(state.written[folder()] || {}).length) {
    bar.innerHTML = `<p>${esc(t('changes.upToDate'))}</p>`;
  } else bar.innerHTML = '';
  bar.hidden = !bar.innerHTML;
}
