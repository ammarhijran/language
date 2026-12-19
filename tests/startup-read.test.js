import { test } from 'node:test';
import assert from 'node:assert/strict';

// Each WebView gets its own ES module instance, event targets and Preferences.
let page = 0;
async function open(t, get, { navigation = 'navigate', native = true, hidden = false } = {}) {
  const win = new EventTarget();
  const doc = new EventTarget();
  doc.hidden = hidden;
  let reads = 0;
  win.Capacitor = {
    isNativePlatform: () => native,
    PluginHeaders: [{ name: 'Preferences' }],
    nativePromise(plugin, method, options) {
      assert.deepEqual([plugin, method, options], ['Preferences', 'get', { key: 'lisan:v1' }]);
      return get(++reads);
    },
  };
  globalThis.window = win;
  globalThis.document = doc;
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  t.mock.method(performance, 'getEntriesByType', () => [{ type: navigation }]);
  const phone = await import(`../js/native.js?launch=${++page}`);
  return { phone, reads: () => reads, win, doc };
}

test('native startup overlaps a single read and never caches it for a retry', async t => {
  const { phone, reads } = await open(t, n => Promise.resolve({ value: String(n) }));
  phone.prepareProgressRead();
  phone.prepareProgressRead();
  assert.equal(reads(), 1);
  assert.deepEqual(await phone.readProgress(), { value: '1' });
  phone.prepareProgressRead();
  assert.equal(reads(), 1);
  assert.deepEqual(await phone.readProgress(), { value: '2' });
});

test('page interruption drops a completed snapshot before startup can restore it', async t => {
  const { phone, win } = await open(t, async n => ({ value: n === 1 ? 'old' : '{"erasing":true}' }));
  phone.prepareProgressRead();
  await new Promise(resolve => setImmediate(resolve));
  win.dispatchEvent(new Event('pagehide'));
  assert.deepEqual(await phone.readProgress(), { value: '{"erasing":true}' });
});

test('a background transition releases a stalled read and ignores its late reply', { timeout: 3000 }, async t => {
  let finish;
  const slow = new Promise(resolve => { finish = resolve; });
  const { phone, doc } = await open(t, n => n === 1 ? slow : { value: 'current' });
  phone.prepareProgressRead();
  const result = phone.readProgress();
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(await result, { value: 'current' });
  finish({ value: 'old' });
  assert.deepEqual(await phone.readProgress(), { value: 'current' });
});

test('a locked bridge cannot be mistaken for an empty profile', async t => {
  const { phone, reads } = await open(t, n => {
    if (n === 1) throw new Error('not ready');
    if (n === 2) return Promise.reject(new Error('locked'));
    return { value: 'restored' };
  });
  phone.prepareProgressRead();
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(phone.readProgress(), /locked/);
  assert.deepEqual(await phone.readProgress(), { value: 'restored' });
  assert.equal(reads(), 3);
});

for (const options of [{ navigation: 'reload' }, { navigation: 'back_forward' }, { native: false }, { hidden: true }]) {
  test('skip the early read on ' + JSON.stringify(options), async t => {
    const { phone, reads } = await open(t, () => ({ value: null }), options);
    phone.prepareProgressRead();
    assert.equal(reads(), 0);
  });
}
