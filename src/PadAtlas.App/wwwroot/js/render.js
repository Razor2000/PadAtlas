// Draws the page from what is known: the header's lists, the Emulators page, the drawing on the
// right, the device panels on the left and the list of mappings.
import { choose } from './capture.js';
import { scopeRows, usesOf } from './clash.js';
import { cfg, drawingOf, emuDef, general, isMame, keyLabel, typeDef, typeLabel, typesOf } from './config.js';
import { ctlLabel, device, devices, isSel, mameOf, mouseMode, padCount, padDevices } from './devices.js';
import { iniRows } from './ini.js';
import { has, isAnalogAxis, mamePlayers, mameRows, mameType, playerFields } from './mame.js';
import { looksOptions, mouseButtons, panels, syncPanels } from './panels.js';
import { renderChanges } from './pending.js';
import { buttonsFor, ctlName, emulatorKey, senderOf, sendsKeys, sendsOf } from './sends.js';
import { data, saved, state } from './state.js';
import { t } from './text.js';
import { $, esc, short } from './util.js';

// "Use it as player N": each control on show, the button of the controller that should drive it,
// the key that button sends (learnt by pressing), and whether the emulator already uses that key.
// One click sets every control that doesn't to its key (useKeys in capture.js).
function steamCard(d, box) {
  const who = state.target === 'mame' ? t('sends.player', { n: state.player }) : t('sends.port', { n: state.player });
  // keys can't move an analog control; its + and - can
  const list = buttonsFor(rows.filter(r => !isAnalogAxis(r)).map(r => ({ r, name: r.name, g: r.edit.field && r.edit.field.g })));
  for (const w of list) {
    w.key = w.on && sendsOf(d)[w.on];
    w.has = w.r.alts.filter(a => a.dev === 'kb' && a.ctl && !a.gone).map(a => a.ctl);
    w.state = !w.on ? 'none' : !w.key ? 'unknown' : emulatorKey(w.key) ? 'bad' : w.has.includes(w.key) ? 'ok' : 'change';
    w.also = w.state === 'change' ? usesOf(scopeRows(), w.r, 'kb:' + w.key) : [];
  }
  const changes = list.filter(w => w.state === 'change');
  box.changes = changes.map(w => ({ row: w.r, key: w.key }));
  const summary = t('sends.setup', { who, done: list.filter(w => w.state === 'ok').length, total: list.length });
  const cap = k => `<span class="kcap">${esc(keyLabel(k))}</span>`;
  const items = list.map(w => {
    const what = {
      ok: () => `<span class="by">✓ ${cap(w.key)}</span>`,
      change: () => `${esc(t('sends.sends'))} ${cap(w.key)}${w.has.length ? ` <span class="was">${esc(t('sends.now', { keys: w.has.map(keyLabel).join(', ') }))}</span>` : ''}${
        w.also.length ? ` <span class="clash">${esc(t('sends.also', { what: w.also.join(', ') }))}</span>` : ''}`,
      unknown: () => `<span class="was">${esc(t('sends.notLearnt'))}</span>`,
      bad: () => `<span class="clash">${esc(t('sends.emulatorKey', { key: keyLabel(w.key) }))}</span>`,
      none: () => `<span class="was">${esc(t('sends.noButton'))}</span>`,
    }[w.state]();
    return `<li class="${w.state}"><b>${esc(w.name)}</b> ← ${w.on ? esc(ctlName(d, w.on)) + ' ' : ''}${what}</li>`;
  }).join('');
  const make = box.querySelector('[data-usekeys]');
  make.textContent = changes.length ? t('sends.use', { who, n: changes.length }) : t('sends.used', { who });
  make.disabled = !changes.length;
  // Any player: the same buttons as at the top of the right-hand side, which they also switch
  const label = n => state.target === 'mame' ? t('sends.player', { n }) : t('sends.port', { n });
  const players = [...$('players').querySelectorAll('[data-player]')].map(b => { const n = +b.dataset.player;
    return `<button class="small${n === state.player ? ' sel' : ''}" data-steamplayer="${n}" aria-pressed="${n === state.player}"${b.disabled ? ' disabled' : ''}>${esc(label(n))}</button>`; }).join('');
  const sig = summary + items + players;
  if (box.dataset.sig === sig) return;          // not while the user reads it
  box.dataset.sig = sig;
  box.querySelector('summary').textContent = summary;
  box.querySelector('.who').innerHTML = `<span>${esc(t('sends.for'))}</span> ${players}`;
  box.querySelector('.who').setAttribute('aria-label', t('sends.for'));
  box.querySelector('.how').textContent = t('sends.how');
  box.querySelector('ul').innerHTML = items;
}

