// The whole interface asks for its texts: nothing is left in English because it sat in a table of
// data, was glued together from pieces, or was one English word with two meanings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { txn, tx, T, plain } from '../js/moreLabels.js';
import { keysInCode, keysInData } from '../scripts/label-keys.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a count has a text for one and a text for many', () => {
  assert.equal(txn(1, '{0} word due', '{0} words due'), '1 word due');
  assert.equal(txn(4, '{0} word due', '{0} words due'), '4 words due');
  assert.equal(txn(2, 'Today: {0} exercise · best day: {1}.', 'Today: {0} exercises · best day: {1}.', 9), 'Today: 2 exercises · best day: 9.');
  const code = keysInCode();
  assert.ok(code.has('{0} word due') && code.has('{0} words due'), 'both are texts to translate');
});

test('a text kept in a table of data is asked for where it is shown', async () => {
  assert.equal(T('Listen…'), 'Listen…', 'marking a text does not change it');
  const code = keysInCode();
  for (const text of ['Listen…', 'Short', 'Kana usually works: きょう for 今日.', 'the topic particle', 'back, rounded', 'Voice spellings']) assert.ok(code.has(text), text);
  const data = await keysInData();
  for (const text of ['My words', 'New', 'Already learned', 'Listening only', 'aunt', 'grandmother', 'short / long vowel', 'Katakana', 'hello',
    'Read words from their kana (try it)', 'Mark the stress for the voice (try it)', 'Daily quests and a reward chest', 'Me → Progress', 'Recall', 'find the word for a meaning', 'Phone numbers']) {
    assert.ok(data.has(text), text);
  }
  // What a group of pairs differs in is a text only when it is written in words.
  assert.ok(!data.has('ɪ / i') && !data.has('つ / す'));
});

test('one English word with two meanings can have two translations', () => {
  assert.equal(plain('moon ## the kind of Arabic letter, after its name'), 'moon');
  assert.equal(tx('sun ## the kind of Arabic letter, after its name'), 'sun', 'English shows the word alone');
  const code = keysInCode();
  assert.ok(code.has('moon ## the kind of Arabic letter, after its name'));
  assert.ok(!code.has('moon'), 'the meaning of a course word is not the label of a letter');
});

test('a sentence is not glued together from English pieces', () => {
  // Each of these was English for every reader: a word pushed into a translated sentence, or a line built with "of" and "s".
  assert.ok(!read('js/store.js').includes("'Could not save the {0}."), 'what could not be saved is part of its sentence');
  assert.ok(read('js/views/numbers.js').includes("'Number {0} of {1}'"));
  assert.ok(!read('js/views/handsfree.js').includes("? 'word' : 'words'"));
  assert.ok(!read('js/components.js').includes("', continue here'"));
  assert.ok(read('js/views/harmony.js').includes("tx('The last vowel of {0} is {1} ({2}), so the ending has {3}: {4}.'"));
  assert.ok(!read('js/views/review.js').includes('upcoming.text)} '), 'the next review day is worded for the reader');
});

test('texts written for English speakers have a wording for everyone else', () => {
  // "Sounds English speakers find new" is not true for a reader of Arabic or Ukrainian.
  assert.ok(read('js/views/pronounce.js').includes("lang.from && lang.from !== 'en' ? 'Tinted: sounds worth a closer look.'"));
  assert.ok(read('js/views/help.js').includes("lang.from && lang.from !== 'en' ? 'The sounds worth a closer look, each with words to practise.'"));
});
