// The short messages at the bottom of the screen (toast() in js/ui.js). Until 1.1.1 each was gone after 2.6 seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingTime } from '../js/ui.js';
import { loadMoreLabels, tx } from '../js/moreLabels.js';

test('a message stays as long as it takes to read', async () => {
  assert.equal(readingTime('Copied'), 2600, 'a short one as before');
  assert.ok(readingTime('x'.repeat(500)) <= 8000, 'none stands in the way');
  const long = '{0} is the language you are learning, so Verbuzo keeps explaining it in yours.';
  try {
    for (const [from, name] of [['en', 'Turkish'], ['tr', 'Ukraynaca'], ['uk', 'турецька'], ['ja', 'トルコ語'], ['ar', 'التركية']]) {
      await loadMoreLabels(from);
      const words = tx(long, name), seconds = readingTime(words) / 1000;
      // Fifteen letters a second are read at ease, and about eight signs of Japanese.
      assert.ok(seconds >= words.length / (from === 'ja' ? 10 : 18) && seconds >= 4, `${from}: ${words.length} signs in ${seconds} s`);
    }
  } finally { await loadMoreLabels('en'); }
});
