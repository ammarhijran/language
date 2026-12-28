// The iPhone app must not name other phones or their services (App Review guideline 2.3.10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveHint } from '../js/views/sync.js';
import { speechDataHint } from '../js/views/settings.js';
import { shelfLabels } from '../js/shelfLabels.js';

const OTHERS = /Android|Google|Nearby|Chrome|Edge|Windows|browser/;

test('the iPhone app says how to move a code and where speech goes without naming other platforms', () => {
  assert.doesNotMatch(moveHint('ios'), OTHERS);
  assert.match(moveHint('ios'), /AirDrop.*iCloud Drive/);
  assert.doesNotMatch(speechDataHint('ios'), OTHERS);
  assert.match(speechDataHint('ios'), /may send audio to Apple/);
});

test('Android and the website keep naming the services they use', () => {
  // An Android phone has no AirDrop and no iCloud Drive, and its Nearby Share has been called Quick Share since 2024.
  assert.doesNotMatch(moveHint('android'), /AirDrop|iCloud|Nearby Share/);
  for (const os of ['android', 'web']) {
    assert.match(moveHint(os), /Quick Share.*Google Drive/);
    assert.match(speechDataHint(os), /Google, Apple or your browser provider/);
  }
});

test('the two screens show these sentences, with no second copy of them', () => {
  const read = (path) => readFileSync(new URL('../js/views/' + path, import.meta.url), 'utf8');
  assert.match(read('sync.js'), /tx\('Move it yourself'\)\), tx\(moveHint\(\)\)/);
  assert.match(read('settings.js'), /recognitionHint\(ctx, t\(speechDataHint\(\)\), welcome\.unsupported\)/);
  assert.equal(read('sync.js').split('Quick Share').length, 3);
  assert.equal(read('settings.js').split('browser provider').length, 2);
});

test('in every learner language the iPhone sentence about speech is translated and names only Apple', () => {
  const english = speechDataHint('ios');
  for (const from of ['tr', 'uk', 'ja', 'ar']) {
    const said = shelfLabels(from)(english);
    assert.notEqual(said, english, `${from}: still English`);
    assert.doesNotMatch(said, OTHERS, from);
    assert.match(said, /Apple/, from);
    assert.match(shelfLabels(from)(speechDataHint('android')), /Google/, `${from}: Android and the website name Google`);
  }
});