export let rows = [];          // [{ alts, srcs, other, dst, name, edit }]: what is on show, set by render()

// Puts the drawing on the right and fits it to the rows: parts for controls that aren't there are hidden
export function showDrawing(file) {
  const svg = drawingOf(file);
  if (!svg) return message(`The drawing "${file}" is missing from the config folder, or isn't a valid SVG file.`, true);
  const box = $('target');
  box.innerHTML = svg;
  const used = new Set(rows.map(r => r.dst.slice(2)));
  const any = (el, attr) => el.getAttribute(attr).split(/\s+/).some(t => used.has(t));
  for (const el of box.querySelectorAll('[data-c]')) {
    const c = el.getAttribute('data-c');
    el.id = 't-' + c; el.classList.add('c');
    if (!used.has(c)) el.style.display = 'none';
  }
  for (const el of box.querySelectorAll('[data-if]')) if (!any(el, 'data-if')) el.style.display = 'none';
  for (const el of box.querySelectorAll('[data-unless]')) if (any(el, 'data-unless')) el.style.display = 'none';
  for (const el of box.querySelectorAll('[data-name]')) {
    const row = rows.find(r => r.dst === 't-' + el.getAttribute('data-name'));
    el.textContent = row ? short(row.name) : '';
  }
}

// ---- Rendering -------------------------------------------------------------------------------
export const emu = id => data.emulators.find(e => e.id === id) || { found: false, path: '' };
// "manage" adds a button that opens the Emulators page, for a message that page can put right
export const message = (text, err, manage) => { $('target').innerHTML = `<div class="msg${err ? ' err' : ''}">${esc(text)}${manage ? `<button class="small" data-manage="${manage === 'find' ? 'find' : ''}">${manage === 'find' ? 'Find my emulators' : 'Emulators…'}</button>` : ''}</div>`; };
export const MANAGE = '__manage';      // the emulator list's last entry, which opens the Emulators page
export const srcsOf = el => (el.dataset.a || '').split(' ').filter(Boolean);

