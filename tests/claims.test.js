// The README and the store description quote numbers from the course data. They went wrong
// unnoticed when topics were added, so each one is compared with the data here.
// English is a smaller course than the other four, so the README gives its numbers on their own,
// and the store description is checked for the courses its own first sentence names.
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
    wordTopics: words.length, words: entries(words), situations: phrases.length, phrases: entries(phrases),
    talkTopics: talk.length, talk: entries(talk),
  };
};
const counts = Object.fromEntries(packs.map((p) => [p.code, count(p)]));
const FULL = ['tr', 'uk', 'ja', 'ar']; // the four courses of the same size; English is counted apart
const THREE = ['uk', 'ja', 'ar'];
const span = (codes, key) => { const all = codes.map((c) => counts[c][key]); return [Math.min(...all), Math.max(...all)]; };
const same = (codes, key) => { const [low, high] = span(codes, key); assert.equal(low, high, `${key} differs between ${codes}`); return low; };
const SPELLED = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const numbers = (text, pattern) => {
  const m = text.match(pattern);
  assert.ok(m, `not found: ${pattern}. If the sentence changed, change this test with it.`);
  return m.slice(1).map((n) => SPELLED[n.toLowerCase()] ?? +n.replace(/,/g, ''));
};
/** "about 355" may be up to five off. */
const near = (said, real, what) => assert.ok(Math.abs(said - real) <= 5, `${what}: the text says ${said}, the course has ${real}`);
const textCounts = async () => Object.fromEntries(await Promise.all(packs.map(async (p) => [p.code, (await loadTexts(p.code)).length])));

test('README: topics, words, phrases, texts, badges and themes match the data', async () => {
  const readme = read('README.md');
  const texts = await textCounts();
  for (const p of packs) {
    assert.deepEqual(numbers(readme, new RegExp(`\\| ${p.flag} ${p.name}[^|]*\\| (\\d+) \\|`)), [counts[p.code].all], p.name);
  }
  const sum = (key) => packs.reduce((n, p) => n + counts[p.code][key], 0);
  assert.deepEqual(
    numbers(readme, /The five courses contain \*\*([\d,]+) words and phrases\*\*, \*\*(\d+) grammar lessons\*\* and \*\*(\d+) readings\*\*/),
    [sum('all'), sum('grammar'), Object.values(texts).reduce((a, b) => a + b, 0)]);

  // English, on its own.
  const en = counts.en;
  assert.deepEqual(numbers(readme, /\*\*English\*\* has (\d+) topics\. Its (\d+) word topics include (\d+) entries/), [en.topics, en.wordTopics, en.words]);
  assert.deepEqual(numbers(readme, /(\w+) situations give you (\d+) phrases/), [en.situations, en.phrases]);
  assert.equal(en.talkTopics, 1, 'README: "The everyday speech topic"');
  assert.deepEqual(numbers(readme, /The everyday speech topic adds (\d+) expressions/), [en.talk]);

  // The four courses of the same size.
  assert.deepEqual(numbers(readme, /\*\*Ukrainian, Japanese and Arabic\*\* have (\d+) topics each\. \*\*Turkish\*\* has (\d+)\./), [same(THREE, 'topics'), counts.tr.topics]);
  assert.deepEqual(
    numbers(readme, /\*\*Words\*\* \((\d+) topics with (\d+)-(\d+) entries, or (\d+) topics with ([\d,]+) entries in Turkish\)/),
    [same(THREE, 'wordTopics'), ...span(THREE, 'words'), counts.tr.wordTopics, counts.tr.words]);
  assert.deepEqual(
    numbers(readme, /\*\*Phrases\*\* \((\d+) situations with (\d+)-(\d+) entries, or (\d+) situations with (\d+) entries in Turkish\)/),
    [same(THREE, 'situations'), ...span(THREE, 'phrases'), counts.tr.situations, counts.tr.phrases]);
  assert.equal(same(FULL, 'talkTopics'), 2, 'README: "Talk like a local (2 topics"');
  assert.deepEqual(numbers(readme, /\*\*Talk like a local\*\* \(2 topics, (\d+) entries\)/), [same(FULL, 'talk')]);

  // The Phrasebook holds the situations and the "Talk like a local" topics.
  const [book, bookTopics, turkishBook, turkishTopics, englishBook, englishTopics] = numbers(readme,
    /groups about (\d+) entries into (\d+) situations in Ukrainian, Japanese and Arabic\. Turkish has (\d+) entries in (\d+) situations\. English has (\d+) entries in (\w+) situations/);
  THREE.forEach((c) => near(book, counts[c].phrases + counts[c].talk, `phrasebook ${c}`));
  assert.equal(bookTopics, same(THREE, 'situations') + 2);
  near(turkishBook, counts.tr.phrases + counts.tr.talk, 'phrasebook tr');
  assert.equal(turkishTopics, counts.tr.situations + counts.tr.talkTopics);
  assert.deepEqual([englishBook, englishTopics], [en.phrases + en.talk, en.situations + en.talkTopics]);

  assert.deepEqual(numbers(readme, /collect (\d+) useful entries in English and (\d+) to (\d+) in each of the other courses/), [en.kit, ...span(FULL, 'kit')]);
  assert.deepEqual(numbers(readme, /Each course has \*\*(\d+) grammar lessons\*\*/), [same([...FULL, 'en'], 'grammar')]);
  assert.deepEqual(numbers(readme, /\*\*English\*\* has (\w+) graded texts/), [texts.en]);
  const [graded] = numbers(readme, /\*\*Turkish, Ukrainian, Japanese and Arabic\*\* each have (\d+) graded texts/);
  for (const c of FULL) assert.equal(texts[c], graded, `texts ${c}`);
  assert.deepEqual(numbers(readme, /\*\*(\d+) badges\*\*/), [ACHIEVEMENTS.length]);
  assert.equal(Object.keys(ACCENTS).length, 9, 'README: "nine preset colours"');
  assert.equal(Object.keys(BACKGROUNDS).length, 5, 'README: "five page backgrounds"');
  assert.equal(PRESETS.length, 8, 'README: "eight ready-made themes"');
});

