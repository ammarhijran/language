import test from 'node:test';
import assert from 'node:assert/strict';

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
const store = await import('../js/store.js');
const exportState = () => JSON.parse(store.exportData());
const inspect = (data) => store.prepareRestore(JSON.stringify(data));

test('preview is read-only and rejects partial, wrong-version and broken files', () => {
  const before = exportState();
  const preview = inspect(before);
  assert.equal(preview.cards, 0);
  for (const example of [
    { progress: {} }, { ...before, version: 2 }, { ...before, app: 'other' },
    { ...before, words: { ar: null } }, { ...before, progress: { tr: { cards: [1] } } },
    { ...before, progress: { tr: { cards: { one: null } } } },
  ]) assert.throws(() => inspect(example), /backup|readable/);
  assert.deepEqual(exportState().settings, before.settings);
});

test('a failed disk write leaves both the active course and pending edits intact', () => {
  store.updateSettings({ lang: 'tr' });
  store.flush();
  const incoming = exportState();
  incoming.settings.lang = 'uk';
  incoming.mine = { uk: [{ id: 'my-text', body: 'Test', title: 'Sample' }] };
  const preview = inspect(incoming);
  assert.equal(preview.texts, 1);
  store.updateSettings({ lang: 'ja' });
  const original = memory.get('lisan:v1');
  const now = Date.now();
  store.setCard('ja', 'test', { ease: 2.5, interval: 1, reps: 1, due: now, added: now, last: now });
  full = true;
  try { assert.throws(() => preview.restore(), /unchanged/); } finally { full = false; }
  assert.equal(memory.get('lisan:v1'), original);
  assert.equal(store.getSettings().lang, 'ja');
  store.flush();
  assert.equal(JSON.parse(memory.get('lisan:v1')).settings.lang, 'ja');
  assert.equal(JSON.parse(memory.get('lisan:v1')).progress.ja.cards.test.reps, 1);
  preview.restore();
  assert.equal(store.getSettings().lang, 'uk');
  assert.equal(JSON.parse(memory.get('lisan:v1')).mine.uk[0].body, 'Test');
});

test('creating a sync code cannot advance the full backup date', () => {
  store.noteBackup(123456);
  store.syncLog({ kind: 'sent', encrypted: true });
  assert.equal(store.lastBackup(), 123456);
});

test('a merge that cannot be stored must not replace or discard the last local edit', () => {
  store.setFav('tr', 'merhaba', true);
  const before = JSON.stringify(store.syncData());
  const remote = { progress: { tr: { fav: { selam: { last: 100 } } } }, game: {} };
  full = true;
  try { assert.throws(() => store.applySync(remote, { requireSave: true }), /unchanged/); }
  finally { full = false; }
  assert.equal(JSON.stringify(store.syncData()), before);
  store.flush();
  assert.ok(JSON.parse(memory.get('lisan:v1')).progress.tr.fav.merhaba);
});
