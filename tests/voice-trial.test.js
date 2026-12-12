import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inventory, renderTrial, reviewPage, trial } from '../scripts/voice-trial.mjs';

test('the five trials use course readings and cover the inventory', () => {
  const rows = trial();
  assert.deepEqual(rows.map((r) => r.voice), [
    'tr-TR-EmelNeural', 'uk-UA-PolinaNeural', 'ja-JP-NanamiNeural', 'ar-SA-ZariyahNeural', 'ar-EG-SalmaNeural',
  ]);
  assert.deepEqual(rows.map((r) => r.text), ['ağaç', 'молоко', 'ふたりです。', 'مِنْ فَضْلِكْ', 'عَامِل إيه؟']);
  assert.deepEqual(inventory().map((r) => r.lang).sort(), rows.map((r) => r.voice.slice(0, 5)).sort());
});

test('render is limited to the samples, refuses redirects and reuses completed reviews', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'voice-review-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { SPEECH_KEY: 'dummy', SPEECH_REGION: 'canadacentral' };
  let calls = 0;
  const fake = async (url, opts) => {
    assert.equal(url, 'https://canadacentral.tts.speech.microsoft.com/cognitiveservices/v1');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.body, trial()[calls++].body);
    const bytes = Buffer.alloc(52);
    bytes.write('RIFF');
    bytes.writeUInt32LE(44, 4);
    bytes.write('WAVE', 8);
    return new Response(bytes);
  };
  await assert.rejects(renderTrial(dir, {}, fake), /SPEECH_REGION/);
  await assert.rejects(renderTrial(dir, { ...env, SPEECH_REGION: 'host.invalid/' }, fake), /SPEECH_REGION/);
  await assert.rejects(renderTrial(dir, env, async () => new Response('unauthorized', { status: 401 })), /401/);
  await assert.rejects(renderTrial(dir, env, async () => new Response('error')), /WAV/);
  assert.deepEqual(await readdir(dir), []);
  await renderTrial(dir, env, fake);
  await renderTrial(dir, env, fake);
  assert.equal(calls, 5);
  assert.deepEqual((await readdir(dir)).sort(), trial().map((r) => r.file).sort());
});

test('each course plays two distinct bundled MP3s without device speech or Azure', async () => {
  const page = await reviewPage();
  assert.doesNotMatch(page, /speechSynthesis|SpeechSynthesisUtterance|Neural|<script[^>]+src=/);
  const rows = JSON.parse(page.match(/id="examples">(.+)<\/script>/)[1]);
  assert.deepEqual(rows.map(r => r.lang), trial().map(r => r.voice.slice(0, 5)));
  const sources = new Set();
  for (const row of rows) {
    assert.ok(row.title && row.meaning && row.text && row.name && row.reference);
    assert.equal(row.azure, undefined);
    assert.equal(row.clips.length, 2);
    for (const { style, seconds, levels, src } of row.clips) {
      assert.ok(seconds > 1 && seconds < 10);
      assert.equal(levels.length, 64);
      assert.ok(levels.every(n => n >= 0 && n <= 100) && levels.includes(100));
      const file = new URL('../scripts/voice-samples/' + row.lang + '-' + style + '.mp3', import.meta.url);
      const bytes = await readFile(file);
      assert.ok(bytes.length > 10000);
      assert.equal(src, 'data:audio/mpeg;base64,' + bytes.toString('base64'));
      sources.add(src);
    }
  }
  assert.equal(sources.size, 10);
});

test('optional rendered Azure words are labelled separately from the two phrases', async () => {
  const page = await reviewPage(true);
  const rows = JSON.parse(page.match(/id="examples">(.+)<\/script>/)[1]);
  assert.deepEqual(rows.map(r => r.azure), trial().map(({ voice, display, file }) => ({ voice, display, file })));
  assert.ok(rows.every(r => r.clips.length === 2));
});
