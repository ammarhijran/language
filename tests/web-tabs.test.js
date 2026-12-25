// The website in two tabs of one browser profile: once one tab has erased all
// data, the other, still holding the old lessons, must not write them back.
// (Cases from Codex's review branch, 21 December, ported by hand.)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const KEY = 'lisan:v1';
const ERASING = '{"erasing":true}';
const local = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => local.get(k) ?? null,
  setItem: (k, v) => local.set(k, String(v)),
  removeItem: (k) => local.delete(k),
  key: (i) => [...local.keys()][i] ?? null,
  get length() { return local.size; },
} });
let tab = 0;
let reloads;
const open = () => import(`../js/store.js?tab=${++tab}`);
const storageEvent = (detail) => window.dispatchEvent(Object.assign(new Event('storage'), { storageArea: localStorage, ...detail }));

beforeEach(() => {
  local.clear();
  local.set(KEY, JSON.stringify({ settings: { onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } }));
  reloads = 0;
  globalThis.window = Object.assign(new EventTarget(), { location: { reload: () => { reloads++; } } });
});

test('an edit waiting in an old tab cannot bring erased lessons back', async () => {
  const old = await open();
  const eraser = await open();
  old.setCard('tr', 'queued', { last: 100 });
  await eraser.deleteAllData();
  old.flush(); // before the browser has told this tab about the erase
  assert.equal(local.size, 0);
  assert.equal(old.isFav('tr', 'merhaba'), false);
  assert.equal(old.storageProblem(), null, 'an erase is not a storage fault');
  assert.equal(reloads, 1);
  old.noteBackup();
  old.syncLog({ entry: 'old' });
  old.deviceId();
  assert.equal(local.size, 0);
});

test('an old tab cannot replace whoever starts over after the erase', async () => {
  const old = await open();
  const restore = old.prepareRestore(old.exportData());
  await (await open()).deleteAllData();
  const next = await open();
  next.setFav('tr', 'gece', true);
  next.flush();
  const saved = [...local];
  assert.throws(() => restore.restore(), /Reopen/);
  assert.throws(() => old.setLanguageChoice('lang', 'ar'), /Reopen/);
  old.noteBackup();
  old.syncLog({ entry: 'old' });
  assert.deepEqual([...local], saved);
  assert.equal(reloads, 1);
});

test('a late save leaves an unfinished erase marker alone', async () => {
  const old = await open();
  local.set(KEY, ERASING);
  old.updateSettings({ dailyGoal: 31 });
  old.flush();
  assert.equal(local.get(KEY), ERASING);
  assert.equal(reloads, 1);
});

test('an idle tab lets go when told of an erase, not for an ordinary save', async () => {
  const old = await open();
  storageEvent({ key: KEY, newValue: local.get(KEY) });
  storageEvent({ key: KEY, newValue: null, storageArea: {} });
  storageEvent({ key: 'lisan:other', newValue: null });
  assert.equal(old.isFav('tr', 'merhaba'), true);
  assert.equal(reloads, 0);
  storageEvent({ key: KEY, newValue: ERASING });
  storageEvent({ key: KEY, newValue: null });
  storageEvent({ key: null, newValue: null });
  assert.equal(old.isFav('tr', 'merhaba'), false);
  assert.equal(reloads, 1, 'one reload, however many events arrive');
});

test('clearing the site data counts as an erase', async () => {
  const old = await open();
  local.clear();
  storageEvent({ key: null, newValue: null });
  assert.equal(old.isFav('tr', 'merhaba'), false);
  assert.equal(reloads, 1);
});

test('two tabs on the same lessons keep saving as before', async () => {
  const first = await open();
  const second = await open();
  first.updateSettings({ dailyGoal: 40 });
  second.updateSettings({ dailyGoal: 22 });
  first.updateSettings({ dailyGoal: 25 });
  assert.equal(JSON.parse(local.get(KEY)).settings.dailyGoal, 25);
  assert.equal(reloads, 0);
});

test('two tabs opened before anything was saved both keep saving', async () => {
  local.clear();
  const first = await open();
  const second = await open();
  first.setFav('tr', 'gece', true);
  first.flush();
  second.setFav('tr', 'su', true);
  second.flush();
  assert.ok(local.get(KEY).includes('su'));
  assert.equal(reloads, 0);
});

test('a failed erase can be tried again in the same tab', async () => {
  const store = await open();
  const remove = localStorage.removeItem;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { ...Object.fromEntries(['getItem', 'setItem', 'key'].map((k) => [k, localStorage[k]])), get length() { return local.size; }, removeItem: () => { throw new Error('locked'); } } });
  await assert.rejects(store.deleteAllData());
  localStorage.removeItem = remove;
  await store.deleteAllData();
  assert.equal(local.size, 0);
  assert.equal(reloads, 0);
});
