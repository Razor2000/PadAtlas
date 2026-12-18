// ---- Changes waiting for Update --------------------------------------------------------------
// A change to an emulator's controls isn't written when it is made: it waits, shown as if made,
// until the user clicks Update in the bar under the header. Then all of them are written in one go
// (for MAME, one MAME run). A change to one MAME game's controls is still written at once (capture.js).
//
// Kept by emulator and folder, so they survive closing PadAtlas:
//   MAME:   state.pending[folder]["P1_BUTTON1 standard"] = { token, seqType, seq, was, name, player }
//   others: state.pending["dolphin|gc|folder"]["1 Buttons/A"] = { port, key, seq, was, name, player }
//   state.written[…][the same id] = what PadAtlas last wrote there
// What was written is compared with what the emulator has each time its controls are read, so a
// change made outside PadAtlas (in the emulator's own menus, say) is noticed and can be put back.
import { emuDef, general, isMame, typeDef } from './config.js';
import { cleanName, mameAlts, playerOf } from './mame.js';
import { emu } from './render.js';
import { data, save, state } from './state.js';
import { t } from './text.js';
import { $, esc } from './util.js';

const store = () => isMame() ? emu('mame').path || '' : `${state.target}|${state.type}|${emu(state.target).path || ''}`;
const listOf = all => all[store()] || (all[store()] = {});
export const waiting = () => Object.values(state.pending[store()] || {}).sort((a, b) => (a.player || 9) - (b.player || 9) || (a.at || 0) - (b.at || 0));
export const emuName = () => isMame() ? 'MAME' : emuDef(state.target).name;
let made = 0;               // the order changes were made in, for Review and the tests
export let drift = [];      // controls PadAtlas wrote that the emulator now has otherwise: { id, seq, now, name, player }
let reviewing = false;

// Two settings with the same inputs, whatever their order (sep: how the emulator joins them)
const parts = (s, sep) => (sep ? (s || '').split(sep.trim()) : [s || '']).map(x => x.trim()).filter(x => x && x !== 'NONE').sort().join('\n');
const same = (a, b, sep) => a === b || parts(a, sep) === parts(b, sep);
// The waiting change for a control or a line, if there is one: { was, seq, … }
export const pendingOf = id => (state.pending[store()] || {})[id] || null;

// Keeps a change to a MAME general control as waiting, and shows it as made. Back to what it was: nothing waits.
export function queue(row, seq) {
  const f = row.edit.field, type = row.edit.seqType, id = `${f.token} ${type}`, list = listOf(state.pending);
  const was = id in list ? list[id].was : (f.seq[type] || '');
  if (same(seq, was, ' OR ')) { delete list[id]; seq = was; }      // the same inputs, perhaps in another order: nothing to write
  else list[id] = { token: f.token, seqType: type, seq, was, name: row.name, player: playerOf(f.token), at: ++made };
  f.seq[type] = seq;
  save();
}

// ---- Other emulators: a line of a port's settings --------------------------------------------
// The port's device and its controller number are lines too, kept on the port as pad.device and
// pad.padIndex rather than in pad.map
export const padIndexKey = port => typeDef().padIndex ? typeDef().padIndex.replace('{port}', port) : null;
function unquote(v) {
  const [pre, post] = (emuDef(state.target).syntax.quote || '{input}').split('{input}');
  let s = (v || '').trim();
  if (pre && s.startsWith(pre)) s = s.slice(pre.length);
  if (post && s.endsWith(post)) s = s.slice(0, -post.length);
  return s;
}
export function lineOf(pad, key) {
  if (key === typeDef().deviceKey) return pad.device || '';
  if (key === padIndexKey(pad.port)) return pad.padIndex || '';
  return pad.map[key] || '';
}
export function setLine(pad, key, value) {
  if (key === typeDef().deviceKey) pad.device = value;
  else if (key === padIndexKey(pad.port)) pad.padIndex = value;
  else pad.map[key] = value;
}
// A line's name for the bar: its control's (the longest key it starts with), or what it is
function nameOf(port, key) {
  const type = typeDef();
  if (key === type.deviceKey) return t('changes.device');
  if (key === padIndexKey(port)) return t('changes.padIndex');
  const c = type.controls.map(x => ({ x, k: x.key.replace('{port}', port) })).filter(({ k }) => key.startsWith(k)).sort((a, b) => b.k.length - a.k.length)[0];
  return c ? c.x.name : key;
}
// Keeps a change to one line of a port as waiting, and shows it on that port's settings
export function queueLine(pad, key, value) {
  const id = `${pad.port} ${key}`, list = listOf(state.pending);
  const was = id in list ? list[id].was : lineOf(pad, key);
  if (same(value, was, emuDef(state.target).syntax.or)) { delete list[id]; value = was; }
  else list[id] = { port: pad.port, key, seq: value, was, name: nameOf(pad.port, key), player: pad.port, at: ++made };
  setLine(pad, key, value);
  save();
}
// A port as just read: what waits goes on top, and, for the port on show, what PadAtlas wrote that
// the emulator no longer has is noted. Returns the port.
export function overlay(pad, shown = true) {
  if (!pad) return pad;
  const list = state.pending[store()] || {}, wrote = state.written[store()] || {};
  for (const it of Object.values(list).filter(x => x.port === pad.port)) {
    const now = lineOf(pad, it.key);
    it.elsewhere = now !== it.was && now !== it.seq;
    setLine(pad, it.key, it.seq);
  }
  if (shown) drift = Object.entries(wrote).filter(([id]) => !(id in list) && +id.split(' ')[0] === pad.port).map(([id, seq]) => {
    const key = id.slice(id.indexOf(' ') + 1), now = lineOf(pad, key);
    return now === seq ? null : { id, port: pad.port, key, seq, now, name: nameOf(pad.port, key), player: pad.port };
  }).filter(Boolean);
  return pad;
}
export const setPad = pad => { data.pad = overlay(pad); };

