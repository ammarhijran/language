// What a sync code holds, held against the privacy policy (privacy.html, "Syncing between devices"): "your learning progress, the notes you wrote on words and the
// words and phrases you added yourself - never your own texts, your spellings for the voice, your settings, recordings or anything else about you".
// The code is made as the Sync page makes it, from a profile that has used everything, and unpacked by hand: decode() leaves out what it does not know, so it would hide just what is looked for. A new kind of data in js/store.js or js/game.js fails here:
// it belongs into the policy first (the owner's yes), or stays out of the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const local = new Map();
globalThis.localStorage = {
  getItem: (k) => (local.has(k) ? local.get(k) : null),
  setItem: (k, v) => local.set(k, String(v)),
  removeItem: (k) => local.delete(k),
  key: (i) => [...local.keys()][i] ?? null,
  get length() { return local.size; },
};
globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true };
const store = await import('../js/store.js');
const game = await import('../js/game.js');
const { encode } = await import('../js/sync.js');
const { newCard, review, GOOD } = await import('../js/srs.js');

const MINE = { title: 'MY-OWN-TITLE', body: 'MY-OWN-TEXT.', spelling: 'MY-OWN-SPELLING', note: 'A-NOTE-OF-MINE', word: 'MY-OWN-WORD', meaning: 'ITS-MEANING' };
store.updateSettings({ lang: 'tr', from: 'en', onboarded: true, dailyGoal: 10, rate: 0.6 });
store.setCard('tr', 'merhaba', review(newCard(Date.now()), GOOD, Date.now()));
store.deleteCard('tr', 'evet');
store.setFav('tr', 'merhaba', true);
store.setLastCat('tr', 'essentials');
store.logActivity('tr', { reviews: 12, correct: 12 });
store.setNote('tr', 'merhaba', MINE.note);
store.setSay('tr', 'merhaba', MINE.spelling);
store.saveOwnWord('tr', { tr: MINE.word, en: MINE.meaning });
const own = store.saveOwnText('tr', { title: MINE.title, body: MINE.body });
game.answer({ lang: 'tr', rating: GOOD, combo: 1 });
game.setPersonalGoal('tr', { words: 25 });
game.textPractised({ lang: 'tr', id: own?.id ?? 'a-text', mode: 'repeat', own: true });

store.flush();

// js/views/sync.js: encode({ device: store.deviceId(), at: Date.now(), ...store.syncData() }, ...)
const line = readFileSync(new URL('../js/views/sync.js', import.meta.url), 'utf8').match(/await encode\((\{[^}]*\})/)[1];
const code = await encode({ device: store.deviceId(), at: Date.now(), ...store.syncData() });
const [, flags, data] = code.split('.');
assert.equal(flags, 'z', 'packed, without a passphrase');
const held = JSON.parse(inflateRawSync(Buffer.from(data, 'base64url')));
const only = (object, known, where) => assert.deepEqual(Object.keys(object).filter((k) => !known.includes(k)), [], `${where}: new in the sync code, and not in the privacy policy`);

test('the Sync page puts the device’s random number, the time and the progress into a code, and nothing else', () => {
  assert.equal(line, '{ device: store.deviceId(), at: Date.now(), ...store.syncData() }', 'the page makes the code from something else now: change this test and read the policy');
  only(held, ['app', 'v', 'device', 'at', 'progress', 'game', 'words'], 'the code');
  assert.match(held.device, /^[a-z0-9]{1,8}$/, 'drawn by chance on the device, it says nothing about it or its owner');
});

test('the progress holds words, days, stars, notes and the last topic; the points hold counts', () => {
  for (const [course, p] of Object.entries(held.progress)) {
    only(p, ['cards', 'days', 'fav', 'notes', 'lastCat'], `progress of ${course}`);
    for (const card of Object.values(p.cards)) only(card, ['ease', 'interval', 'reps', 'lapses', 'due', 'added', 'last', 'deleted'], 'a word');
    for (const day of Object.values(p.days)) only(day, ['dev', 'goalMet'], 'a day');
    for (const note of Object.values(p.notes || {})) only(note, ['text', 'last', 'deleted'], 'a note');
  }
  only(held.game, ['dev', 'letters', 'unlocked', 'unseen', 'goals', 'grammar', 'texts', 'week', 'spoken', 'said', 'daily'], 'the points');
  for (const words of Object.values(held.words)) for (const word of words) only(word, ['id', 'tr', 'en', 'read', 'note', 'at', 'last', 'deleted'], 'a word of one’s own');
});

test('notes and own words are in it; own texts, spellings for the voice and settings never are', () => {
  const all = JSON.stringify(held), stored = [...local.values()].join('');
  for (const there of [MINE.note, MINE.word, MINE.meaning]) assert.ok(all.includes(there), `${there} is carried to the other device`);
  for (const never of [MINE.title, MINE.body, MINE.spelling]) {
    assert.ok(stored.includes(never), `${never} is stored on this device, so this test can find it`);
    assert.ok(!all.includes(never), `${never} must not be in a sync code`);
  }
  for (const setting of ['dailyGoal', 'onboarded', 'rate', 'theme']) assert.ok(!all.includes(`"${setting}"`), `the setting ${setting} must not be in a sync code`);
  const policy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8').replace(/<[^>]+>|\s+/g, ' ').replace(/\s+/g, ' ');
  assert.match(policy, /Sync codes contain your learning progress, the notes you wrote on words[^-]* - never your own texts, your spellings for the voice, your settings, recordings or anything else about you/);
});
