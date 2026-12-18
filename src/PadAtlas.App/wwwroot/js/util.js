// Small helpers every part of the page uses: finding an element, escaping text, filling in a
// config file's templates, and the message that pops up at the bottom.

export const $ = id => document.getElementById(id);

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const short = s => { const t = s.replace(/\s*\(.*$/, ''); return t.length > 13 ? t.slice(0, 12) + '…' : t; };

// Templates in a config file: "Button {n0}" is filled in with values, or read back to get the number
export const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m);
export const nums = n => ({ n0: n, n1: n + 1 });
// A key from a config file for one port: {port} is its number; {portAfter1} is too, but nothing for port 1
export const keyAt = (key, port) => key.replace('{portAfter1}', port === 1 ? '' : port).replace('{port}', port);
export const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function unfill(t, text) {
  if (!t) return null;
  const m = text.match(new RegExp('^' + rxEsc(t).replace(/\\\{n[01]\\\}/, '(\\d+)') + '$'));
  return m ? +m[1] - (t.includes('{n1}') ? 1 : 0) : null;
}

export let toastTimer;
export function toast(text, err, ms) {
  const t = $('toast'); t.textContent = text; t.className = err ? 'err' : ''; t.hidden = false;
  t.setAttribute('role', err ? 'alert' : 'status');      // an error is read out at once
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms || (err ? 9000 : 4000));
}