// A control's inputs without those of controllers that aren't connected. MAME reads such an input as
// "unknown" and keeps it in its file, so it is no change made outside PadAtlas: a controller
// unplugged, or a Steam Controller given back, would otherwise raise the notice for all it drove.
function here(seq) {
  const joys = (data.mameDevices || []).filter(d => d.class === 'joystick').map(d => d.index);
  const gone = a => /_UNKNOWN/.test(a) || (data.mameDevices && [...a.matchAll(/JOYCODE_(\d+)_/g)].some(m => !joys.includes(+m[1])));
  return seq.split(' OR ').map(a => a.trim()).filter(a => a && !gone(a)).join(' OR ');
}
// MAME's general controls as just read: what waits goes on top, and what PadAtlas wrote that MAME
// no longer has is noted. A waiting change whose control MAME changed meanwhile says so in Review.
export function setGeneral(fields) {
  data.fields = fields;
  if (!fields || !general()) return;
  const list = state.pending[store()] || {}, wrote = state.written[store()] || {};
  const field = token => fields.find(f => f.token === token);
  for (const it of Object.values(list)) {
    const f = field(it.token); if (!f) continue;
    const now = f.seq[it.seqType] || '';
    fresh.set(`${it.token} ${it.seqType}`, now);
    it.elsewhere = now !== it.was && now !== it.seq;
    f.seq[it.seqType] = it.seq;
  }
  drift = Object.entries(wrote).filter(([id]) => !(id in list)).map(([id, seq]) => {
    const [token, seqType] = id.split(' '), f = field(token), now = f ? f.seq[seqType] || '' : seq;
    return now === seq || here(now) === here(seq) ? null : { id, token, seqType, seq, now, name: cleanName(f.name), player: playerOf(token) };
  }).filter(Boolean);
}

// What MAME had for each waiting control when it was last read, under the waiting change
const fresh = new Map();
// Drops a player's waiting changes to MAME's general controls, back to what MAME has: for ones a
// fresh read shows to be out of date, which are then made again (automap.js)
export function forget(player) {
  const list = state.pending[store()] || {};
  for (const [id, it] of Object.entries(list)) {
    if (!it.token || it.player !== player) continue;
    const f = general() && (data.fields || []).find(x => x.token === it.token);
    if (f) f.seq[it.seqType] = fresh.has(id) ? fresh.get(id) : it.was;
    delete list[id];
  }
  save();
}

