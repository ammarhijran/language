// The iPhone app must not name other phones or their services (App Review guideline 2.3.10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveHint } from '../js/views/sync.js';
import { speechDataHint } from '../js/views/settings.js';

const OTHERS = /Android|Google|Nearby|Chrome|Edge|Windows|browser/;

test('the iPhone app says how to move a code and where speech goes without naming other platforms', () => {
  assert.doesNotMatch(moveHint('ios'), OTHERS);
  assert.match(moveHint('ios'), /AirDrop.*iCloud Drive/);
  assert.doesNotMatch(speechDataHint('ios'), OTHERS);
  assert.match(speechDataHint('ios'), /may send audio to Apple/);
});

test('Android and the website keep naming the services they use', () => {
  for (const os of ['android', 'web']) {
    assert.match(moveHint(os), /Nearby Share.*Google Drive/);
    assert.match(speechDataHint(os), /Google, Apple or your browser provider/);
  }
});

test('the two screens show these sentences, with no second copy of them', () => {
  const read = (path) => readFileSync(new URL('../js/views/' + path, import.meta.url), 'utf8');
  assert.match(read('sync.js'), /'Move it yourself'\), moveHint\(\)/);
  assert.match(read('settings.js'), /recognitionHint\(ctx, speechDataHint\(\)\)/);
  assert.equal(read('sync.js').split('Nearby Share').length, 2);
  assert.equal(read('settings.js').split('browser provider').length, 2);
});
