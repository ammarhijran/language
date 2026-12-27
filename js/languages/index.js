// Language registry. Each language is a pack built with makePack() (see
// ./common.js) in js/languages/<code>/. Packs are big, so the app loads only
// the one being learned; what it needs to know about the others (name, flag,
// counts) is in ./meta.js. To add a language: create its folder, add it to
// tests/all-languages.js, and run `node scripts/lang-meta.mjs`.
import { meta } from './meta.js';

export { meta };
export const defaultLanguage = 'tr';

const packs = new Map();

/** Make a loaded pack available to loaded() (used by loadLanguage and all.js). */
export function register(pack) {
  packs.set(pack.code, pack);
  return pack;
}

/** The pack if it has been loaded, else undefined. */
export const loaded = (code) => packs.get(code);

/** Load a language pack (once). Unknown codes give the default language. */
export function loadLanguage(code) {
  const c = Object.hasOwn(meta, code) ? code : defaultLanguage;
  if (packs.has(c)) return Promise.resolve(packs.get(c));
  return import(`./${c}/index.js`).then((m) => register(m.default));
}

export const sourceVoices = {
  en: ['en-US', 'en-GB'], tr: ['tr-TR'], uk: ['uk-UA'], ja: ['ja-JP'], ar: ['ar-SA', 'ar-EG'],
};

// Meanings belong to the teaching language. Keep the target IDs and canonical
// English glosses intact for scheduling, grading and cross-device transfers.
export function senseKey(text) {
  return text.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').replace(/[.?!…]+$/u, '');
}

export async function loadCourse(code, from = code === 'en' ? 'tr' : 'en') {
  if (!Object.hasOwn(meta, code) || !Object.hasOwn(meta, from) || from === code) {
    throw new Error('Choose two different languages.');
  }
  if (from === 'en') return loadLanguage(code);
  // The example sentences of the four older courses have a file for each pair of languages. The
  // English course keeps its examples in the meanings file, where the first draft put them.
  const [base, tables, examples] = await Promise.all([
    loadLanguage(code),
    import(`./meanings/${from}.js`),
    code === 'en' ? { examples: {} } : import(`./examples/${from}-${code}.js`),
  ]);
  return base.withMeanings(from, meta[from].nativeName, meaningIn({ ...tables, examples: examples.examples }, code), tables.topicNames);
}

/**
 * How a course gets its meanings in the learner's language: (text, example, word) => meaning or null.
 * `text` is the English sense of a course word, or the English translation of an example sentence;
 * `word` is the course's own word or sentence, when the meaning is for one entry.
 */
export function meaningIn({ meanings, englishExamples = {}, forWord = {}, examples = {} }, code) {
  const own = forWord[code] || {};
  return (text, example = false, word = null) => {
    if (!text) return null;
    if (example && code === 'en' && Object.hasOwn(englishExamples, text)) return englishExamples[text];
    // An example is translated from the course's own sentence, never from its English translation:
    // the English does not say whether "you" is polite, or who is speaking.
    if (example && word && Object.hasOwn(examples, word)) return examples[word];
    // One English sense is shared by every course word glossed with it: "help" is a noun in one
    // course and a cry in another, a sentence polite here and casual there. A meaning set for
    // this course word alone comes first.
    if (word && Object.hasOwn(own, word)) return own[word];
    const key = senseKey(text);
    return Object.hasOwn(meanings, key) ? meanings[key] : null;
  };
}
