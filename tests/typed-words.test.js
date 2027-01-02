// What somebody types in the language they learn has to stay as it is. An iPhone may put a word it knows in the place of one it does not know as soon as the
// next space comes, unless the field says autocorrect="off"; spellcheck="false" only takes the red line away. Android's keyboards get the same wish from it.
// Up to 1.1.2 only the typed answer said so. Notes (on a word, and where it was met) are in the learner's own language and may be corrected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const folder = (path) => readdirSync(new URL(`../js/${path}`, import.meta.url)).filter((f) => /^[^.].*\.js$/.test(f)).map((f) => path + f);
const read = (file) => readFileSync(new URL(`../js/${file}`, import.meta.url), 'utf8');

test('a field that is not checked for spelling is not corrected either', () => {
  let found = 0;
  for (const file of [...folder(''), ...folder('views/')]) {
    for (const [line] of read(file).matchAll(/^.*spellcheck: 'false'.*$/gm)) {
      if (/type: 'password'|code-box|LISAN1/.test(line)) continue; // a password is never corrected, and a sync code is pasted
      assert.match(line, /autocorrect: 'off'/, `${file}: ${line.trim()}`);
      found++;
    }
  }
  assert.ok(found >= 9, `${found} such fields`);
});

test('every field for words of the course keeps what is typed', () => {
  const fields = {
    'exercises.js': 1, // the typed answer
    'views/search.js': 1, 'views/phrases.js': 1, 'views/progress.js': 1, // the three searches
    'views/word.js': 1, // how the voice should read a word
    'views/mywords.js': 3, // a word, its reading, a list of words
    'views/read.js': 2, // the title and the body of an own text
  };
  for (const [file, count] of Object.entries(fields)) assert.equal(read(file).split("autocorrect: 'off'").length - 1, count, file);
});
