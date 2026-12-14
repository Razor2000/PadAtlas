// The colour theme: the system's, or the user's own choice of light or dark, which is remembered.
// The colours themselves are in style.css; this only says which set is in use.
import { save, state } from './state.js';
import { $ } from './util.js';

const systemLight = matchMedia('(prefers-color-scheme: light)');
// The theme on show now, whoever chose it
export const shownTheme = () => state.theme === 'system' ? (systemLight.matches ? 'light' : 'dark') : state.theme;

export function applyTheme() {
  if (state.theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
  $('themeSel').value = state.theme;
  // The Windows app colours its title bar to match
  if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage({ theme: shownTheme() });
}

$('themeSel').onchange = () => { state.theme = $('themeSel').value; save(); applyTheme(); };
systemLight.addEventListener('change', applyTheme);
applyTheme();
