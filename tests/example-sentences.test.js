// Example sentences in the learner's language. They are stored for each pair of languages and
// looked up by the course's own sentence, so a polite Turkish sentence and a casual Arabic one
// with the same English translation each get their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { meaningIn, loadCourse, loadLanguage } from '../js/languages/index.js';

const READERS = ['tr', 'uk', 'ja', 'ar'];
const pairs = READERS.flatMap((from) => READERS.filter((course) => course !== from).map((course) => [from, course]));

test('an example is translated from the course sentence, not from its English', () => {
  const tables = {
    meanings: { "i'm worried about you": 'shared', hello: 'добрий день' },
    forWord: { tr: { 'Yardım edin!': 'Допоможіть!' } },
    examples: { 'Sizin için endişeleniyorum.': 'Я хвилююся за вас.' },
    englishExamples: { 'Hello, how are you?': 'Привіт, як справи?' },
  };
  const turkish = meaningIn(tables, 'tr');
  assert.equal(turkish("I'm worried about you.", true, 'Sizin için endişeleniyorum.'), 'Я хвилююся за вас.');
  // A sentence without a translation of its own falls back to a meaning with the same English, as before.
  assert.equal(turkish("I'm worried about you.", true, 'Senin için endişeleniyorum.'), 'shared');
  assert.equal(turkish('No such sentence.', true, 'Böyle bir cümle yok.'), null);
  // The meaning of an entry is not taken from the examples, and an entry's own meaning still comes first.
  assert.equal(turkish("I'm worried about you.", false, 'Sizin için endişeleniyorum.'), 'shared');
  assert.equal(turkish('Help!', false, 'Yardım edin!'), 'Допоможіть!');
  // The English course keeps its examples where the first draft put them.
  assert.equal(meaningIn(tables, 'en')('Hello, how are you?', true, 'Hello, how are you?'), 'Привіт, як справи?');
});

test('every pair of the four older courses has its file of examples, kept for offline use', async () => {
  const offline = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(pairs.length, 12);
  for (const [from, course] of pairs) {
    const table = (await import(`../js/languages/examples/${from}-${course}.js`)).examples;
    assert.equal(typeof table, 'object');
    assert.ok(offline.includes(`'js/languages/examples/${from}-${course}.js'`), `sw.js lists ${from}-${course}`);
    // Nothing in a file that is not an example sentence of that course, and nothing empty.
    const sentences = new Set((await loadLanguage(course)).words.map((w) => w.ex?.[0]).filter(Boolean));
    for (const [sentence, translation] of Object.entries(table)) {
      assert.ok(sentences.has(sentence), `${from}-${course}: "${sentence}" is not an example of the course`);
      assert.ok(translation.trim() && !/[\u2013\u2014]/.test(translation), `${from}-${course}: ${sentence}`);
    }
    // A pair that has its translations has all of them: no example of the course is left in English.
    if (Object.keys(table).length) {
      for (const sentence of sentences) assert.ok(Object.hasOwn(table, sentence), `${from}-${course}: no translation of "${sentence}"`);
    }
  }
});

test('a translated example is marked as the learner’s language, an untranslated one as English', async () => {
  for (const [from, course] of pairs) {
    const table = (await import(`../js/languages/examples/${from}-${course}.js`)).examples;
    const pack = await loadCourse(course, from);
    for (const word of pack.words) {
      if (!word.example) continue;
      if (Object.hasOwn(table, word.example.tr)) {
        assert.equal(word.example.en, table[word.example.tr]);
        assert.equal(word.example.meaningLang, from);
      } else if (word.example.meaningLang === 'en') {
        assert.equal(word.example.en, word.ex[1], 'the English translation stands in');
      }
    }
  }
});
