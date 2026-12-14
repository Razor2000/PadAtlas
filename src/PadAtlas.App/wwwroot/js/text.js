// ---- The page's wording ------------------------------------------------------------------------
// t('backup.done', { file, when }) gives the line of that name from the language file, with its
// {values} filled in. The result is plain text: escape it (esc) before putting it into HTML.
// A name with no line comes back as the name, so a missing line shows up instead of a blank.
import en from '../lang/en.js';
import { fill } from './util.js';

export const lines = en;
export const t = (name, values = {}) => fill(lines[name] ?? name, values);
