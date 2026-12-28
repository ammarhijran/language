// What the first cold readers of PR 7's interface tables found, and Ukrainian's form of address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { useLabels } from '../js/labels.js';
import { translationOf } from '../js/moreLabels.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** The translation PR 7's own tables give, without the newer language files. */
const older = (text, from) => { useLabels(from); try { return translationOf(text, from, {}); } finally { useLabels('en'); } };

test('the worst finding of each reader is gone', () => {
  // After a mistake Turkish showed only "Correct answer", which reads as praise.
  assert.match(older('Not quite - here’s the answer:', 'tr'), /Tam olmadı/);
  // Ukrainian had one word for two statuses, Known and Familiar.
  assert.notEqual(older('Known', 'uk'), older('Familiar', 'uk'));
  // Japanese named "already learned" with the word for Mastered.
  assert.notEqual(older('{0} learned', 'ja'), older('Mastered', 'ja'));
  assert.doesNotMatch(older('{0} learned', 'ja'), /習得済み/);
  // Arabic called tongue twisters "pronunciation exercises".
  assert.equal(older('Tongue twisters', 'ar'), 'عبارات صعبة النطق');
});

test('Ukrainian addresses the reader as ти on every screen', () => {
  // Decided on 2026-12-27. PR 7 mixed both forms, mostly in the shelf texts and the welcome screens.
  const files = ['js/labels.js', 'js/shelfLabels.js', 'js/readingLabels.js', 'js/labels/uk.js', ...readdirSync(new URL('../js/views', import.meta.url)).map((f) => `js/views/${f}`)];
  const pronoun = /(?<![\p{L}’'])(Ви|ви|Вас|вас|Вам|вам|вами|Ваш|ваш|ваша|ваше|ваші|вашу|вашого|вашій|вашим|вашої|ваших)(?![\p{L}’'])/u;
  const verb = /[\p{L}’]+(іть|йте|ьте|іться|йтеся|ьтеся)(?![\p{L}’'])/u;
  const formal = [];
  for (const file of files) {
    read(file).split('\n').forEach((line, i) => {
      for (const found of line.matchAll(/(['`"])((?:(?!\1).)*[а-яіїєґ](?:(?!\1).)*)\1/gu)) {
        const text = found[2];
        if (!/[іїєґ]|[а-я]{3}/u.test(text) || /[ыэъё]/u.test(text)) continue; // not Ukrainian
        if (/^ви \(/.test(text)) continue; // the pronoun itself, named as a grammar term
        if (pronoun.test(text) || verb.test(text)) formal.push(`${file}:${i + 1} ${text.slice(0, 70)}`);
      }
    });
  }
  assert.deepEqual(formal, []);
});

test('Arabic counts days with the form the number asks for', () => {
  // "2 أيام" is not Arabic: one day, two days (the dual), three to ten, and eleven or more each have a form.
  assert.ok(read('js/views/home.js').includes("({ one: 'يوم', two: 'يومان', few: 'أيام', many: 'يومًا' })[new Intl.PluralRules('ar').select(n)]"));
});
