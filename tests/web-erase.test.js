// One browser profile, two open tabs. A suspended page can flush a queued
// edit on pagehide before the browser delivers the storage event.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const key = 'lisan:v1';
const local = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => local.get(k) ?? null,
  setItem: (k, v) => local.set(k, String(v)),
  removeItem: k => local.delete(k),
  key: i => [...local.keys()][i] ?? null,
  get length() { return local.size; },
} });
let tab = 0;
let reloads;
const open = () => import('../js/store.js?tab=' + ++tab);

beforeEach(() => {
  local.clear();
  local.set(key, JSON.stringify({ settings: { onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } }));
  reloads = 0;
  globalThis.window = Object.assign(new EventTarget(), { location: { reload: () => reloads++ } });
});

test('a queued save before the erase event cannot recreate a removed profile', async () => {
  const old = await open();
  const next = await open();
  old.setCard('tr', 'queued', { last: 100 });
  await next.deleteAllData();
  old.flush();
  assert.equal(local.size, 0);
  assert.equal(old.isFav('tr', 'merhaba'), false);
  assert.equal(reloads, 1);
  old.noteBackup();
  old.syncLog({ entry: 'old' });
  old.deviceId();
  assert.equal(local.size, 0);
});

test('a stale tab cannot replace a new learner through a delayed restore or course change', async () => {
  const old = await open();
  const restore = old.prepareRestore(old.exportData());
  await (await open()).deleteAllData();
  const replacement = await open();
  replacement.setFav('tr', 'gece', true);
  replacement.flush();
  const saved = [...local];
  assert.throws(() => restore.restore(), /Reopen/);
  assert.throws(() => old.setLanguageChoice('lang', 'ar'), /Reopen/);
  assert.deepEqual([...local], saved);
  assert.equal(reloads, 1);
});

test('the website leaves an unfinished erase marker untouched during a late save', async () => {
  const old = await open();
  local.set(key, '{"erasing":true}');
  old.updateSettings({ dailyGoal: 31 });
  old.flush();
  assert.equal(local.get(key), '{"erasing":true}');
  assert.equal(reloads, 1);
});

test('external erase clears an idle tab, while ordinary saves and other storage areas leave it alone', async () => {
  const old = await open();
  const change = (newValue, storageArea = localStorage) => window.dispatchEvent(
    Object.assign(new Event('storage'), { key, newValue, storageArea }));
  change(local.get(key));
  change(null, {});
  assert.equal(old.isFav('tr', 'merhaba'), true);
  assert.equal(reloads, 0);
  local.clear();
  change('{"erasing":true}');
  change(null);
  assert.equal(reloads, 1);
  assert.equal(old.isFav('tr', 'merhaba'), false);
  assert.equal(local.size, 0);
});

test('a separate tab editing the same profile keeps its device identity', async () => {
  const first = await open();
  const second = await open();
  first.updateSettings({ dailyGoal: 40 });
  first.flush();
  second.updateSettings({ dailyGoal: 22 });
  second.flush();
  assert.equal(JSON.parse(local.get(key)).settings.dailyGoal, 22);
  assert.equal(reloads, 0);
});
