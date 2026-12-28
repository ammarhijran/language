// A meaning is looked up by the English sense of a course word, and one sense is shared by every
// course word glossed with it. Where that cannot be right (a noun in one course and a cry in another,
// a sentence polite here and casual there), a meaning is set for the one course word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse, loadLanguage, senseKey } from '../js/languages/index.js';

const word = (pack, text) => pack.words.find((w) => w.tr === text) || pack.words.find((w) => w.pair?.tr === text);

test('one English sense can mean different things for different course words', async () => {
  const turkish = await loadCourse('tr', 'uk');
  assert.equal(word(turkish, 'uyku').en, 'сон', 'the Turkish noun');
  assert.equal(word(turkish, 'yardım').en, 'допомога', 'the noun keeps the shared meaning');
  assert.equal(word(turkish, 'Yardım edin!').en, 'Допоможіть!', 'the cry for help');
  const english = await loadCourse('en', 'uk');
  assert.equal(word(english, 'sleep').en, 'спати', 'the English verb');
  const arabic = await loadCourse('ar', 'tr');
  assert.equal(word(arabic, 'مَفْتُوح').en, 'açık', 'the adjective, not "to open"');
  assert.equal(word(await loadCourse('en', 'tr'), 'open').en, 'açmak');
});

test('a polite sentence and a casual one keep their form of address', async () => {
  // Both courses gloss their sentence "I'm worried about you": Turkish says it politely, Arabic to one man.
  const turkish = await loadCourse('tr', 'uk');
  const arabic = await loadCourse('ar', 'uk');
  assert.equal(word(turkish, 'Sizin için endişeleniyorum.').en, 'Я хвилююся за вас.');
  assert.equal(word(arabic, 'أَنَا قَلِقٌ عَلَيْكَ.').en, 'Я хвилююся за тебе.');
});

test('every meaning set for one word belongs to a word of that course', async () => {
  for (const from of ['tr', 'uk', 'ja', 'ar']) {
    const { meanings, forWord } = await import(`../js/languages/meanings/${from}.js`);
    assert.ok(Object.keys(forWord).length, `${from} has meanings for single words`);
    for (const [course, words] of Object.entries(forWord)) {
      assert.notEqual(course, from, 'nobody learns their own language');
      const pack = await loadLanguage(course);
      for (const [text, meaning] of Object.entries(words)) {
        const entry = word(pack, text);
        assert.ok(entry, `${from}: ${course} has no entry "${text}"`);
        assert.ok(meaning.trim(), `${from}: ${course} ${text}`);
        // The sense it replaces exists, so the word had a meaning before and still has one without this table.
        const gloss = entry.tr === text ? entry.en : entry.pair.en;
        assert.ok(Object.hasOwn(meanings, senseKey(course === 'en' ? text : gloss)), `${from}: ${course} ${text} (${gloss})`);
      }
    }
  }
});
