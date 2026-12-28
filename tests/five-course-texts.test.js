// What 1.1.0 tells people about itself: What's new on Home, the hint on the Sync screen, the release notes
// and its store texts. Google Play shows them; until Apple has approved 1.1.0, the fields above them in
// store/listing.md are what the App Store shows (tests/claims.test.js reads those).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWS } from '../js/news.js';
import { loadLanguage } from '../js/languages/index.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const listing = read('store/listing.md');
const [, sent = '', next = ''] = listing.split(/^## Version 1\.1\.[01] .*$/m);
const field = (title, texts = sent) => {
  const found = texts.match(new RegExp(`### ${title}[^\\n]*\\n_(\\d+) / (\\d+) characters_\\n\\n\`\`\`\\n([\\s\\S]*?)\\n\`\`\``));
  assert.ok(found, `store/listing.md has no field "${title}"`);
  return { said: Number(found[1]), limit: Number(found[2]), text: found[3] };
};

test('someone who already learns is told about the five languages, the short English course and the update', () => {
  const texts = NEWS.items.slice(0, 3).map((item) => item.text);
  assert.deepEqual(texts, ['Verbuzo in Turkish, Ukrainian, Japanese and Arabic', 'English: a first, short course', 'Sync and backups need this version on both devices']);
  assert.ok(NEWS.items.every((item) => item.href.startsWith('#/')));
  // 1.0.0 cannot read a backup that holds the English course: Sync says what to do about it.
  assert.ok(read('js/views/sync.js').includes("tx('Both devices need the same version of Verbuzo. Update the older one first.')"));
});

test('the draft of the store texts fits each field and names five courses', async () => {
  assert.ok(sent.includes("**Waiting for Apple's approval.**"), 'whoever reads it knows that the App Store does not show it yet');
  for (const title of ['Short description', 'Promotional text', 'Keywords', 'Full description', 'What.s New in This Version', 'App Review notes']) {
    const { said, limit, text } = field(title);
    assert.equal(said, text.length, `${title}: the count beside it`);
    assert.ok(text.length <= limit, `${title}: ${text.length} of ${limit}`);
    assert.doesNotMatch(text, /[\u2013\u2014]/, `${title}: no em or en dashes in store text`);
  }
  for (const title of ['Short description', 'Full description', 'Keywords']) {
    for (const name of ['English', 'Turkish', 'Ukrainian', 'Japanese', 'Arabic']) assert.match(field(title).text, new RegExp(name, 'i'), `${title} names ${name}`);
  }
  const english = await loadLanguage('en');
  const full = field('Full description').text;
  assert.ok(full.includes(`English: a first, short course of ${english.words.length} words and phrases in ${english.categories.length} topics`));
  assert.ok(full.includes('notes on sounds and usage are in English for now'), 'what is not translated yet is said');
  // The number of situations that the phrasebook itself shows at its top (js/views/phrases.js counts both groups).
  const situations = (pack) => pack.categories.filter((c) => ['phrases', 'talk'].includes(c.group)).length;
  const others = await Promise.all(['tr', 'uk', 'ja', 'ar'].map(async (code) => situations(await loadLanguage(code))));
  assert.equal(situations(english), 9);
  assert.ok(full.includes(`A phrasebook for ${Math.min(...others)} to ${Math.max(...others)} situations (nine in English)`));
});

test('the release notes are those of the next version, and say the same as its draft', () => {
  assert.match(field('What.s New in This Version').text, /344 words and phrases[\s\S]*Update Verbuzo on both first/, 'what went out with 1.1.0 stays');
  const notes = read('play/release-notes.txt').split('<en-US>\n')[1].split('\n</en-US>')[0];
  const { said, text } = field('What.s New in This Version', next);
  assert.equal(text, notes);
  assert.equal(said, notes.length, 'the count beside it');
  assert.ok(next.includes('**A draft.**'), 'nothing of it is in a store');
});