export function render() {
  // Emulator, then the installed copy of it, then what kind of controller to set up
  if (cfg.emulators.length && !cfg.emulators.some(e => e.id === state.target)) state.target = (cfg.emulators.find(e => e.id === 'mame') || cfg.emulators[0]).id;
  renderChanges();       // the bar of changes waiting for Update
  // Only emulators that are set up are offered; the rest are on the Emulators page, which the last entry opens
  const setUp = cfg.emulators.filter(e => emu(e.id).found);
  if (setUp.length && !setUp.some(e => e.id === state.target)) state.target = (setUp.find(e => e.id === 'mame') || setUp[0]).id;
  const types = typesOf(state.target), here = emu(state.target);
  if (types.length && !types.some(t => t.id === state.type)) state.type = types[0].id;
  $('targetSel').innerHTML = (setUp.length ? setUp.map(e => `<option value="${esc(e.id)}"${e.id === state.target ? ' selected' : ''}>${esc(e.name)}</option>`).join('')
                                           : '<option value="" selected>No emulator set up</option>')
    + `<option value="${MANAGE}">Manage emulators…</option>`;
  $('versionSel').innerHTML = (here.installs || []).length
    ? here.installs.map(i => `<option value="${esc(i.path)}"${i.path === here.path ? ' selected' : ''}>${esc(i.version || i.path.replace(/^.*[\\/]/, ''))}</option>`).join('')
    : '<option value="">not installed</option>';
  $('versionSel').disabled = (here.installs || []).length < 2;
  $('versionSel').title = here.path || 'Choose the folder it is installed in, on the Emulators page';
  $('typeSel').innerHTML = types.map(t => `<option value="${esc(t.id)}"${t.id === state.type ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
  $('typeSel').disabled = types.length < 2;
  $('gameBox').style.display = state.target === 'mame' && state.type === 'game' ? '' : 'none';
  $('gameList').innerHTML = data.mameGames.map(g => `<option value="${esc(g)}">`).join('');
  if (document.activeElement !== $('gameInput')) $('gameInput').value = state.game;
  $('hideUnconfirmed').checked = state.hideUnconfirmed;
  $('showLines').checked = state.showLines;

  // A config file with a problem is only listed on the Emulators page, so its button says there is one
  $('manageToggle').classList.toggle('warn', cfg.problems.length > 0);
  $('manageToggle').title = cfg.problems.length ? 'A config file was left out because of a problem' : 'Where each emulator is installed';

  // The Emulators page: each emulator, then a line for every copy of it the user has pointed the app at
  $('emulators').innerHTML = data.emulators.map(e => {
    const copies = (e.installs || []).map(i =>
      `<div class="copy"><span class="ver">${esc(i.version || '')}</span><span class="path" title="${esc(i.path)}">${esc(i.path)}</span>
       ${!i.found ? '<span class="badge">not there now</span>' : i.path === e.path ? '<span class="badge ok">in use</span>'
                  : `<button class="small" data-use="${esc(e.id)}" data-path="${esc(i.path)}">Use this one</button>`}
       <button class="small" data-forget="${esc(e.id)}" data-path="${esc(i.path)}" title="PadAtlas forgets this folder. Nothing is deleted.">Remove</button></div>`).join('');
    return `<div class="emu"><div class="emuhead"><b>${esc(e.name)}</b><span class="badge ${e.found ? 'ok' : ''}">${e.found ? 'found' : 'not set'}</span><span class="spacer"></span>
      ${e.found && emuDef(e.id).adapter === 'mame' ? `<button class="small" data-plugin="${data.mamePlugin ? 'remove' : 'add'}" title="Shows your controller over the game, each button labelled with what it does in that game. It is a MAME plugin: this copies it into MAME's plugins folder and turns it on in plugin.ini.">${data.mamePlugin ? 'Remove in-game overlay' : 'Add in-game overlay'}</button>` : ''}
      <button class="small" data-browse="${esc(e.id)}">${copies ? 'Add another copy…' : 'Choose folder…'}</button></div>
      ${copies || '<div class="copy none">Choose the folder it is installed in</div>'}</div>`; }).join('');
  $('cfgProblems').innerHTML = cfg.problems.length ? `<div class="problems"><b>Config files left out because of a problem</b>${cfg.problems.map(p => `<div>${esc(p)}</div>`).join('')}</div>` : '';
  $('cfgNote').innerHTML = 'Every controller and emulator is a file in the app\'s config folder.'
    + (cfg.folders.user ? ` Your own files go in <span>${esc(cfg.folders.user)}</span>.` : '')
    + (data.canImport === false ? ' A file can only be added on the computer PadAtlas is running on.' : ' Add one here, or put it in that folder and reload.');
  $('cfgAdd').hidden = data.canImport === false;

  // Players: a game offers the ones it has; MAME's general controls go from 1 to 4; other emulators have ports
  const ports = !isMame() && typeDef() ? typeDef().ports : 4;
  const players = state.target === 'mame' && !general() ? mamePlayers() : [1, 2, 3, 4].slice(0, ports);
  if (state.target !== 'mame' && !players.includes(state.player)) state.player = 1;
  if (state.target === 'mame' && data.fields && !players.includes(state.player)) state.player = players[0] || 1;
  $('playerLabel').textContent = state.target === 'mame' ? 'Player' : 'Port';
  $('players').innerHTML = [1, 2, 3, 4].map(n =>
    `<button data-player="${n}" class="${n === state.player ? 'sel' : ''}" aria-pressed="${n === state.player}"${players.includes(n) || (state.target === 'mame' && !data.fields) ? '' : ' disabled'}>${n}</button>`).join('');

  // Right-hand drawing
  rows = [];
  if (state.target === 'mame' && data.fields) {
    const fields = playerFields();
    rows = mameRows(fields);
    showDrawing(mameType(fields).drawing);
    const name = `MAME${here.version ? ' ' + here.version : ''}`;
    $('mapTitle').textContent = general() ? `My devices → ${name}: ${typeLabel().toLowerCase()}, player ${state.player}`
                                          : `My devices → ${name}: ${state.game}, player ${state.player}`;
    const mouseOff = isSel('mouse') && mouseMode() === 'off' ? ' The mouse is switched off in MAME, so mouse mappings will not respond until you turn it on in the Mouse panel.' : '';
    $('about').textContent = (general()
      ? 'These are MAME\'s general controls, read live from MAME. Every game uses them unless it has settings of its own, and buttons, Start and Coin are shared by all three types. Changes are made by MAME itself and saved in cfg\\default.cfg, with the previous file copied to cfg\\padatlas_backup. To see or change a game that has its own settings, choose "One game…".'
      : `Read live from MAME for "${state.game}". Changes are made by MAME itself, saved in cfg\\${state.game}.cfg (this game) or cfg\\default.cfg (all games), with the previous files copied to cfg\\padatlas_backup.`) + mouseOff;
  } else if (!isMame() && data.pad && typeDef()) {
    const def = emuDef(state.target), type = typeDef();
    rows = iniRows(data.pad, type, def.syntax);
    showDrawing(type.drawing);
    $('mapTitle').textContent = `My devices → ${def.name}${here.version ? ' ' + here.version : ''}: ${type.name}, port ${data.pad.port}`;
    $('about').textContent = `Read from ${data.pad.file}. `
      + (!type.deviceKey ? '' : data.pad.device ? `This port's own device is "${data.pad.device}".` : 'This port has no device yet; the first one you map becomes it.')
      + ' The previous file is copied to padatlas_backup beside it before any change.'
      + (data.pad.plugged ? '' : ` Port ${data.pad.port} has no controller plugged in yet. ${data.pad.pluggedHint}`)
      + (type.note ? ' ' + type.note : '');
  } else {
    $('mapTitle').textContent = 'Mappings';
  }

  // What each row shows: lines for ticked devices, text for everything else
  // A key that a ticked controller sends is that controller's button too: the line starts there
  const senders = padDevices().filter(d => isSel(d.id) && sendsKeys(d));
  const via = a => a.dev === 'kb' && a.ctl ? senders.flatMap(d => { const c = senderOf(d, a.ctl); return c ? [`${d.id}:${c}`] : []; }) : [];
  for (const r of rows) {
    r.srcs = [...new Set([...r.alts.filter(a => a.dev && a.ctl && isSel(a.dev)).map(a => `${a.dev}:${a.ctl}`), ...r.alts.flatMap(via)])];
    r.other = [...new Set(r.alts.filter(a => !a.gone && !(a.dev && a.ctl && isSel(a.dev)) && !via(a).length).map(a => a.text))];
  }
  const scope = scopeRows();
  for (const r of rows) r.dups = [...new Set(r.alts.filter(a => a.dev && a.ctl).flatMap(a =>
    usesOf(scope, r, `${a.dev}:${a.ctl}`, a.raw).map(n => `${a.text} is also ${n}`)))];
  document.querySelectorAll('#target .c').forEach(c => c.classList.toggle('mapped', rows.some(r => r.dst === c.id && r.srcs.length)));

  // Left-hand panels
  syncPanels();
  const firstFor = src => rows.find(r => r.srcs.includes(src));
  for (const d of devices) {
    const p = panels[d.id]; if (!p) continue;
    p.root.querySelector('.phead b').textContent = d.label;
    const sub = p.root.querySelector('.phead .sub');
    if (d.kind === 'pad') {
      const looks = p.root.querySelector('[data-looks]'), options = looksOptions(d);
      if (looks.dataset.options !== options) { looks.innerHTML = options; looks.dataset.options = options; }     // not while it is open
      const count = padCount(d);
      const got = [...Array(count).keys()].filter(i => state.confirmed.has(`${d.key}:b${i}`)).length;
      const sends = sendsKeys(d) ? sendsOf(d) : {}, learnt = Object.keys(sends).length;
      sub.innerHTML = `<b>${got}</b> of ${count} buttons${state.confirmed.has(d.key + ':stick') ? ' + stick' : ''} confirmed by pressing`
        + (sendsKeys(d) ? ` · ${esc(learnt ? t('sends.count', { n: learnt }) : t('sends.none'))}` : '');
      if (p.steam) p.steam.hidden = !sendsKeys(d);
      if (p.steam && sendsKeys(d)) steamCard(d, p.steam);
      for (const [id, el] of Object.entries(p.ctls)) {
        if (id === 'stick') { el.classList.toggle('confirmed', state.confirmed.has(d.key + ':stick')); continue; }
        const row = firstFor(`${d.id}:b${id}`), ok = state.confirmed.has(`${d.key}:b${id}`), key = sends['b' + id];
        el.querySelector('.tag').textContent = (key ? `${keyLabel(key)} · ` : '') + (row ? short(row.name) : `Button ${+id + 1}`);
        el.classList.toggle('confirmed', ok);
        el.classList.toggle('hidden', (state.hideUnconfirmed && !ok) || +id >= count);
      }
    } else if (d.kind === 'keyboard') {
      const keys = [...new Set(rows.flatMap(r => r.alts.filter(a => a.dev === 'kb' && a.ctl).map(a => a.ctl)))];
      sub.textContent = keys.length ? 'Keys this player uses. Press one to see what it drives.' : '';
      p.keys.innerHTML = keys.length
        ? keys.map(k => `<span class="keywrap"><span class="key" data-a="kb:${esc(k)}">${esc(keyLabel(k))}</span><span class="tag">${esc(short(firstFor('kb:' + k).name))}</span></span>`).join('')
        : '<span class="empty">No keys are mapped for this player. Click a control on the right, then press a key.</span>';
    } else {
      const count = mouseButtons(), mode = mouseMode();
      // MAME ignores the mouse until it is switched on: for every game, or for the one game being shown
      const mameSwitch = state.target === 'mame' && data.fields && mameOf('mouse').length
        ? `<label class="mm">In MAME (${general() ? 'all games' : esc(state.game) + ' only'})
             <select data-mousemode>${[['off', 'Off'], ['mouse', 'On, as a mouse'], ['gun', 'On, as a light gun']].map(([v, l]) => `<option value="${v}"${v === mode ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
        : '';
      sub.innerHTML = `${count} buttons found. Click and move over the picture to test.`;
      const head = p.root.querySelector('.phead'), old = head.querySelector('.mm');
      if (old) old.remove();
      head.insertAdjacentHTML('beforeend', mameSwitch);
      p.root.querySelector('[data-a="mouse:b4"]').style.display = count >= 4 ? '' : 'none';
      p.root.querySelector('[data-a="mouse:b5"]').style.display = count >= 5 ? '' : 'none';
      const item = (ctl, label) => { const row = firstFor('mouse:' + ctl); return `<li><b>${label}</b> ${row ? '→ ' + esc(row.name) : '<span class="none">not used</span>'}</li>`; };
      p.list.innerHTML = item('left', 'Left button') + item('right', 'Right button') + item('middle', 'Middle button')
        + (count >= 4 ? item('b4', 'Button 4 (side)') : '') + (count >= 5 ? item('b5', 'Button 5 (side)') : '')
        + item('x', 'Move left / right') + item('y', 'Move up / down');
    }
  }
  document.querySelectorAll('#panels [data-a]').forEach(el => el.classList.toggle('mapped', srcsOf(el).some(s => firstFor(s))));

  $('mapRows').innerHTML = rows.map((r, k) =>
    `<tr data-k="${k}"><td>${r.srcs.length ? r.srcs.map(s => esc(ctlLabel(...s.split(':')))).join(', ') : '<span class="none">nothing</span>'}</td><td class="arrow">→</td>
     <td>${esc(r.name)}${r.dups.length ? `<div class="warn">⚠ ${esc(r.dups.join('; '))}</div>` : ''}</td><td class="k">${esc(r.other.join(', '))}</td><td class="e"><button class="small" data-edit="${k}" aria-label="Change ${esc(r.name)}">Change…</button></td></tr>`).join('');
}
