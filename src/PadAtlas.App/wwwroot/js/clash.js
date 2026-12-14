// ---- The same input on two controls -----------------------------------------------------------
import { general, typeDef } from './config.js';
import { generic, mameRows, playerOf } from './mame.js';
import { rows } from './render.js';
import { data, state } from './state.js';
import { $ } from './util.js';

export const rowId = r => r.edit.kind === 'mame' ? `${r.edit.field.token}/${r.edit.seqType}` : r.edit.key;
// Every control that could share an input with the ones on show: for MAME all the players, otherwise this port
export function scopeRows() {
  if (!(state.target === 'mame' && data.fields)) return rows.map(r => ({ r, who: '' }));
  const show = general() ? new RegExp(typeDef().show) : null;
  const fields = data.fields.map(f => ({ ...f, g: generic(f.token) }))
    .filter(f => playerOf(f.token) && (!show || (show.test(f.g) && !/^P\d+_START$/.test(f.token))));
  return mameRows(fields).map(r => { const p = playerOf(r.edit.field.token); return { r, who: p === state.player ? '' : `player ${p}'s ` }; });
}
// MAME's general controls give one input to controls no game has together (a pedal and Button 1, a paddle and a
// dial), so there only two digital controls count. In one game, and in other emulators, any two do.
export const canClash = (a, b) => !(a.edit.kind === 'mame' && general() && (a.edit.field.analog || b.edit.field.analog));
// The other controls an input ("kb:KeyQ") already drives
// (given "raw" too, only where it is written the same way: MAME can see the mouse as a mouse and as a light gun)
export const usesOf = (scope, row, src, raw) => scope.filter(o => rowId(o.r) !== rowId(row) && canClash(row, o.r)
  && o.r.alts.some(a => a.dev && a.ctl && `${a.dev}:${a.ctl}` === src && (raw === undefined || a.raw === raw))).map(o => o.who + o.r.name);
