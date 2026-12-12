import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { accountAdapter } from '../js/views/sync.js';
import { encode, decode } from '../js/sync.js';
import * as store from '../js/store.js';

const memory = new Map();
let full = false;
globalThis.localStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem(key, value) {
    if (full) throw new Error('out of space');
    memory.set(key, value);
  },
  removeItem: (key) => memory.delete(key),
};
const t = Date.now();
const card = { ease: 2.5, interval: 1, reps: 1, due: t, last: t, added: t };
const incoming = () => encode({
  device: 'another', progress: { ja: { cards: { hello: card } } },
  words: { tr: [{ id: 'mw-local', tr: 'gün', en: 'day', at: t }] },
});
let logRefreshes = 0;
const adapter = accountAdapter({
  store, lang: { code: 'ja' }, game: { refresh() {} },
}, () => { logRefreshes++; });

beforeEach(() => {
  store._resetAll();
  memory.clear();
  full = false;
  logRefreshes = 0;
});

test('account capture keeps texts, settings, skill history and respellings local', async () => {
  store.setCard('tr', 'gün', card);
  store.setNote('tr', 'gün', 'review on Friday');
  store.saveOwnWord('tr', { tr: 'gece', en: 'night' });
  store.saveOwnText('tr', { title: 'My diary', body: 'Private phrase' });
  store.setSay('tr', 'gün', 'Private reading');
  store.logSkill('tr', 'test', true);
  store.noteBackup(123);
  const text = await adapter.capture();
  assert.ok(text.startsWith('LISAN1.-.'), 'works without deflate-raw on the receiving device');
  const plain = JSON.parse(Buffer.from(text.split('.')[2], 'base64url'));
  for (const key of ['mine', 'settings', 'say', 'skills']) assert.ok(!Object.hasOwn(plain, key));
  const payload = await decode(text);
  assert.equal(payload.progress.tr.cards.gün.reps, 1);
  assert.equal(payload.progress.tr.notes.gün.text, 'review on Friday');
  assert.equal(payload.words.tr[0].en, 'night');
  assert.equal(store.lastBackup(), 123);
  assert.deepEqual(store.syncLog(), []);
});

test('account preview requires confirmation and merges rather than replacing local courses', async () => {
  store.setCard('ar', 'local', card);
  const text = await incoming();
  const preview = await adapter.preview(text);
  assert.match(preview.summary, /1 new/);
  assert.match(preview.summary, /My words/);
  assert.ok(!store.syncData().progress.ja);
  assert.deepEqual(store.syncLog(), []);
  await preview.apply();
  assert.equal(store.getCard('ja', 'hello').reps, 1);
  assert.equal(store.getCard('ar', 'local').reps, 1);
  assert.equal(store.getOwnWords('tr')[0].en, 'day');
  assert.equal(JSON.parse(memory.get('lisan:v1')).settings.onboarded, true);
  assert.equal(logRefreshes, 1);
  assert.equal(store.syncLog()[0].kind, 'account');
  const duplicate = await adapter.preview(text);
  assert.match(duplicate.summary, /already/);
  await duplicate.apply();
  assert.equal(logRefreshes, 1);
});

test('broken input, stale previews and a failed device save leave progress untouched', async () => {
  await assert.rejects(adapter.preview('not a code'), /Verbuzo/);
  const text = await incoming();
  const stale = await adapter.preview(text);
  store.setCard('uk', 'pending', card);
  await assert.rejects(stale.apply(), /changed/);
  const next = await adapter.preview(text);
  full = true;
  try { await assert.rejects(next.apply(), /unchanged/); } finally { full = false; }
  assert.equal(logRefreshes, 0);
  assert.ok(!store.syncData().progress.ja);
  store.flush();
  const saved = JSON.parse(memory.get('lisan:v1'));
  assert.ok(saved.progress.uk.cards.pending);
  assert.ok(!saved.progress.ja);
  assert.deepEqual(store.syncLog(), []);
});
