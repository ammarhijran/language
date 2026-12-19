// A greeting ending in the particle は is read "wa" wherever it appears: a reader's
// glossary item carries only kana, so it must borrow the course entry's reading.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languages } from './all-languages.js';

const ja = languages.ja;

test('こんにちは and こんばんは read with "wa", also without a rom of their own', () => {
  for (const [kana, rom] of [['こんにちは', 'konnichiwa'], ['こんばんは', 'konbanwa']]) {
    assert.equal(ja.reading({ tr: kana, kana, en: '' }), rom);
    assert.equal(ja.reading(ja.words.find((w) => w.tr === kana)), rom);
  }
});

test('ordinary は inside a word still reads "ha"', () => {
  assert.equal(ja.reading({ tr: '花', kana: 'はな', en: 'flower' }), 'はな · hana');
});
