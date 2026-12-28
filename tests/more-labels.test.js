// The interface in the learner's language beyond the first three tables (js/moreLabels.js and
// js/labels/<code>.js): how a text is looked up, and that the files hold what the app asks for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tx, fill, translationOf, loadMoreLabels, dateLocale, courseName, MORE_LANGUAGES } from '../js/moreLabels.js';
import { useLabels } from '../js/labels.js';
import { keysInCode, keysInData } from '../scripts/label-keys.mjs';

const tables = Object.fromEntries(await Promise.all(MORE_LANGUAGES.map(async (from) => [from, (await import(`../js/labels/${from}.js`)).default])));
const slots = (text) => (text.match(/\{\d+\}/g) || []).sort().join(' ');

test('English is the key itself, with its values put in', async () => {
  useLabels('en');
  await loadMoreLabels('en');
  assert.equal(tx('Leave session'), 'Leave session');
  assert.equal(tx('Level {0}!', 7), 'Level 7!');
  assert.equal(tx('{0} XP to level {1} · {2} XP total', 40, 3, '1,200'), '40 XP to level 3 · 1,200 XP total');
  assert.equal(tx('{0} of {1}'), '{0} of {1}', 'a slot without a value stays, for fill()');
});

test('a text that an older table holds is found there, so it has one translation everywhere', async () => {
  useLabels('uk');
  await loadMoreLabels('uk');
  assert.equal(tx('Settings'), 'Налаштування', 'labels.js');
  assert.equal(tx('Sync between devices'), translationOf('Sync between devices', 'uk'), 'shelfLabels.js or readingLabels.js');
  assert.notEqual(tx('Sync between devices'), 'Sync between devices');
  useLabels('en');
  await loadMoreLabels('en');
});

test('a translation may put its values in another order', () => {
  assert.equal(translationOf('{0} of {1}', 'ja', { '{0} of {1}': '{1}のうち{0}' }).replace('{0}', 3).replace('{1}', 10), '10のうち3');
  assert.deepEqual(fill('{1}のうち{0}', 'A', 'B'), ['B', 'のうち', 'A']);
  assert.deepEqual(fill('That’s {0} - a different word.', { node: 1 }), ['That’s ', { node: 1 }, ' - a different word.']);
  assert.deepEqual(fill('No slots'), ['No slots']);
  assert.deepEqual(fill('{0}{1}', 'a', 'b'), ['a', 'b']);
  assert.equal(fill('{3} stays', 'a').join(''), '{3} stays', 'a slot nobody filled is left as written');
});

test('dates follow the learner’s language, and Arabic keeps Western digits', () => {
  assert.equal(dateLocale('en'), undefined, 'English keeps the device’s own format, as before');
  assert.equal(dateLocale('uk'), 'uk');
  assert.equal(dateLocale('ar'), 'ar-u-nu-latn');
  const date = new Date(2026, 11, 27).toLocaleDateString(dateLocale('ar'), { month: 'short', day: 'numeric' });
  assert.match(date, /27/);
  assert.doesNotMatch(date, /[\u0660-\u0669]/);
});

test('who reads English gets English dates, also on a phone set to another language', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const phone = (language) => Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true, writable: true });
  try {
    for (const [language, locale] of [['ar', 'en'], ['tr-TR', 'en'], ['uk', 'en'], ['en-GB', undefined], ['en', undefined]]) {
      phone(language);
      assert.equal(dateLocale('en'), locale, language);
      assert.equal(dateLocale('uk'), 'uk', language);
    }
  } finally {
    if (before) Object.defineProperty(globalThis, 'navigator', before); else delete globalThis.navigator;
  }
});

test('a course is named in the learner’s language', () => {
  const turkish = { code: 'tr', name: 'Turkish' };
  assert.equal(courseName(turkish, 'en'), 'Turkish');
  assert.equal(courseName(turkish, 'uk'), 'Турецька');
  assert.equal(courseName(turkish, 'ja'), 'トルコ語');
  assert.equal(courseName(turkish, 'ar'), 'التركية');
  assert.equal(courseName({ code: 'xx', name: 'Other' }, 'uk'), 'Other');
});

