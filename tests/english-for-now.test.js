// The course's own teaching texts (grammar lessons, texts to read, notes on sounds, letters and usage)
// are not translated yet. Where one shows, a reader of another language is told so in one line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useLabels } from '../js/labels.js';
import { tx, loadMoreLabels } from '../js/moreLabels.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('each part that is still English says so to a reader of another language', () => {
  const made = read('js/components.js');
  assert.ok(made.includes("export function englishForNow(lang, small = false) {\n  return lang.from && lang.from !== 'en'"), 'nothing is added for an English reader');
  for (const [file, times, what] of [
    ['js/views/grammar.js', 2, 'the list of grammar lessons and each lesson'],
    ['js/views/pronounce.js', 2, 'the note on the alphabet and the notes on sounds'],
    ['js/views/learn.js', 1, 'the grammar lessons on Learn, by their titles and summaries'],
    ['js/views/read.js', 2, 'a text of the course, not one the learner wrote, and its practice pages with a translation'],
    ['js/views/word.js', 2, 'the reason for the stress and the usage note on a word’s page'],
    ['js/exercises.js', 3, 'the usage note on a new word in a lesson, the reason for the stress in an answer, a sentence from a lesson or a text'],
    ['js/components.js', 4, 'the line itself, over a list of texts, the steps to add a voice, the note on a missing Egyptian voice'],
  ]) {
    assert.equal(read(file).split('englishForNow(').length - 1, times, what);
  }
  // The titles of the texts are in English too, and are all that a list of them shows. The English course is learned from them.
  assert.ok(made.includes("titlesInEnglish = (lang, small = false) => (lang.code === 'en' ? null : englishForNow(lang, small))"));
  for (const [file, what] of [['js/views/read.js', 'Read & Listen'], ['js/views/learn.js', 'the texts on Learn'], ['js/views/word.js', 'the texts that use a word']]) {
    assert.equal(read(file).split('titlesInEnglish(').length - 1, 1, what);
  }
  assert.match(read('js/views/word.js'), /set\(seen,[\s\S]{0,160}titlesInEnglish\(lang, true\)/, 'the browser\'s own append() would write "null" in the English course');
  const reader = read('js/views/read.js');
  assert.ok(reader.includes('text.own ? null : englishForNow(lang)'));
  assert.ok(reader.includes('translated && !text.own ? englishForNow(ctx.lang) : null'));
  // Repeat, the gaps and the role-play show each line's translation; shadowing and recording hide it.
  assert.equal(reader.split('{ translated: true }').length - 1, 2);
  assert.ok(reader.includes("{ translated: m.id === 'repeat' }"));
});

test('the line is written in all four languages', async () => {
  try {
    const seen = new Set();
    for (const from of ['tr', 'uk', 'ja', 'ar']) {
      useLabels(from);
      await loadMoreLabels(from);
      const line = tx('This part is in English for now.');
      assert.notEqual(line, 'This part is in English for now.', from);
      seen.add(line);
    }
    assert.equal(seen.size, 4);
  } finally { useLabels('en'); await loadMoreLabels('en'); }
});
