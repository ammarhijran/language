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

test('a backup with unreadable rows says what is left out and restores the rest', () => {
  store.setFav('tr', 'merhaba', true);
  store.flush();
  const before = memory.get('lisan:v1');
  const base = exportState();
  const card = { ease: 2.5, interval: 1, reps: 1, due: 100, last: null };
  const progress = { ar: { cards: { ok: card } } };
  for (const [partial, leftOut] of [
    [{}, {}],
    [{ progress: { ...progress, tr: { cards: { a: card, b: null } } } }, { cards: 1 }],
    [{ progress: { ...progress, tr: { cards: { a: card, b: null, c: { ...card, last: 'x' } } } } }, { cards: 2 }],
    [{ progress: { ...progress, uk: { cards: { removed: { deleted: true } } } } }, { cards: 1 }],
    [{ progress: { ...progress, uk: { cards: [1] } } }, { cards: 1 }],
    [{ progress: { ...progress, uk: null } }, { other: 1 }],
    [{ progress: { ...progress, NOPE: { cards: { a: card, b: card }, notes: { a: { last: 1, text: 'x' } } } } }, { cards: 2, notes: 1 }],
    [{ progress: { ...progress, uk: { days: { '2026-11-17': { dev: { a: { learned: 1, correct: 'x' } } } } } } }, { days: 1 }],
    [{ progress: { ...progress, tr: { fav: { x: { last: '1' } } } } }, { fav: 1 }],
    [{ progress: { ...progress, tr: { notes: { x: { last: 1, text: '' } } } } }, { notes: 1 }],
    [{ progress: { ...progress, tr: { resetAt: 'x' } } }, { other: 1 }],
    [{ mine: { tr: [{ id: 'my-1', body: 'Hello' }, null] } }, { mine: 1 }],
    [{ words: { tr: [{ id: 'mw-1', tr: 'merhaba', en: 'hello' }, { id: 'mw-2', tr: 'x' }] } }, { words: 1 }],
    [{ words: { tr: null } }, { words: 1 }], [{ words: 7 }, { words: 1 }], [{ game: [] }, { other: 1 }],
    [{ say: { ja: { hello: false } } }, { say: 1 }], [{ skills: { tr: { speak: 'abc' } } }, { other: 1 }],
  ]) {
    const preview = inspect({ ...base, progress, ...partial });
    assert.deepEqual(preview.leftOut, leftOut, JSON.stringify(partial));
    assert.equal(memory.get('lisan:v1'), before, 'looking changes nothing');
  }
  // Which course it is for cannot be guessed.
  for (const settings of [{ lang: 'constructor' }, { speakAs: 'unknown' }]) {
    assert.throws(() => inspect({ ...base, progress, settings }), /backup/);
  }
  assert.equal(store.isFav('tr', 'merhaba'), true);
  inspect({
    ...base, progress: { tr: { cards: { a: card, b: null } } },
    words: { tr: [{ id: 'mw-1', tr: 'merhaba', en: 'hello' }, { id: 'mw-2', tr: 'x' }] },
  }).restore();
  assert.deepEqual(Object.keys(store.getCards('tr')), ['a']);
  assert.equal(JSON.parse(memory.get('lisan:v1')).words.tr.length, 1);
  assert.equal(store.isFav('tr', 'merhaba'), false);
});

test('a backup with more removed words than the app keeps still restores', () => {
  const gone = Array.from({ length: 305 }, (_, i) => ({ id: 'mw-gone' + i, deleted: true, last: i + 1 }));
  const words = { tr: [{ id: 'mw-1', tr: 'merhaba', en: 'hello', at: 1, last: 1 }, ...gone] };
  assert.equal(inspect({ ...exportState(), words }).words, 1);
});

test('a valid legacy backup previews the course and speaker, including only active cards', () => {
  const preview = inspect({
    app: 'lisan', version: 1, settings: { lang: 'ar', speakAs: 'f' },
    progress: { ar: {
      cards: { kept: { ease: 2.5, interval: 0, reps: 0, due: 100, last: null }, old: { deleted: true, last: 200 } },
      days: { '2026-11-01': { reviews: 3 }, '2026-11-02': { repaired: true } },
    } },
  });
  assert.equal(preview.cards, 1);
  assert.equal(preview.lang, 'ar');
  assert.equal(preview.speakAs, 'f');
  assert.equal(store.getSettings().lang, 'tr');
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

test('a course pair survives export, swap, restore and rejected choices', () => {
  store.setLanguageChoice('pair', { lang: 'en', from: 'ja' });
  const pair = () => [store.getSettings().lang, store.getSettings().from];
  const snapshot = exportState();
  const preview = inspect(snapshot);
  assert.deepEqual([preview.lang, preview.from], ['en', 'ja']);
  store.setLanguageChoice('from', 'en');
  assert.deepEqual(pair(), ['ja', 'en']);
  preview.restore();
  assert.deepEqual(pair(), ['en', 'ja']);
  for (const from of ['en', '__proto__', 'constructor', null, '']) {
    assert.throws(() => store.setLanguageChoice('pair', { lang: 'en', from }));
    assert.throws(() => inspect({ ...snapshot, settings: { ...snapshot.settings, from } }));
    assert.deepEqual(pair(), ['en', 'ja']);
  }
  const old = exportState();
  old.settings.lang = 'ar';
  delete old.settings.from;
  assert.equal(inspect(old).from, 'en');
  assert.deepEqual(pair(), ['en', 'ja']);
});
