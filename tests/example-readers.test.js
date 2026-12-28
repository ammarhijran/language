// What the readers of the example sentences found on 27 December 2026, one case of each kind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse, loadLanguage } from '../js/languages/index.js';

const READERS = ['tr', 'uk', 'ja', 'ar'];
const plain = (text) => text.replace(/[\u064B-\u0652]/g, '');

test('a course sentence shows the word it stands under', async () => {
  const ja = await loadLanguage('ja');
  // The example of "Sure; OK." turned an offer down, the opposite of its meaning (five helpers named it).
  const sure = ja.words.find((w) => w.tr === 'いいよ。');
  assert.equal(sure.ex[0], '「これ、借りてもいい？」「いいよ。」');
  assert.equal(sure.ex[1], '“Can I borrow this?” “Sure.”');
  // The noun 歯磨き stood over a sentence that had only the verb phrase 歯を磨く.
  assert.ok(ja.words.find((w) => w.tr === '歯磨き').ex[0].includes('歯磨き'));
});

test('no course sentence takes for granted that the learner speaks English', async () => {
  const tr = await loadLanguage('tr');
  const ask = tr.words.find((w) => w.tr === 'Bu Türkçede nasıl denir?');
  assert.ok(ask.ex[0].includes('Bu Türkçede nasıl denir?'));
  assert.doesNotMatch(ask.ex.join(' '), /umbrella/i);
});

test('the first Arabic sentences carry their last vowel like the rest of the course', async () => {
  const ar = await loadLanguage('ar');
  const example = (word) => ar.words.find((w) => w.tr === word).ex[0];
  assert.equal(example('اِسْمِي'), 'اِسْمِي سَارَةُ.');
  assert.equal(example('عَائِلَة'), 'عَائِلَتِي كَبِيرَةٌ.');
  assert.equal(example('طَالِب'), 'أَنَا طَالِبٌ.');
  assert.equal(example('الْحِسَاب'), 'الْحِسَابُ، مِنْ فَضْلِكَ.');
});

test('an Arabic question that offers a choice does not pair هل with أم', async () => {
  for (const course of ['tr', 'uk', 'ja', 'en']) {
    for (const w of (await loadCourse(course, 'ar')).words) {
      for (const text of [w.en, w.pair?.en, w.example?.en]) {
        if (text) assert.doesNotMatch(plain(text), /هل [^؟]* أم /, `${course}: ${w.tr}`);
      }
    }
  }
});

test('a Ukrainian reader of the English course sees both forms of "I did"', async () => {
  for (const w of (await loadCourse('en', 'uk')).words) {
    const text = w.example?.en;
    if (text && /(^|\s)я [а-яіїєґ’]+(в|вся)(?=[\s,.!?])/iu.test(text)) assert.match(text, / \/ /, `${w.tr}: ${text}`);
  }
});

test('a meaning covers the word its example uses, and its form of address', async () => {
  const shown = async (reader, course, word) => {
    const pack = await loadCourse(course, reader);
    return (pack.words.find((w) => w.tr === word) || pack.words.map((w) => w.pair).find((p) => p?.tr === word)).en;
  };
  assert.equal(await shown('tr', 'uk', 'Як минув день?'), 'Günün nasıl geçti?');
  assert.equal(await shown('tr', 'uk', 'національність'), 'milliyet');
  assert.equal(await shown('uk', 'tr', 'Kahvaltı saat kaçtan kaça kadar?'), 'З котрої до котрої години сніданок?');
  assert.equal(await shown('uk', 'ja', '夜'), 'ніч, вечір');
  assert.equal(await shown('ja', 'tr', 'Nerelisin?'), '出身はどこ？');
  assert.equal(await shown('ar', 'ja', '思う'), 'يظنّ، يعتقد');
  // 休みの日 is a day off; "in your free time" is what the Ukrainian and the Arabic phrase say.
  assert.equal(await shown('tr', 'ja', '休みの日は何をしていますか。'), 'Tatil günlerinizde ne yaparsınız?');
  assert.equal(await shown('tr', 'uk', 'Що ви робите у вільний час?'), 'Boş zamanlarınızda ne yaparsınız?');
});

test('an Arabic reader sees both forms of an adjective about the speaker or the listener', async () => {
  const about = (gloss) => /(^|[^a-z])(i|you|sorry)([^a-z]|$)/i.test(gloss || ''); // not a dictionary adjective
  for (const course of ['tr', 'ja']) {
    for (const w of (await loadCourse(course, 'ar')).words) {
      for (const [text, gloss] of [[w.en, w.gloss], [w.pair?.en, w.pair?.gloss || w.gloss]]) {
        if (text && about(gloss)) assert.doesNotMatch(plain(text), /(^|[ (])(آسف|واثق|قادم|متفرغ|فخور|نباتي)(?! \/)(?=[ .،!؟)]|$)/, `${course}: ${w.tr}: ${text}`);
      }
    }
  }
});

test('every reader has the changed sentences in their language', async () => {
  for (const reader of READERS) {
    if (reader !== 'ja') {
      const sure = (await loadCourse('ja', reader)).words.find((w) => w.tr === 'いいよ。');
      assert.equal(sure.example.meaningLang, reader);
      assert.doesNotMatch(sure.example.en, /borrow/);
    }
  }
});
