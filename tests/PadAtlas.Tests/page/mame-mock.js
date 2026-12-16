// Stands in for MAME in the page tests that need it: the page's requests about MAME are answered
// from what a real MAME reported (the fixtures folder), and changes are applied to that copy.
// Every MAME request is kept in window.CALLS. Everything else still goes to the real web host.
// FIXTURES and KEY are put in front of this file by the runner.
window.CALLS = [];
(() => {
  const clone = o => JSON.parse(JSON.stringify(o));
  const games = { '': clone(FIXTURES.general), sf2ce: clone(FIXTURES.sf2ce), vr: clone(FIXTURES.vr) };
  const real = async (path, body) => {
    const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-PadAtlas-Key': KEY }, body: JSON.stringify(body || {}) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Something went wrong.');
    return j;
  };
  window.mockApi = async (path, body) => {
    if (path === 'state') {
      const s = await real(path, body), mine = { path: 'C:\\Emulators\\MAME', version: '0.289', found: true };
      s.emulators = s.emulators.map(e => e.id === 'mame' ? { ...e, ...mine, installs: [mine] } : e);
      s.mameGames = ['sf2ce', 'vr'];
      return s;
    }
    if (!path.startsWith('mame/')) return real(path, body);
    CALLS.push({ path, ...body });
    await new Promise(r => setTimeout(r, 20));
    const g = games[body.game || ''];
    if (!g) throw new Error(`MAME couldn't start "${body.game}".`);
    if (path === 'mame/write') {
      const f = g.fields.find(f => f.token === body.token && f.tag === body.tag && f.mask === body.mask);
      if (!f) throw new Error('That control isn\'t one MAME reported.');
      f.seq[body.seqType] = body.seq;
    }
    if (path === 'mame/writegeneral')       // several of the general controls in one MAME run
      for (const w of body.writes) {
        const f = g.fields.find(f => f.token === w.token);
        if (!f) throw new Error(`MAME rejected some of the changes: ${w.token} (input not found)`);
        f.seq[w.seqType] = w.seq;
      }
    if (path === 'mame/mouse')
      for (const d of g.devices) { if (d.class === 'mouse') d.enabled = body.mode === 'mouse'; if (d.class === 'lightgun') d.enabled = body.mode === 'gun'; }
    return { game: body.game, fields: clone(g.fields), devices: clone(g.devices), backup: '', file: 'mame.ini' };
  };
})();
