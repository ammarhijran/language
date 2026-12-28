import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse, loadLanguage, meta, senseKey } from '../js/languages/index.js';
import { rankEntries } from '../js/views/search.js';
import { createHandsFree } from '../js/handsfree.js';
import { label } from '../js/labels.js';

const codes = ['en', 'tr', 'uk', 'ja', 'ar'];
const water = { en: 'water', tr: 'su', uk: 'вода', ja: '水', ar: 'ماء' };
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

test('every direction has the full target deck, localized topics and offline meanings', async () => {
  assert.deepEqual(Object.keys(meta).sort(), [...codes].sort());
  let pairs = 0;
  for (const code of codes) {
    const base = await loadLanguage(code);
    const before = base.words.map(w => [w.id, w.tr, w.en]);
    for (const from of codes) {
      if (from === code) continue;
      const pack = await loadCourse(code, from);
      assert.equal(pack.from, from);
      assert.equal(pack.code, code);
      assert.equal(pack.words.length, meta[code].words);
      assert.deepEqual(pack.words.map(w => [w.id, w.tr, w.gloss ?? w.en]), before);
      const word = pack.words.find(w => plain(w.tr) === water[code]);
      assert.equal(plain(word.en), water[from]);
      if (from === 'en') continue;
      pairs++;
      assert.notEqual(label('Learn', from), 'Learn');
      const { meanings, topicNames, forWord } = await import('../js/languages/meanings/' + from + '.js');
      for (const category of pack.categories) {
        assert.ok(topicNames[category.id]?.trim());
        assert.equal(category.name, topicNames[category.id]);
      }
      for (const word of pack.words) {
        for (const entry of [word, word.pair]) {
          if (!entry?.en) continue;
          const sense = senseKey(code === 'en' ? entry.tr : entry.gloss);
          assert.ok(Object.hasOwn(meanings, sense), from + ' missing ' + sense);
          assert.ok(meanings[sense].trim());
          // A meaning set for this one course word comes before the shared row of its English sense.
          assert.equal(entry.en, forWord[code]?.[entry.tr] ?? meanings[sense]);
        }
        assert.equal(pack.byId(word.id), word);
      }
    }
    assert.deepEqual(base.words.map(w => [w.id, w.tr, w.en]), before);
  }
  assert.equal(pairs, 16); // Four more teach from English using the original decks.
});

test('English phrases retain their full meaning even when they include a comma', async () => {
  const two = { tr: /iki kisilik/iu, uk: /двох/u, ja: /二人/u, ar: /لشخصين/u };
  for (const [from, match] of Object.entries(two)) {
    const course = await loadCourse('en', from);
    const table = course.words.find(w => w.tr === 'A table for two, please.');
    assert.match(plain(table.en), match);
    assert.notEqual(table.en, course.words.find(w => w.tr === 'please').en);
  }
});

test('course codes must be distinct registry entries before any dynamic import', async () => {
  for (const bad of ['constructor', '__proto__', '../en', '', null, 'ja']) {
    await assert.rejects(loadCourse('ja', bad), /different languages/);
    await assert.rejects(loadCourse(bad, 'ja'), /different languages/);
  }
});

test('hands-free reads the meaning and any English-only example in their own voices', async () => {
  const heard = [];
  const done = Promise.withResolvers();
  const { player } = createHandsFree({
    from: 'tr', items: [{ tr: 'hello', en: 'merhaba / selam', example: { tr: 'Hello!', en: 'A greeting.', meaningLang: 'en' } }],
    opts: { sentence: true }, say: async () => true, wait: async () => {},
    sayEnglish: async (text, language) => { heard.push([text, language]); return true; },
    onEnd: done.resolve, onFail: done.reject,
  });
  player.play();
  await done.promise;
  assert.deepEqual(heard, [['merhaba veya selam', 'tr'], ['A greeting.', 'en']]);
});

test('search works in the teaching language without a specialist keyboard', async () => {
  const arabic = await loadCourse('en', 'ar');
  assert.equal(rankEntries(arabic, 'ماء')[0].word.tr, 'water');
  const turkish = await loadCourse('en', 'tr');
  assert.equal(rankEntries(turkish, 'tesekkurler')[0].word.tr, 'thanks');
  const japanese = await loadCourse('uk', 'ja');
  for (const query of ['вода', '水', 'water']) {
    assert.equal(plain(rankEntries(japanese, query)[0].word.tr), 'вода');
  }
});

test('the English deck translates every example on screen, in speech and in exports', async () => {
  for (const from of codes.filter(code => code !== 'en')) {
    const course = await loadCourse('en', from);
    const examples = course.words.filter(w => w.example);
    assert.equal(examples.length, 266);
    for (const w of examples) {
      assert.equal(w.example.meaningLang, from);
      assert.equal(w.example.en, w.ex[1]);
      assert.notEqual(w.example.en, w.example.tr);
    }
  }
});

test('changing the Arabic speaker keeps the localized meaning and the progress ID', async () => {
  for (const from of ['uk', 'tr', 'ja']) {
    const pack = await loadCourse('ar', from);
    const forms = Object.entries(pack.feminine).filter(([, f]) => f.en);
    assert.equal(forms.length, 2);
    pack.speakAs('f');
    for (const [id, f] of forms) {
      const w = pack.byId(id);
      assert.equal(w.tr, f.tr);
      assert.equal(w.gloss, f.en);
      assert.notEqual(w.en, f.en);
      assert.ok(w.en.trim());
    }
  }
});

test('identical prompts never demand a particular spelling or offer two valid options', async () => {
  const { ambiguousPrompt, pickOptions } = await import('../js/exercises.js');
  for (const from of codes.filter(code => code !== 'en')) {
    const pack = await loadCourse('en', from);
    const prompts = pack.words.map(w => w.en);
    assert.equal(new Set(prompts).size, prompts.length, from);
  }
  const a = { id: '1', tr: 'how many', en: 'كَمْ', gloss: 'number' };
  const b = { id: '2', tr: 'how much', en: 'كم؟', gloss: 'amount' };
  const lang = { words: [a, b], wordsIn: () => [a, b] };
  assert.ok(ambiguousPrompt(lang, a));
  assert.deepEqual(pickOptions(lang, a, w => w.tr), [a]);
});

test('switching to an unavailable pair does not change stored preferences', async () => {
  const { switchPair } = await import('../js/views/language.js');
  const writes = [], notices = [];
  const ctx = { store: { setLanguageChoice: (...args) => writes.push(args) }, toast: message => notices.push(message) };
  assert.equal(await switchPair(ctx, { lang: 'en', from: 'unavailable' }), false);
  assert.deepEqual(writes, []);
  assert.equal(notices.length, 1);
});

test('a listening prompt never offers an English homophone as the wrong answer', async () => {
  const { pickOptions } = await import('../js/exercises.js');
  const lang = await loadCourse('en', 'ja');
  const son = lang.words.find(w => w.tr === 'son');
  const sun = lang.words.find(w => w.tr === 'sun');
  assert.ok(lang.sameSound(son, sun));
  const options = pickOptions(lang, son, w => w.en, lang.words.length);
  assert.ok(options.includes(son));
  assert.ok(!options.includes(sun));
});
