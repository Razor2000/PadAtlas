// Requests to the app. The Windows app answers them in its own process; the web host over HTTP,
// where every request must carry the key.

// What the address carries after "#": game=<name> to open on, and key=<key> when the page is served
// by the web host, which wants the key with every request. The key is remembered and taken out of the address.
export const hashArgs = new URLSearchParams(location.hash.slice(1));
export const webKey = (() => {
  const remembered = { get: () => { try { return localStorage.getItem('padatlas.key') || ''; } catch { return ''; } },
                       set: k => { try { localStorage.setItem('padatlas.key', k); } catch { /* private browsing: keep it for this visit only */ } } };
  const k = hashArgs.get('key');
  if (!k) return remembered.get();
  remembered.set(k);
  history.replaceState(null, '', location.pathname + location.search);
  return k;
})();

// The keyed address pasted into a tab that already has the page open only changes the part after "#"
window.addEventListener('hashchange', () => { if (new URLSearchParams(location.hash.slice(1)).get('key')) location.reload(); });

export async function api(path, body) {
  if (window.mockApi) return window.mockApi(path, body || {});   // test hook
  const headers = { 'Content-Type': 'application/json', ...(webKey ? { 'X-PadAtlas-Key': webKey } : {}) };
  const r = await fetch('/api/' + path, { method: 'POST', headers, body: JSON.stringify(body || {}) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}
