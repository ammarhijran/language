import test from 'node:test';
import assert from 'node:assert/strict';
import welcome from '../js/views/welcome.js';
import { languageLabels } from '../js/views/language.js';
import { PROGRESS_KEY } from '../js/native.js';
import { decode, encode, mergeAll } from '../js/sync.js';

let profile = 0;
const reload = () => import('../js/store.js?first-run=' + ++profile);

function device(language, languages = []) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language, languages } });
  const data = new Map();
  globalThis.localStorage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
}

function firstScreen(store, go) {
  const controls = [];
  globalThis.Node = class extends EventTarget {
    constructor(tag) { super(); this.tag = tag; controls.push(this); }
    dataset = {};
    append() {}
    replaceChildren() {}
    setAttribute(key, value) { this[key] = value; }
  };
  globalThis.document = { createElement: tag => new Node(tag) };
  const settings = store.getSettings();
  const page = welcome({ store, settings, lang: { code: settings.lang }, go });
  return { page, controls };
}

test('first launch uses the first supported device language, always with a different target', async () => {
  for (const [locale, others, from, lang] of [
    ['tr-TR', [], 'tr', 'en'],
    ['ar-EG', [], 'ar', 'tr'],
    ['uk-UA', [], 'uk', 'tr'],
    ['ja-JP', [], 'ja', 'tr'],
    ['en-GB', ['ja'], 'en', 'tr'],
    ['de-DE', ['de-DE', 'TR_tr', 'en'], 'tr', 'en'],
    ['fr', [], 'en', 'tr'],
    [undefined, [], 'en', 'tr'],
  ]) {
    device(locale, others);
    const store = await reload();
    const { page, controls } = firstScreen(store);
    assert.equal(page.lang, from);
    assert.equal(page.dir, from === 'ar' ? 'rtl' : 'ltr');
    assert.equal(controls.find(el => el.tag === 'h1').textContent, languageLabels(from).welcome);
    assert.equal(controls.find(el => el.id === 'language-from').value, from);
    assert.equal(controls.find(el => el['aria-pressed'] === 'true').dataset.lang, lang);
    assert.equal(localStorage.getItem(PROGRESS_KEY), null);
  }
});

test('phone language cannot override a saved pair or change an older English-based course', async () => {
  device('tr-TR');
  for (const settings of [{ lang: 'en', from: 'ar' }, { lang: 'tr', from: 'en' }, { lang: 'ja' }]) {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ settings, progress: {} }));
    const store = await reload();
    assert.equal(store.getSettings().from, settings.from ?? 'en');
    assert.equal(store.getSettings().lang, settings.lang);
  }
});

test('opening Sync and going back leaves setup pending until progress is merged', async () => {
  device('tr-TR');
  const store = await reload();
  const paths = [];
  const { controls } = firstScreen(store, path => paths.push(path));
  controls.find(el => el.textContent === languageLabels('tr').existing).dispatchEvent(new Event('click'));
  assert.deepEqual(paths, ['/sync']);
  assert.equal(store.getSettings().onboarded, false);
  assert.equal((await reload()).getSettings().onboarded, false);

  await store.applySync({ progress: {}, game: {} }, { requireSave: true });
  assert.equal(store.getSettings().onboarded, false);
  const now = Date.now();
  const water = { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: now, added: now, last: now };
  const code = await encode({ device: 'other', at: now, progress: { en: { cards: { water } } }, game: {} });
  const preview = mergeAll(store.syncData(), await decode(code), { device: store.deviceId() });
  assert.equal(preview.summary.changed, true);
  assert.equal((await reload()).getSettings().onboarded, false, 'previewing a password-free code can be cancelled');
  await store.applySync(preview, { requireSave: true });
  const resumed = await reload();
  assert.equal(resumed.getSettings().onboarded, true);
  assert.equal(resumed.getCard('en', 'water').reps, 1);
});
