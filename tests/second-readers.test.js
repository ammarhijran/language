// What the second cold readers found in the new interface texts, where the fault was in the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useLabels } from '../js/labels.js';
import { tx, translationOf, loadMoreLabels } from '../js/moreLabels.js';
import { loadLanguage } from '../js/languages/index.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const READERS = ['tr', 'uk', 'ja', 'ar'];

test('a one-word text on a new screen no longer takes an older table’s word for something else', async () => {
  // "Saved" the message after saving showed the name of the list of saved entries; "Reading" the column of
  // the exported word list showed the practice mode; "Mine" and "Show" likewise.
  const own = ['Saved ## a short message after saving', 'Reading ## how a word is read, a column of the word list',
    'Mine ## my own recording, beside the voice’s', 'Show ## show the passphrase'];
  assert.ok(read('js/views/known.js').includes(`tx('${own[0]}')`));
  assert.ok(read('js/wordlist.js').includes(`tx('${own[1]}')`));
  assert.ok(read('js/components.js').includes(`tx('${own[2]}')`));
  assert.equal(read('js/views/sync.js').split(`tx('${own[3]}')`).length - 1, 2);
  try {
    for (const from of READERS) {
      useLabels(from);
      await loadMoreLabels(from);
      for (const key of own) assert.notEqual(tx(key), key.split(' ## ')[0], `${from}: ${key}`);
    }
    useLabels('tr');
    await loadMoreLabels('tr');
    assert.notEqual(tx(own[0]), translationOf('Saved', 'tr', {}), 'Turkish: saved just now is not the list of saved entries');
    assert.notEqual(tx(own[1]), translationOf('Reading', 'tr', {}), 'Turkish: how a word is read is not the reading skill');
  } finally { useLabels('en'); await loadMoreLabels('en'); }
});

test('the English word "not" is not left inside a hint in another language', async () => {
  // Three readers named it: the two hints about a negative answer quoted the English "not".
  for (const from of READERS) {
    const table = (await import(`../js/labels/${from}.js`)).default;
    for (const key of ['Listen for the negative: this one says “not”.', 'That was the negative - this one says it without “not”.']) {
      assert.ok(table[key], `${from}: ${key}`);
      assert.doesNotMatch(table[key], /not/i, `${from}: ${table[key]}`);
    }
  }
});

test('digits and typed numbers run left to right, and counts use the digits 0 to 9', () => {
  const numbers = read('js/views/numbers.js');
  assert.ok(numbers.includes("h('p', { class: 'numbers-answer', dir: 'ltr' }, shown)"));
  assert.ok(numbers.includes("fill(tx('You typed {0}.'), h('bdi', { dir: 'ltr' }, groupDigits(typed)))"), 'an Arabic line drew the groups of a phone number in reverse');
  const journey = read('js/views/journey.js');
  assert.ok(!journey.includes('toLocaleString()'), 'a number formatted for the device, not for the reader');
  assert.equal(journey.split('toLocaleString(dateLocale())').length - 1, 2);
});

test('the examples in the hints of My words are in the reader’s language', () => {
  const src = read('js/views/mywords.js');
  for (const word of ['butterfly', 'book', 'milk']) {
    assert.ok(src.includes(`= \${tx('${word}')}`), word);
    assert.ok(!src.includes(`= ${word}')`), `a fixed English "${word}"`);
  }
});

test('a Ukrainian word in ear training has the meaning it has', async () => {
  // шар is a layer. A ball is куля: "ball" was shown to every reader of the Ukrainian course.
  const uk = await loadLanguage('uk');
  const pair = uk.minimalPairs.flatMap((g) => g.pairs).find((p) => p.includes('шар'));
  assert.equal(pair[pair.indexOf('шар') + 1], 'layer');
});
