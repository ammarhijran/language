// The last reading of 27 December 2026: one case of each kind of finding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCourse } from '../js/languages/index.js';
import { useLabels } from '../js/labels.js';
import { tx, loadMoreLabels } from '../js/moreLabels.js';

const shown = async (reader, course, word) => {
  const pack = await loadCourse(course, reader);
  return (pack.words.find((w) => w.tr === word) || pack.words.map((w) => w.pair).find((p) => p?.tr === word)).en;
};
const topic = async (reader, course, id) => (await loadCourse(course, reader)).categories.find((c) => c.id === id).name;

test('one English button, three uses: after an answer, after a pause, on with a topic', async () => {
  await loadMoreLabels('ja');
  useLabels('ja');
  assert.equal(tx('Continue'), '次へ', 'the button after every answer said "resume"');
  assert.equal(tx('Continue ## after a pause'), '再開');
  assert.equal(tx('Continue ## go on with this topic'), '続ける');
  useLabels('en');
  assert.equal(tx('Continue ## after a pause'), 'Continue');
});

test('no two topics share a name, and a topic is named for what it holds', async () => {
  for (const reader of ['tr', 'uk', 'ja', 'ar']) {
    const names = new Map();
    for (const course of ['tr', 'uk', 'ja', 'ar', 'en']) {
      if (course === reader) continue;
      for (const c of (await loadCourse(course, reader)).categories) {
        assert.ok(!names.has(c.name) || names.get(c.name) === c.id, `${reader}: "${c.name}" is ${names.get(c.name)} and ${c.id}`);
        names.set(c.name, c.id);
      }
    }
  }
  assert.equal(await topic('tr', 'uk', 'p-friends'), 'İnsanlarla Tanışma');
  assert.equal(await topic('ar', 'tr', 'slang'), 'العامّيّة والتّعابير'); // was "folk expressions"
});

test('a word said to one friend is not translated as if said to many, nor a polite one to a friend', async () => {
  assert.match(await shown('uk', 'ar', 'سَلَامْتَك!'), /^Одужуй!/);
  assert.equal(await shown('ar', 'tr', 'Başaracağınıza eminim.'), 'أنا واثق / واثقة من أنّكم ستنجحون. (صيغة الاحترام)');
  assert.equal(await shown('ja', 'uk', 'Можна рахунок?'), 'お会計いいですか？');
  // One note for the polite form in Arabic, not two.
  assert.doesNotMatch(readFileSync(new URL('../js/languages/meanings/ar.js', import.meta.url), 'utf8'), /\(بأدب\)/);
});

test('the app shows the form a woman says under the same meaning, so the meaning has both', async () => {
  assert.equal(await shown('uk', 'ar', 'أَنَا جَارُكُمُ الْجَدِيدُ.'), 'Я ваш новий сусід / ваша нова сусідка.');
  assert.equal(await shown('ar', 'uk', 'Я працюю вчителем.'), 'أعمل معلّمًا / معلّمة.');
});
