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
 * The locale for dates and weekday names next to translated text. English keeps the device's own English
 * (Dec 25 or 25 Dec); on a phone set to another language it is plain English, or "Next: 3 words on" would end
 * with an Arabic weekday. Arabic uses Western digits, like every other number the app draws.
 */
export const dateLocale = (from = teachingLanguage()) => ({ tr: 'tr', uk: 'uk', ja: 'ja', ar: 'ar-u-nu-latn' })[from]
  ?? (/^en\b/i.test(globalThis.navigator?.language || 'en') ? undefined : 'en');

const put = (text, values) => (values.length
  ? text.replace(/\{(\d+)\}/g, (slot, n) => (Number(n) < values.length ? values[n] : slot))
  : text);

/** The text in the learner's language, or in English where it has no translation. */
export function tx(key, ...values) {
  const text = translationOf(key);
  return put(text === key ? plain(key) : text, values);
}

/**
 * Two texts that are one word in English can need two words elsewhere ("moon" in the sky, and the
 * kind of Arabic letter). Such a key says which it is after " ## "; English shows the part before it.
 */
export const plain = (key) => key.split(' ## ')[0];

/**
 * A translated text in small letters, by the rules of its own language: Turkish has two letters i, and
 * the plain toLowerCase() turns "IŞIK" into "işik".
 */
export const lower = (text) => String(text).toLocaleLowerCase(MORE_LANGUAGES.includes(teachingLanguage()) ? teachingLanguage() : 'en');

/**
 * Marks a text inside a table of data (the steps of a round, the names of tabs). It stays English
 * there, because the language is not known when the table is made, and goes through tx() where it
 * is shown. scripts/label-keys.mjs collects what is marked, so it cannot ship untranslated.
 */
export const T = (text) => text;

/**
 * A text with a count. English has a form for one and a form for many; every translation gives
 * both a wording that suits any number: txn(n, '{0} day left', '{0} days left').
 */
export const txn = (n, one, many, ...more) => tx(n === 1 ? one : many, n, ...more);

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
