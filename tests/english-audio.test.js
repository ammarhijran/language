import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTyped, scoreWord } from '../js/compare.js';
import en from '../js/languages/en/index.js';
import { coursePairs } from '../js/stats.js';

test('English recognition accepts a homophone while typing keeps the spellings distinct', () => {
  for (const [a, b] of [['son', 'sun'], ['know', 'no'], ['see', 'sea']]) {
    for (const [word, heard] of [[a, b], [b, a]]) {
      const target = en.byId(word);
      assert.ok(en.sameSound(target, en.byId(heard)));
      const result = scoreWord(en, target, [{ transcript: heard, confidence: 1 }]);
      assert.equal(result.match, 'sound', word);
      assert.ok(result.score >= 0.85, word);
      assert.equal(checkTyped(en, target, heard).verdict, 'wrong', word);
    }
  }
  assert.equal(en.sameSound({ tr: 'unknown1' }, { tr: 'unknown2' }), false);
  assert.equal(en.sameSound(en.byId('son'), en.byId('one')), false);
});

test('English ear training contrasts exactly one sound, including diphthongs and affricates', () => {
  assert.deepEqual(en.earUnits(en.byId('nine')), ['n', 'aɪ', 'n']);
  assert.deepEqual(en.earUnits(en.byId('cheap')), ['tʃ', 'i', 'p']);
  assert.deepEqual(en.earUnits({ tr: 'unlisted' }), []);
  assert.deepEqual(en.earUnits(en.byId('read')), []);
  const pairs = coursePairs(en, {}, 999);
  assert.ok(pairs.length >= 12);
  for (const { a, b, contrast } of pairs) {
    assert.ok(!en.sameSound(a, b), contrast);
    const left = en.earUnits(a);
    const right = en.earUnits(b);
    assert.equal(left.length, right.length);
    const changes = left.flatMap((sound, i) => sound === right[i] ? [] : [sound + ' / ' + right[i]]);
    assert.deepEqual(changes, [contrast], a.tr + ' / ' + b.tr);
  }
  const [first] = coursePairs(en, { nine: {}, noon: {} });
  assert.deepEqual([first.a.tr, first.b.tr, first.contrast], ['nine', 'noon', 'aɪ / u']);
});
