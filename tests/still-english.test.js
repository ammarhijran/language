// A short text is not left in English by oversight. label-keys.mjs only knows the texts that go through tx();
// these had never been given to it. (That a whole part in English says so: english-for-now.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useLabels } from '../js/labels.js';
import { readingLabel } from '../js/readingLabels.js';
import { tx, loadMoreLabels } from '../js/moreLabels.js';
import { KINDS } from '../js/reader.js';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the shapes of an Arabic letter and the kind of a text are said in the learner\'s language', async () => {
  const pronounce = read('js/views/pronounce.js');
  for (const code of ['tr', 'uk', 'ja', 'ar']) {
    await loadMoreLabels(code);
    useLabels(code);
    for (const shape of ['isolated', 'initial', 'medial', 'final']) {
      const key = `${shape} ## a shape of an Arabic letter`;
      assert.ok(pronounce.includes(`T('${key}')`), shape);
      assert.notEqual(tx(key), shape, `${code}: ${shape}`);
    }
    for (const { one } of Object.values(KINDS)) assert.notEqual(readingLabel(one), one, `${code}: ${one}`);
  }
  useLabels('en');
  assert.equal(tx('final ## a shape of an Arabic letter'), 'final');
  assert.match(pronounce, /h\('small', null, tx\(name\)\)/);
  assert.match(read('js/views/learn.js'), /readingLabel\(KINDS\[t\.kind\]\.one\)/);
});

test('the English words of a course\'s own text are marked as English', () => {
  const view = read('js/views/read.js');
  assert.doesNotMatch(view, /read-gloss-en', dir: 'auto'/);
  assert.match(view, /text\.own \|\| item\.exact \? \{ dir: 'auto' \} : IN_ENGLISH/, 'the sheet of a word');
});