test('the texts the app asks for are found in the code and in its data', async () => {
  const code = keysInCode();
  assert.ok(code.has('Leave session'));
  assert.ok(code.has('Level {0}!'), 'a text with values');
  assert.ok(code.has('{0} day left') && code.has('{0} days left'), 'both sides of a choice');
  assert.ok(!code.has('sent'), 'a string that only chooses between two texts is not one');
  const data = await keysInData();
  for (const text of ['Night Owl', 'Practise after 10 pm', 'Habits', 'Earn 500 XP', 'Answer 20 questions', 'Polyglot', 'the casual form', 'Excellent.',
    'Speech recognition isn’t available on this device.', 'Speech recognition isn’t available in this browser. Try Chrome, Edge or Safari.']) {
    assert.ok(data.has(text), text);
  }
});

test('each language file keeps the placeholders of its key, uses plain hyphens and has nothing empty', () => {
  for (const from of MORE_LANGUAGES) {
    for (const [key, text] of Object.entries(tables[from])) {
      assert.equal(typeof text, 'string', `${from}: ${key}`);
      assert.ok(text.trim(), `${from}: empty translation of “${key}”`);
      assert.equal(slots(text), slots(key), `${from}: placeholders of “${key}”`);
      assert.doesNotMatch(text, /[\u2013\u2014]/, `${from}: a dash in “${key}”`);
    }
  }
});

// Quoted in a text, but words of a lesson and not the name of a button.
const NOT_BUTTONS = new Set(['not', 'the', 'The', 'I …', 'In / at', 'in / at / on it', 'Is it a …?', 'to, towards', '=', ';']);

test('a button that a text names is called so on the button itself, in every language', async () => {
  // Until December 2026 "Copy the list" sent people to “Paste a list”, and the button said “Add several at once”.
  const older = ['labels', 'readingLabels', 'shelfLabels'].flatMap((file) =>
    [...readFileSync(new URL(`../js/${file}.js`, import.meta.url), 'utf8').matchAll(/^ {2}(?:'([^']+)'|(\w+)):/gm)].map((m) => m[1] || m[2]));
  const keys = [...new Set([...keysInCode().keys(), ...(await keysInData()).keys(), ...older])];
  const bare = (text) => text.replace(/^[^\p{L}\p{N}“]+/u, ''); // without the picture in front
  let compared = 0;
  for (const key of keys) {
    for (const [, name] of key.matchAll(/“([^”{}]+)”/g)) {
      if (NOT_BUTTONS.has(name)) continue;
      const button = keys.find((k) => bare(k) === name) || keys.find((k) => bare(k).startsWith(name));
      assert.ok(button, `no button or page is called “${name}”: ${key}`);
      for (const from of MORE_LANGUAGES) {
        useLabels(from); // the texts of the reader go by the language in use
        const named = [...translationOf(key, from, tables[from]).matchAll(/[“«「]([^”»」]+)[”»」]/g)].map((m) => m[1].toLowerCase());
        const label = translationOf(button, from, tables[from]).toLowerCase();
        assert.ok(named.some((n) => label.includes(n)), `${from}: the text says ${named.join(', ')}, the button ${label}`);
        compared++;
      }
    }
  }
  useLabels('en');
  assert.ok(compared >= 40, `only ${compared} compared`);
});

test('no language file holds a text the app never asks for', async () => {
  const used = new Set([...keysInCode().keys(), ...(await keysInData()).keys()]);
  for (const from of MORE_LANGUAGES) {
    for (const key of Object.keys(tables[from])) assert.ok(used.has(key), `${from}: “${key}” is not used (was the English text changed?)`);
  }
});

test('the service worker keeps every language file for offline use', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const from of MORE_LANGUAGES) assert.ok(sw.includes(`'js/labels/${from}.js'`), from);
});