// After Update: what was written is remembered, and nothing waits
export function written(items) {
  const wrote = listOf(state.written);
  for (const it of items) wrote[it.token ? `${it.token} ${it.seqType}` : `${it.port} ${it.key}`] = it.seq;
  state.pending[store()] = {};
  reviewing = false;
  save();
}
// Puts each waiting control back to what it was
export function discard() {
  for (const it of waiting()) {
    if (it.token) {
      const f = general() && (data.fields || []).find(x => x.token === it.token);
      if (f) f.seq[it.seqType] = it.was;
    } else if (data.pad && data.pad.port === it.port) setLine(data.pad, it.key, it.was);
  }
  state.pending[store()] = {};
  reviewing = false;
  save();
}
// A change made outside PadAtlas: put PadAtlas's back (as waiting changes), or keep the emulator's
export function putBack() {
  const list = listOf(state.pending);
  for (const d of drift) {
    if (d.token) {
      list[d.id] = { token: d.token, seqType: d.seqType, seq: d.seq, was: d.now, name: d.name, player: d.player };
      const f = general() && (data.fields || []).find(x => x.token === d.token);
      if (f) f.seq[d.seqType] = d.seq;
    } else {
      list[d.id] = { port: d.port, key: d.key, seq: d.seq, was: d.now, name: d.name, player: d.player };
      if (data.pad && data.pad.port === d.port) setLine(data.pad, d.key, d.seq);
    }
  }
  drift = [];
  save();
}
export function keepTheirs() {
  const wrote = listOf(state.written);
  for (const d of drift) wrote[d.id] = d.now;
  drift = [];
  save();
}
export const toggleReview = () => { reviewing = !reviewing; };

// "Player 1: Button 1, Button 2 and 3 more. Player 2: Coin."
function summary(items) {
  const by = new Map();
  for (const it of items) by.set(it.player, [...new Set([...(by.get(it.player) || []), it.name])]);
  return [...by.entries()].sort((a, b) => (a[0] || 9) - (b[0] || 9)).map(([p, names]) => {
    const shown = names.length > 4 ? t('changes.more', { list: names.slice(0, 3).join(', '), n: names.length - 3 }) : names.join(', ');
    return `${p ? t('sends.player', { n: p }) : t('changes.other')}: ${shown}.`;
  }).join(' ');
}
// What a setting reads as: MAME's codes by name, another emulator's value as it is written
function said(seq, it) {
  if (it.token) return [...new Set(mameAlts(seq).map(a => a.text))].join(', ') || t('changes.nothing');      // a mouse and a light gun can read the same
  const v = unquote(seq);
  if (!v || v === emuDef(state.target).syntax.none) return t('changes.nothing');
  return it.key === padIndexKey(it.port) ? t('changes.padNumber', { n: +v + 1 }) : v;
}
const who = it => it.player ? `${t('sends.player', { n: it.player })} ${it.name}` : it.name;

// The bar under the header, on the players screen and in the detailed view alike
export function renderChanges() {
  const bar = $('changes'), items = waiting(), emu = emuName(), ready = isMame() ? general() && data.fields : data.pad;
  bar.classList.toggle('waiting', items.length > 0);
  bar.classList.toggle('drift', !items.length && drift.length > 0);
  if (items.length) {
    const head = items.length === 1 ? t('changes.one', { emu }) : t('changes.many', { emu, n: items.length });
    bar.innerHTML = `<p><b>${esc(head)}</b> ${esc(summary(items))}</p>
      <div class="acts"><button class="small primary" data-changes="update">${esc(t('changes.update', { emu }))}</button>
      <button class="small" data-changes="review" aria-expanded="${reviewing}">${esc(reviewing ? t('changes.hide') : t('changes.review'))}</button>
      <button class="small" data-changes="discard">${esc(t('changes.discard'))}</button></div>${reviewing ? `<ul>${items.map(it =>
        `<li><b>${esc(who(it))}</b>: ${esc(said(it.was, it))} → ${esc(said(it.seq, it))}${it.elsewhere ? ` <span class="warn">${esc(t('changes.elsewhere', { emu }))}</span>` : ''}</li>`).join('')}</ul>` : ''}`;
  } else if (drift.length) {
    bar.innerHTML = `<p><b>${esc(t('changes.drift', { emu, n: drift.length }))}</b> ${esc(drift.slice(0, 3).map(d => `${who(d)}: ${said(d.now, d)} (${t('changes.yours', { seq: said(d.seq, d) })})`).join('; '))}${drift.length > 3 ? '…' : ''}</p>
      <div class="acts"><button class="small" data-changes="putback">${esc(t('changes.putBack'))}</button>
      <button class="small" data-changes="keep">${esc(t('changes.keep', { emu }))}</button></div>`;
  } else if (ready && Object.keys(state.written[store()] || {}).length) {
    bar.innerHTML = `<p>${esc(t('changes.upToDate', { emu }))}</p>`;
  } else bar.innerHTML = '';
  bar.hidden = !bar.innerHTML;
}
