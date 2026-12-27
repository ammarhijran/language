// The rest of the interface in the learner's language: everything that labels.js, shelfLabels.js
// and readingLabels.js do not hold. One file per language under js/labels/, and only the
// learner's own is loaded (English needs none), so the other three cost nothing at startup.
//
//   tx('Leave session')                                  a label
//   tx('Level {0}!', level)                              with values, which a translation may reorder
//   fill(tx('You wrote: {0}'), quoteElement)             with elements inside the sentence
//
// The key is the English text. Call tx() where a screen is drawn, never at module level: the
// language is known only after loadMoreLabels(). A table of data (badges, tips, news) keeps its
// English text and is passed through tx() where it is shown. Course text, notes and a learner's
// own words never go through it. A key that the older tables already hold is found there, so a
// label has one translation wherever it is shown. tests/more-labels.test.js checks every key.
import { label, teachingLanguage } from './labels.js';
import { shelfLabels } from './shelfLabels.js';
import { readingLabel } from './readingLabels.js';

export { courseName } from './labels.js';
export const MORE_LANGUAGES = ['tr', 'uk', 'ja', 'ar'];
let table = null;

/** Load the learner's language once, before the first screen is drawn. English loads nothing. */
export async function loadMoreLabels(from) {
  table = MORE_LANGUAGES.includes(from) ? (await import(`./labels/${from}.js`)).default : null;
}

/** The translation from any of the tables, or the English key itself. */
export function translationOf(key, from = teachingLanguage(), own = table) {
  if (!MORE_LANGUAGES.includes(from)) return key;
  if (own && Object.hasOwn(own, key)) return own[key];
  const shelf = shelfLabels(from)(key); // falls back to labels.js by itself
  return shelf !== key ? shelf : readingLabel(key);
}

/**
 * The locale for dates and weekday names next to translated text. English keeps the device's own, as
 * before. Arabic uses Western digits, like every other number the app draws.
 */
export const dateLocale = (from = teachingLanguage()) => ({ tr: 'tr', uk: 'uk', ja: 'ja', ar: 'ar-u-nu-latn' })[from];

const put = (text, values) => (values.length
  ? text.replace(/\{(\d+)\}/g, (slot, n) => (Number(n) < values.length ? values[n] : slot))
  : text);

/** The text in the learner's language, or in English where it has no translation. */
export function tx(key, ...values) {
  return put(translationOf(key), values);
}

/**
 * The parts of a sentence that has elements in it, in the order the sentence wants them:
 * fill(tx('That’s {0} - a different word.'), wordElement). Pass the result as children of h().
 */
export function fill(text, ...parts) {
  return text.split(/(\{\d+\})/).filter((piece) => piece !== '').map((piece) => {
    const slot = /^\{(\d+)\}$/.exec(piece);
    return slot && Number(slot[1]) < parts.length ? parts[slot[1]] : piece;
  });
}
