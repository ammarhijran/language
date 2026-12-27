// The README and the store description quote numbers from the course data. They went wrong
// unnoticed when topics were added, so each one is compared with the data here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { languages } from './all-languages.js';
import { tripKit } from '../js/kit.js';
import { loadTexts } from '../js/reader.js';
import { ACHIEVEMENTS } from '../js/game.js';
import { ACCENTS, BACKGROUNDS, PRESETS } from '../js/themes.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const packs = Object.values(languages);
const count = (pack) => {
  const topics = (test) => pack.categories.filter((c) => test(c.group));
  const entries = (list) => pack.vocab.filter((w) => list.some((c) => c.id === w.cat)).length;
  const phrases = topics((g) => g === 'phrases');
  const talk = topics((g) => g === 'talk');
  const words = topics((g) => g !== 'phrases' && g !== 'talk');
  return {
    all: pack.vocab.length, topics: pack.categories.length, grammar: pack.grammar.length, kit: tripKit(pack).length,
    wordTopics: words.length, words: entries(words), situations: phrases.length, phrases: entries(phrases), talk: entries(talk),
  };
};
const counts = Object.fromEntries(packs.map((p) => [p.code, count(p)]));
const range = (key) => { const all = Object.values(counts).map((c) => c[key]); return [Math.min(...all), Math.max(...all)]; };
const numbers = (text, pattern) => {
  const m = text.match(pattern);
  assert.ok(m, `not found: ${pattern}. If the sentence changed, change this test with it.`);
  return m.slice(1).map((n) => +n.replace(/,/g, ''));
};
/** "about 355" may be up to five off. */
const near = (said, real, what) => assert.ok(Math.abs(said - real) <= 5, `${what}: the text says ${said}, the course has ${real}`);

test('README: topics, words, phrases, texts, badges and themes match the data', async () => {
  const readme = read('README.md');
  for (const p of packs) {
    assert.deepEqual(numbers(readme, new RegExp(`\\| ${p.flag} ${p.name}[^|]*\\| (\\d+) \\|`)), [counts[p.code].all], p.name);
  }
  assert.deepEqual(numbers(readme, /\*\*(\d+) topics per language \((\d+) in Turkish\)/), range('topics'));
  assert.equal(counts.tr.topics, range('topics')[1]);
  assert.deepEqual(numbers(readme, /\*\*Words\*\* \((\d+) topics, (\d+) in Turkish/), range('wordTopics'));
  const [low, high, turkish] = numbers(readme, /; (\d+)-(\d+) words, ([\d,]+) in Turkish\)/);
  const others = ['uk', 'ja', 'ar'].map((c) => counts[c].words);
  assert.deepEqual([low, high, turkish], [Math.min(...others), Math.max(...others), counts.tr.words]);
  const [situations, more, sentences, turkishSentences] = numbers(readme, /\*\*Phrases\*\* \((\d+) situations, (\d+) in Turkish; about (\d+) ready-to-use sentences, (\d+) in Turkish\)/);
  assert.deepEqual([situations, more], range('situations'));
  ['uk', 'ja', 'ar'].forEach((c) => near(sentences, counts[c].phrases, c));
  near(turkishSentences, counts.tr.phrases, 'tr');
  assert.deepEqual(numbers(readme, /\*\*Talk like a local\*\* \(2 topics, (\d+) entries\)/), [range('talk')[0]]);
  const [book, bookTopics, turkishBook, turkishTopics] = numbers(readme, /about (\d+) ready-to-use phrases and everyday expressions in (\d+) topics \((\d+) in (\d+) in Turkish\)/);
  assert.deepEqual([bookTopics, turkishTopics], range('situations').map((n) => n + 2), 'the situations and the two "Talk like a local" topics');
  ['uk', 'ja', 'ar'].forEach((c) => near(book, counts[c].phrases + counts[c].talk, `phrasebook ${c}`));
  near(turkishBook, counts.tr.phrases + counts.tr.talk, 'phrasebook tr');
  const [lessons] = numbers(readme, /\*\*Grammar:\*\* (\d+) short lessons per language/);
  assert.deepEqual([lessons, lessons], range('grammar'));
  const [graded] = numbers(readme, /\*\*(\d+) graded texts per language\*\*/);
  for (const p of packs) assert.equal((await loadTexts(p.code)).length, graded, `texts ${p.code}`);
  assert.deepEqual(numbers(readme, /the (\d+)-(\d+) things to be able to say first/), range('kit'));
  assert.deepEqual(numbers(readme, /\*\*(\d+) badges\*\*/), [ACHIEVEMENTS.length]);
  assert.equal(Object.keys(ACCENTS).length, 9, 'README: "nine preset colours"');
  assert.equal(Object.keys(BACKGROUNDS).length, 5, 'README: "five page backgrounds"');
  assert.equal(PRESETS.length, 8, 'README: "eight ready-made themes"');
});

test('store description: every number is true for every course', async () => {
  const listing = read('store/listing.md');
  const [fewest, most, topicsFrom, topicsTo] = numbers(listing, /• ([\d,]+) to ([\d,]+) everyday words and phrases per language in (\d+) to (\d+) topics/);
  assert.deepEqual([topicsFrom, topicsTo], range('topics'));
  // Rounded down to tens, so the store never promises more than there is.
  assert.deepEqual([fewest, most], range('all').map((n) => Math.floor(n / 10) * 10));
  assert.deepEqual(numbers(listing, /A phrasebook for (\d+) to (\d+) situations/), range('situations'));
  range('kit').forEach((n) => near(numbers(listing, /Trip essentials: about (\d+) phrases/)[0], n, 'trip essentials'));
  const [graded] = numbers(listing, /• (\d+) graded dialogues, stories and speeches per language/);
  for (const p of packs) assert.equal((await loadTexts(p.code)).length, graded, `texts ${p.code}`);
  const [lessons] = numbers(listing, /• (\d+) grammar lessons per language/);
  assert.deepEqual([lessons, lessons], range('grammar'));
});
