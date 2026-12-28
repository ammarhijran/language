// Faults in the code that the first readers of the Turkish, Japanese and Arabic interface named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useLabels } from '../js/labels.js';
import { lower } from '../js/moreLabels.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('small letters follow the reader’s language', () => {
  try {
    useLabels('tr');
    assert.equal(lower('IŞIK'), 'ışık', 'Turkish I becomes ı');
    assert.equal(lower('İleri'), 'ileri', 'Turkish İ becomes i, without a stray dot');
    useLabels('en');
    assert.equal(lower('Appearance'), 'appearance');
  } finally { useLabels('en'); }
  // The close button of the side panel names its screen in small letters.
  assert.match(read('js/panel.js'), /tx\('Close \{0\}', lower\(title\)\)/);
});

test('what was heard is one text, so every language closes its own quotation mark', () => {
  const src = read('js/views/read.js');
  assert.ok(src.includes("fill(tx('Heard: “{0}”'), h('bdi'"));
  assert.ok(!src.includes("tr('Heard: “')"), 'the closing mark is no longer typed after the translated opening');
});

test('a silent text says what is missing: the connection, a voice, or only that it failed', async () => {
  const { silentBecause } = await import('../js/views/read.js');
  const lang = { speechLang: 'tr-TR' };
  const voices = (canSpeak) => ({ canSpeak: () => canSpeak, noVoiceMessage: () => 'Reconnect or install an offline Turkish voice to hear this.' });
  assert.match(silentBecause(lang, voices(false)), /^Reconnect/);
  for (const unsure of [true, null]) assert.match(silentBecause(lang, voices(unsure)), /^Audio isn’t available/);
});

test('the grammar list does not say that 0 lessons are done', () => {
  const src = read('js/views/learn.js');
  assert.ok(src.includes("${done ? `${done}課完了。` : ''}"), 'Japanese');
  assert.ok(src.includes("${done ? ` Tamamlanan · ${done}` : ''}"), 'Turkish');
});