test('store description: every number is true for every course it names', async () => {
  const listing = read('store/listing.md');
  const texts = await textCounts();
  // The description opens by naming the languages; its "per language" numbers are promises about each of them.
  const opening = listing.match(/^Learn ([^:\n]+): the words people really use/m);
  assert.ok(opening, 'the description no longer opens with "Learn <languages>: the words people really use"');
  const named = packs.filter((p) => opening[1].includes(p.name)).map((p) => p.code);
  assert.deepEqual(named.toSorted(), [...FULL, 'en'].toSorted(), 'the description names all five');
  const [fewest, most, topicsFrom, topicsTo] = numbers(listing, /• Turkish, Ukrainian, Japanese and Arabic: ([\d,]+) to ([\d,]+) everyday words and phrases each in (\d+) to (\d+) topics/);
  assert.deepEqual([topicsFrom, topicsTo], span(FULL, 'topics'));
  // Rounded down to tens, so the store never promises more than there is.
  assert.deepEqual([fewest, most], span(FULL, 'all').map((n) => Math.floor(n / 10) * 10));
  assert.deepEqual(numbers(listing, /• English: a first, short course of (\d+) words and phrases in (\d+) topics/), [counts.en.all, counts.en.topics]);
  const book = (c) => counts[c].situations + counts[c].talkTopics; // as the Phrasebook itself counts them
  assert.deepEqual(numbers(listing, /A phrasebook for (\d+) to (\d+) situations \((\w+) in English\)/), [Math.min(...FULL.map(book)), Math.max(...FULL.map(book)), book('en')]);
  const [kit, englishKit] = numbers(listing, /Trip essentials: about (\d+) phrases \((\d+) in English\)/);
  span(FULL, 'kit').forEach((n) => near(kit, n, 'trip essentials'));
  assert.equal(englishKit, counts.en.kit);
  const [graded, englishGraded] = numbers(listing, /• (\d+) graded dialogues, stories and speeches per language \((\w+) in English\)/);
  for (const c of named) assert.equal(texts[c], c === 'en' ? englishGraded : graded, `texts ${c}`);
  const [lessons] = numbers(listing, /• (\d+) grammar lessons per language/);
  assert.equal(lessons, same(named, 'grammar'));
});
