// The interface in Turkish, Ukrainian, Japanese and Arabic: every text the app asks for is translated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useLabels } from '../js/labels.js';
import { tx, loadMoreLabels } from '../js/moreLabels.js';
import { report } from '../scripts/label-keys.mjs';

test('every text the app shows has a translation in all four languages', async () => {
  const rows = await report();
  assert.ok(rows.length > 1200, `${rows.length} texts found`);
  assert.deepEqual(rows.filter((row) => row.missing.length).map((row) => `${row.key} [${row.missing.join(' ')}]`), []);
});

test('a translation that is the same word as the English still counts as one', async () => {
  // "Katakana" is Katakana in Turkish. A text is missing only when its language file does not hold it.
  const row = (await report()).find((r) => r.key === 'Katakana');
  assert.ok(row && !row.missing.includes('tr'));
});

test('the lesson flow, the rewards and the settings read in the learner’s language', async () => {
  try {
    for (const [from, check, close] of [['tr', 'Kontrol et', 'Kapat'], ['uk', 'Перевірити', 'Закрити'], ['ja', '確認', '閉じる'], ['ar', 'تحقّق', 'إغلاق']]) {
      useLabels(from);
      await loadMoreLabels(from);
      assert.notEqual(tx('Check'), 'Check', `${from}: ${check}`);
      assert.notEqual(tx('Level {0}!', 3), 'Level 3!');
      assert.match(tx('Level {0}!', 3), /3/, 'the value is in the sentence');
      assert.notEqual(tx('Nothing yet today.'), 'Nothing yet today.', close);
      assert.notEqual(tx('moon ## the kind of Arabic letter, after its name'), tx('moon'), 'the letter kind and the moon in the sky are two words');
    }
  } finally { useLabels('en'); await loadMoreLabels('en'); }
});

test('Arabic arrows point from the first name to the second', async () => {
  const { default: ar } = await import('../js/labels/ar.js');
  for (const [key, value] of Object.entries(ar)) {
    // An arrow between two Arabic names is written ←: right-to-left text draws → pointing back at the first name.
    assert.doesNotMatch(value, /[\u0600-\u06FF][^→\p{L}]*→|→[^→\p{L}]*[\u0600-\u06FF]/u, key);
  }
});
