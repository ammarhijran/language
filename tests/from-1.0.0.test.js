// A learner who used 1.0.0 (63fb31c, the first version in the App Store and on Google Play)
// opens this version and keeps everything. tests/fixtures/saved-by-1.0.0/ was written by 1.0.0's
// own code for a learner with three courses, notes, saved entries, own words and texts, a voice
// spelling and game progress: the storage as it sits on the phone, a backup file and a sync code.
// The one thing this version adds to what is saved is the language the learner reads in (`from`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode, mergeAll } from '../js/sync.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/saved-by-1.0.0/${name}`, import.meta.url), 'utf8');
const KEY = 'lisan:v1';
const saved = JSON.parse(fixture('storage.json'));
let run = 0;

/** A fresh copy of the store on a phone that holds `stored` and is set to `language`. */
async function open(stored, language = 'uk-UA') {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { language, languages: [language] } });
  const data = new Map(stored == null ? [] : [[KEY, stored]]);
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
  const store = await import(`../js/store.js?from-1.0.0=${++run}`);
  assert.equal(await store.init(), true);
  return { store, data };
}

test('the save of 1.0.0 opens with every setting, card, note and badge as it was', async () => {
  // The phone is set to Ukrainian: that must not change the course or its language for someone who already learns.
  const { store, data } = await open(fixture('storage.json'), 'uk-UA');
  const settings = store.getSettings();
  assert.equal(settings.lang, 'ja');
  assert.equal(settings.from, 'en', 'a learner from before this version reads in English until they choose otherwise');
  for (const [key, value] of Object.entries(saved.settings)) assert.deepEqual(settings[key], value, `setting ${key}`);
  assert.deepEqual(Object.keys(settings).filter((key) => !Object.hasOwn(saved.settings, key)), ['from'], 'the only new setting');
  for (const code of ['tr', 'ja', 'ar']) {
    assert.deepEqual(store.getCards(code), saved.progress[code].cards, `${code} cards and review dates`);
    assert.deepEqual(store.getNotes(code), Object.fromEntries(Object.entries(saved.progress[code].notes).map(([id, n]) => [id, n.text ?? n])), `${code} notes`);
    assert.deepEqual(store.getDays(code), saved.progress[code].days, `${code} days`);
  }
  assert.deepEqual(store.getGame(), saved.game, 'XP, streaks, badges');
  assert.deepEqual(store.getOwnWords('ja').map((w) => w.tr), ['蝶']);
  assert.deepEqual(store.getOwnTexts('ja').map((t) => t.title), ['My introduction']);
  assert.equal(Object.values(store.getSay('ja'))[0], 'きょう');
  // The last answers of each kind are stored as a row of 1 and 0; the store hands out their tally.
  assert.deepEqual(store.getSkills('ja'), Object.fromEntries(Object.entries(saved.skills.ja)
    .map(([skill, answers]) => [skill, { right: [...answers].filter((a) => a === '1').length, total: answers.length }])));

  // After the first save by this version, what is stored still holds all of it.
  store.updateSettings({ sounds: true });
  store.flush();
  const after = JSON.parse(data.get(KEY));
  for (const part of ['progress', 'game', 'words', 'mine', 'say', 'skills']) assert.deepEqual(after[part], saved[part], part);
  assert.deepEqual(after.settings, { ...saved.settings, sounds: true, from: 'en' });
  assert.deepEqual(Object.keys(after).sort(), Object.keys(saved).sort(), 'no new part is saved');
});

test('choosing another language to read in keeps every card and its review date', async () => {
  const { store, data } = await open(fixture('storage.json'), 'en-CA');
  await store.setLanguageChoice('from', 'uk');
  store.flush();
  const after = JSON.parse(data.get(KEY));
  assert.equal(after.settings.from, 'uk');
  assert.equal(after.settings.lang, 'ja', 'the course stays');
  assert.deepEqual(after.progress, saved.progress);
  assert.deepEqual(after.game, saved.game);
});

test('a backup made by 1.0.0 is accepted, and says what it holds', async () => {
  const { store } = await open(null, 'ar-EG');
  const preview = store.prepareRestore(fixture('backup.json'));
  assert.equal(preview.lang, 'ja');
  assert.equal(preview.from, 'en', 'a backup from before this version restores its English course, whatever the phone speaks');
  assert.equal(preview.speakAs, 'f');
  assert.equal(preview.cards, 43);
  assert.equal(preview.words, 2);
  assert.deepEqual(preview.leftOut, {}, 'nothing in it is unreadable');
});

test('a sync code made by 1.0.0 merges into this version', async () => {
  const { store } = await open(null, 'tr-TR');
  const payload = await decode(fixture('sync-code.txt'));
  const merged = mergeAll(store.syncData(), payload, { device: store.deviceId() });
  assert.deepEqual(Object.keys(merged.progress.ja.cards).sort(), Object.keys(saved.progress.ja.cards).sort());
  assert.deepEqual(merged.words.ja.map((w) => w.tr), ['蝶']);
  await store.applySync(merged);
  assert.deepEqual(store.getCards('tr'), saved.progress.tr.cards);
  // A code carries progress, not settings: the new learner's own pair stays.
  assert.equal(store.getSettings().from, 'tr');
  assert.equal(store.getSettings().lang, 'en');
});
