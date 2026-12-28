// The reward window: what stands under the biggest reward, in "Also earned".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alsoEarned, biggestFirst } from '../js/celebrate.js';
import { CHALLENGES, ACHIEVEMENTS } from '../js/game.js';
import { useLabels } from '../js/labels.js';
import { loadMoreLabels } from '../js/moreLabels.js';

test('two weekly challenges done at once: each line says which one it was, for every reader', async () => {
  try {
    for (const from of ['en', 'tr', 'uk', 'ja', 'ar']) {
      useLabels(from);
      await loadMoreLabels(from);
      const lines = CHALLENGES.map((challenge) => alsoEarned({ kind: 'challenge', challenge, xp: 100 }));
      assert.equal(new Set(lines.map((l) => l.title)).size, 1, from);
      assert.equal(new Set(lines.map((l) => l.line)).size, CHALLENGES.length, `${from}: ${lines.map((l) => l.line).join(' | ')}`);
      for (const [i, { line }] of lines.entries()) {
        if (from === 'en') assert.equal(line, CHALLENGES[i].title);
        else assert.notEqual(line, CHALLENGES[i].title, `${from}: "${line}" is still English`);
      }
    }
  } finally { useLabels('en'); await loadMoreLabels('en'); }
});

test('the biggest reward is on top, and of two levels reached at once the higher one', () => {
  const batch = [{ kind: 'flawless' }, { kind: 'level', level: 3 }, { kind: 'challenge', id: 1 }, { kind: 'level', level: 4 }, { kind: 'challenge', id: 2 }, { kind: 'personal-goal' }];
  assert.deepEqual(batch.sort(biggestFirst).map((r) => r.kind + (r.level || r.id || '')), ['level4', 'level3', 'personal-goal', 'challenge1', 'challenge2', 'flawless']);
});

test('a badge keeps "Badge earned" under its name, the other rewards say all in their title', () => {
  assert.deepEqual(alsoEarned({ kind: 'achievement', achievement: ACHIEVEMENTS[0] }), { emoji: '🌱', title: 'First Words', line: 'Badge earned' });
  assert.equal(alsoEarned({ kind: 'goal', xp: 50 }).line, '');
  assert.equal(alsoEarned({ kind: 'level', level: 7, title: 'x' }).line, '');
});
