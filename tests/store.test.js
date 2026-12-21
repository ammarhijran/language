import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// A browser-like setup, installed before store.js loads: localStorage, window
// events, and a fake Capacitor bridge with the Preferences plugin (the native
// mirror of the saved data).
const local = new Map();
globalThis.localStorage = {
  getItem: (k) => (local.has(k) ? local.get(k) : null),
  setItem: (k, v) => local.set(k, String(v)),
  removeItem: (k) => local.delete(k),
  key: (i) => [...local.keys()][i] ?? null,
  get length() { return local.size; },
};
const native = new Map();
const events = [];
const handlers = {};
const appListeners = {};
let nativeSets = 0;
globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
globalThis.window = {
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    PluginHeaders: [{ name: 'Preferences' }, { name: 'App' }, { name: 'Filesystem' }],
    addListener: (name, event, fn) => { appListeners[`${name}.${event}`] = fn; return { remove() {} }; },
    nativePromise: async (name, method, { key, value } = {}) => {
      if (name === 'Filesystem' && method === 'readdir') return { files: [] };
      if (method === 'set') { nativeSets++; native.set(key, value); }
      if (method === 'get') return { value: native.get(key) ?? null };
      if (method === 'remove') native.delete(key);
      return {};
    },
  },
  dispatchEvent: (e) => { events.push(e); (handlers[e.type] || []).forEach((f) => f(e)); },
  addEventListener: (t, f) => (handlers[t] ||= []).push(f),
};

const T = new Date(2026, 10, 18, 12).getTime();
const today = () => new Date();

// An old-format state (flat day tallies, no goalMet flags) saved by the previous build.
local.set('lisan:device', 'mine1');
const todayKey = (() => { const d = today(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
local.set('lisan:v1', JSON.stringify({
  settings: { onboarded: true, dailyGoal: 20, rate: '0.8' },
  progress: { tr: { cards: { merhaba: { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T }, selam: null }, days: { [todayKey]: { reviews: 21, learned: 0, practiced: 0, correct: 20 }, '2026-11-01': { reviews: 3 } } } },
  game: {},
}));

const store = await import('../js/store.js');
await store.init();
const { OLD_DEV } = await import('../js/sync.js');
const goalEvents = () => events.filter((e) => e.type === 'lisan:goal-reached').length;

// What the app sees right after loading the old data (checked before any test resets it).
const loaded = {
  rate: store.getSettings().rate,
  cards: Object.keys(store.getCards('tr')),
  today: JSON.parse(JSON.stringify(store.getDays('tr')[todayKey])),
  older: JSON.parse(JSON.stringify(store.getDays('tr')['2026-11-01'])),
  total: store.dayTotal(store.getDay('tr')),
};
store.logActivity('tr', { reviews: 1 });
loaded.goalEventsAfterNextExercise = goalEvents();

test('old saved data is checked and converted on load', () => {
  assert.equal(loaded.rate, 0.8, 'a numeric string is read as a number');
  assert.deepEqual(loaded.cards, ['merhaba'], 'the null card is dropped');
  assert.deepEqual(loaded.today.dev, { [OLD_DEV]: { reviews: 21, learned: 0, practiced: 0, correct: 20 } }, 'flat tallies go into the shared old slot');
  assert.equal(loaded.today.reviews, undefined);
  assert.equal(loaded.today.goalMet, true, 'the old build already paid today’s goal (21 ≥ 20)');
  assert.deepEqual(loaded.older, { dev: { [OLD_DEV]: { reviews: 3 } } });
  assert.equal(loaded.total, 21);
  assert.equal(loaded.goalEventsAfterNextExercise, 0, 'so the next exercise doesn’t pay it a second time');
});

beforeEach(() => {
  store._resetAll();
  events.length = 0;
});

test('day tallies are kept per device and summed when read', () => {
  store.logActivity('tr', { reviews: 2, correct: 1 });
  store.logActivity('tr', { learned: 3 });
  const raw = store.getDays('tr')[store.dayKey()];
  assert.deepEqual(raw.dev[store.deviceId()], { reviews: 2, learned: 3, practiced: 0, correct: 1 });
  raw.dev.other = { reviews: 10, practiced: 1, correct: 9 }; // synced from another device
  assert.deepEqual(store.getDay('tr'), { reviews: 12, learned: 3, practiced: 1, correct: 10, repaired: false, goalMet: false });
  assert.equal(store.dayTotal(store.getDay('tr')), 16);
  assert.equal(store.dayTotal(raw), 16, 'raw days can be summed too');
  assert.equal(store.isActive(raw), true);
  assert.equal(store.streak('tr'), 1);
});

test('daily goal: paid once a day, even when the goal is raised again', () => {
  store.updateSettings({ dailyGoal: 10 });
  for (let i = 0; i < 10; i++) store.logActivity('tr', { reviews: 1 });
  assert.equal(goalEvents(), 1);
  assert.equal(store.getDay('tr').goalMet, true);
  store.updateSettings({ dailyGoal: 20 });
  for (let i = 0; i < 50; i++) store.logActivity('tr', { reviews: 1 });
  store.updateSettings({ dailyGoal: 40 });
  assert.equal(goalEvents(), 1, 'crossing a raised goal on the same day pays nothing more');
});

test('daily goal: lowering it below today’s total credits today, once', () => {
  store.updateSettings({ dailyGoal: 20 });
  for (let i = 0; i < 15; i++) store.logActivity('tr', { reviews: 1 });
  assert.equal(goalEvents(), 0);
  store.updateSettings({ dailyGoal: 10 });
  assert.equal(goalEvents(), 1);
  assert.equal(events.find((e) => e.type === 'lisan:goal-reached').detail.lang, 'tr');
  store.updateSettings({ dailyGoal: 20 });
  store.updateSettings({ dailyGoal: 10 });
  store.logActivity('tr', { reviews: 1 });
  assert.equal(goalEvents(), 1);
  store.updateSettings({ lessonSize: 7 });
  assert.equal(goalEvents(), 1, 'other settings never re-check');
});

test('daily goal: met by two devices together after a sync', () => {
  store.updateSettings({ dailyGoal: 20 });
  for (let i = 0; i < 15; i++) store.logActivity('tr', { reviews: 1 });
  const { progress, game } = JSON.parse(JSON.stringify(store.syncData()));
  progress.tr.days[store.dayKey()].dev.otherDevice = { reviews: 15, learned: 0, practiced: 0, correct: 15 };
  store.applySync({ progress, game });
  assert.equal(store.dayTotal(store.getDay('tr')), 30);
  assert.equal(goalEvents(), 1);
  store.applySync(JSON.parse(JSON.stringify(store.syncData())));
  assert.equal(goalEvents(), 1, 'and only once');
});

test('unmarking a word keeps a tombstone that every reader skips', () => {
  store.setCard('tr', 'kedi', { ease: 2.5, interval: 30, reps: 3, lapses: 0, due: T, added: T, last: T, known: true });
  assert.ok(store.getCard('tr', 'kedi'));
  assert.equal(store.hasAnyProgress(), true);
  store.deleteCard('tr', 'kedi');
  assert.equal(store.getCard('tr', 'kedi'), undefined);
  assert.deepEqual(store.getCards('tr'), {});
  assert.equal(store.hasAnyProgress(), false);
  const raw = store.syncData().progress.tr.cards.kedi;
  assert.equal(raw.deleted, true);
  assert.ok(raw.last > T, 'stamped newer than the card it removes');
  assert.equal(store.getCard('tr', 'constructor'), undefined, 'inherited properties are not cards');
});

test('own spellings for the voice: kept per language on this device, in backups but not in sync data', () => {
  assert.deepEqual(store.getSay('ja'), {});
  assert.equal(store.setSay('ja', '今日', '  きょう \n'), 'きょう');
  assert.equal(store.setSay('ja', '明日', 'あした'), 'あした');
  assert.equal(store.setSay('uk', 'молоко', 'молоко\u0301'), 'молоко\u0301');
  assert.deepEqual(store.getSay('ja'), { 今日: 'きょう', 明日: 'あした' });
  store.getSay('ja').今日 = 'changed'; // a copy: changing it changes nothing
  assert.equal(store.getSay('ja').今日, 'きょう');
  assert.equal(store.setSay('ja', '明日', '   '), '', 'an empty text removes it');
  assert.deepEqual(store.getSay('ja'), { 今日: 'きょう' });
  assert.equal(store.setSay('ja', 'x', 'y'.repeat(500)).length, store.SAY_MAX);
  // nothing odd gets in
  for (const [lang, id] of [['constructor', 'a'], ['ja', '__proto__'], ['ja', ''], ['ja', 'i'.repeat(301)], ['JA', 'a'], ['ja', 5]]) {
    assert.equal(store.setSay(lang, id, 'text'), '', `${lang}/${id}`);
  }
  assert.deepEqual(store.getSay('constructor'), {});
  // a sync code carries progress and own words, not these
  assert.equal(JSON.stringify(store.syncData()).includes('きょう'), false);
  // resetting a language's progress leaves them (they are about the voice, not about learning)
  store.resetProgress('ja');
  assert.equal(store.getSay('ja').今日, 'きょう');
  // a backup file has them, and brings them back - checked on the way in
  const backup = JSON.parse(store.exportData());
  assert.equal(backup.say.ja.今日, 'きょう');
  backup.say.ja.bad = { not: 'a string' };
  backup.say.ja.empty = '   ';
  backup.say.zz9 = { a: 'b' };
  backup.say.tr = 'nope';
  store.setSay('ja', '今日', '');
  store.importData(JSON.stringify(backup));
  assert.deepEqual(Object.keys(store.getSay('ja')).sort(), ['x', '今日']);
  assert.deepEqual(store.getSay('uk'), { молоко: 'молоко\u0301' });
  assert.deepEqual(store.getSay('tr'), {});
  // a backup from before the feature
  delete backup.say;
  store.importData(JSON.stringify(backup));
  assert.deepEqual(store.getSay('ja'), {});
});

test('skills: the last answers of each kind, per language, on this device', () => {
  assert.deepEqual(store.getSkills('tr'), {});
  for (let i = 0; i < 10; i++) store.logSkill('tr', 'listening', i % 2 === 0);
  store.logSkill('tr', 'spelling', false);
  store.logSkill('uk', 'listening', true);
  assert.deepEqual(store.getSkills('tr'), { listening: { right: 5, total: 10 }, spelling: { right: 0, total: 1 } });
  assert.deepEqual(store.getSkills('uk'), { listening: { right: 1, total: 1 } });
  // a window: older answers fall out
  for (let i = 0; i < store.SKILL_WINDOW; i++) store.logSkill('tr', 'listening', true);
  assert.deepEqual(store.getSkills('tr').listening, { right: store.SKILL_WINDOW, total: store.SKILL_WINDOW });
  // nothing odd gets in
  for (const [lang, id] of [['constructor', 'listening'], ['tr', '__proto__'], ['tr', 'constructor1'], ['tr', ''], ['tr', 'UP'], ['tr', 7]]) store.logSkill(lang, id, true);
  assert.deepEqual(Object.keys(store.getSkills('tr')).sort(), ['listening', 'spelling']);
  assert.deepEqual(store.getSkills('constructor'), {});
  // not in sync data; in backups, checked on the way in
  assert.equal('skills' in store.syncData(), false);
  const backup = JSON.parse(store.exportData());
  assert.equal(backup.skills.tr.spelling, '0');
  backup.skills.tr.recall = '1'.repeat(100);
  backup.skills.tr.reading = '10x1';
  backup.skills.tr.speaking = 11;
  backup.skills.ja = 'nope';
  store.importData(JSON.stringify(backup));
  assert.deepEqual(store.getSkills('tr').recall, { right: store.SKILL_WINDOW, total: store.SKILL_WINDOW });
  assert.deepEqual(Object.keys(store.getSkills('tr')).sort(), ['listening', 'recall', 'spelling']);
  assert.deepEqual(store.getSkills('ja'), {});
  // resetting a language's progress clears its skills, and only its own
  store.resetProgress('tr');
  assert.deepEqual(store.getSkills('tr'), {});
  assert.deepEqual(store.getSkills('uk'), { listening: { right: 1, total: 1 } });
});

test('reset progress remembers when it happened', () => {
  store.setCard('tr', 'kedi', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  const before = Date.now();
  store.resetProgress('tr');
  assert.deepEqual(store.getCards('tr'), {});
  assert.ok(store.syncData().progress.tr.resetAt >= before);
});

test('reset progress can’t earn today’s daily goal a second time', () => {
  store.updateSettings({ dailyGoal: 10 });
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) store.logActivity('ja', { reviews: 1 });
    store.resetProgress('ja');
  }
  assert.equal(goalEvents(), 1);
  assert.equal(store.dayTotal(store.getDay('ja')), 0, 'today’s work is cleared');
  assert.equal(store.isActive(store.getDays('ja')[store.dayKey()]), false, 'and no longer counts for the streak');
});

test('import: old backups are converted, malformed values never reach the app', () => {
  store.importData(JSON.stringify({
    app: 'lisan', version: 1,
    settings: { rate: '0.9', dailyGoal: 1e9, lessonSize: 'many', gameOn: 'yes', voices: { tr: 'Yelda', ja: 5 }, extra: 'kept', obj: { a: 1 } },
    progress: { tr: { cards: { a: null, b: 'x', c: { ease: 2.5, interval: 1, reps: 1, due: Infinity }, ok: { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T } }, days: { [store.dayKey()]: { reviews: 25 }, nonsense: { reviews: 1 } } }, ja: null },
    game: { dev: { x: { xp: 1e300, c: { answers: -4, lessons: 3 } } }, xp: 120, c: { answers: 7 }, goals: { tr: null }, week: { key: '2026-11-16', picks: ['nope'], p: { xp: 5 }, done: {}, goalDays: [] } },
  }));
  const s = store.getSettings();
  assert.equal(s.rate, 0.9);
  assert.equal(s.dailyGoal, 500, 'clamped');
  assert.equal(s.lessonSize, 5, 'wrong type → default');
  assert.equal(s.gameOn, true);
  assert.deepEqual(s.voices, { tr: 'Yelda' });
  assert.equal(s.extra, 'kept');
  assert.equal(s.obj, undefined);
  assert.deepEqual(Object.keys(store.getCards('tr')), ['ok']);
  assert.deepEqual(Object.keys(store.getDays('tr')), [store.dayKey()]);
  assert.deepEqual(store.getDays('tr')[store.dayKey()].dev, { [OLD_DEV]: { reviews: 25 } });
  assert.equal(store.syncData().progress.ja, undefined);
  const g = store.getGame();
  assert.equal(g.dev.x.xp, 1e9, 'XP clamped');
  assert.deepEqual(g.dev.x.c, { lessons: 3 });
  assert.equal(g.dev[store.deviceId()].xp, 120, 'pre-per-device XP belongs to this device');
  assert.deepEqual(g.goals, {});
  assert.deepEqual(g.week.p, { [store.deviceId()]: { xp: 5 } });
  assert.throws(() => store.importData('{"app":"lisan","progress":null}'), /not a Verbuzo backup/);
  assert.throws(() => store.importData('not json'), /not a Verbuzo backup/);
});

test('import: a backup made by the previous build', () => {
  // exportData() output of the previous build (flat day tallies, goal removed as null)
  const backup = {
    app: 'lisan', version: 1, exported: '2026-11-11T10:00:00.000Z',
    settings: { lang: 'uk', rate: 1, voiceURI: '', lessonSize: 8, sessionSize: 25, autoplay: false, dailyGoal: 40, onboarded: true, gameOn: true, voices: { uk: 'v' } },
    progress: { uk: { cards: { 'привіт': { ease: 2.5, interval: 3, reps: 2, lapses: 0, due: T, added: T - 1e8, last: T } }, days: { '2026-11-10': { reviews: 41, learned: 2, practiced: 0, correct: 40 } } } },
    game: { dev: { old: { xp: 900, xpBy: { uk: 900 }, c: { answers: 41 } } }, letters: { uk: ['а'] }, unlocked: { 'first-lesson': T }, unseen: ['first-lesson'], goals: { uk: { words: 50, by: null, set: T, doneAt: null }, tr: null }, spoken: { day: '2026-11-10', ids: ['uk:привіт'] }, grammar: {}, week: { key: '2026-11-09', picks: ['xp', 'ear', 'learn'], p: { old: { xp: 900 } }, done: {}, goalDays: ['2026-11-10'] } },
  };
  store.importData(JSON.stringify(backup));
  assert.equal(store.getSettings().lang, 'uk');
  assert.equal(store.getSettings().autoplay, false);
  assert.deepEqual(Object.keys(store.getCards('uk')), ['привіт']);
  assert.deepEqual(store.getDay('uk', new Date(2026, 10, 10)), { reviews: 41, learned: 2, practiced: 0, correct: 40, repaired: false, goalMet: true });
  const g = store.getGame();
  assert.equal(g.dev.old.xp, 900);
  assert.deepEqual(g.unlocked, { 'first-lesson': T });
  assert.deepEqual(g.goals, { uk: { words: 50, by: null, set: T, doneAt: null } });
  assert.deepEqual(g.spoken, { day: '2026-11-10', ids: ['uk:привіт'], best: {} });
  // and it exports again in the current format
  const again = JSON.parse(store.exportData());
  assert.deepEqual(again.progress.uk.days['2026-11-10'].dev, { [OLD_DEV]: { reviews: 41, learned: 2, practiced: 0, correct: 40 } });
});

test('delete all my data: every language, game, settings, device id, sync log and the native mirror', async () => {
  store.updateSettings({ dailyGoal: 40, onboarded: true });
  store.setCard('tr', 'kedi', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  store.setCard('ja', '水', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  store.getGame().dev = { x: { xp: 5, xpBy: {}, c: {} } };
  store.persist();
  store.syncLog({ kind: 'sent' });
  store.deviceId();
  await new Promise((r) => setTimeout(r, 0)); // let the native mirror catch up
  assert.ok(native.get('lisan:v1'));
  assert.ok(local.get('lisan:v1') && local.get('lisan:device') && local.get('lisan:synclog'));
  local.set('lisan:other', '1');

  await store.deleteAllData();
  for (const k of ['lisan:v1', 'lisan:device', 'lisan:synclog', 'lisan:other']) assert.equal(local.has(k), false, k);
  assert.equal(native.has('lisan:v1'), false);
  assert.equal(store.hasAnyProgress(), false);
  assert.equal(store.getSettings().onboarded, false);
  assert.equal(store.getSettings().dailyGoal, 20);
  assert.deepEqual(store.getGame(), {});
  // Nothing is written back before the app reloads.
  store.persist();
  store.logActivity('tr', { reviews: 1 });
  store.syncLog({ kind: 'sent' });
  store.deviceId();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(local.size, 0);
  assert.equal(native.size, 0);
});

test('native mirror: restores the WebView copy when it was cleared', async () => {
  store.setCard('tr', 'kedi', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  await new Promise((r) => setTimeout(r, 0));
  local.delete('lisan:v1');
  store._resetAll();
  await store.init();
  assert.ok(store.getCard('tr', 'kedi'));
});

test('native mirror: written at most every 10 s while the app is used, and when it is left', async () => {
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  nativeSets = 0;
  store.setCard('tr', 'a', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  await tick();
  assert.equal(nativeSets, 1, 'the first change goes across straight away');
  store.setCard('tr', 'b', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  await tick(350);
  assert.ok(JSON.parse(local.get('lisan:v1')).progress.tr.cards.b, 'localStorage has it');
  assert.equal(nativeSets, 1, 'the native copy waits');
  appListeners['App.pause']();
  assert.equal(nativeSets, 2, 'the app going to the background writes it');
  assert.ok(JSON.parse(native.get('lisan:v1')).progress.tr.cards.b);
  store.setCard('tr', 'c', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
  handlers.pagehide.forEach((f) => f());
  await tick(); // This snapshot waits for the pause write to finish.
  assert.equal(nativeSets, 3, 'so does closing the page');
  assert.ok(JSON.parse(local.get('lisan:v1')).progress.tr.cards.c);
});

test('native mirror: when the WebView can’t store anything, the mirror keeps the progress', async () => {
  const set = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
  try {
    store.setCard('tr', 'kedi', { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T });
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(JSON.parse(native.get('lisan:v1')).progress.tr.cards.kedi);
    assert.equal(store.storageProblem(), null, 'nothing to warn about: it is saved natively');
  } finally {
    globalThis.localStorage.setItem = set;
  }
  // Next launch: the WebView copy is gone, the mirror brings it back.
  local.delete('lisan:v1');
  store._resetAll();
  await store.init();
  assert.ok(store.getCard('tr', 'kedi'));
});

test('native mirror: when the WebView storage fills up, the next launch gets the newest progress, not its outdated copy', async () => {
  const card = { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: T, added: T, last: T };
  store.setCard('tr', 'before', card);
  store.flush();
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(JSON.parse(local.get('lisan:v1')).progress.tr.cards.before, 'an older copy is in the WebView');
  const set = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => {
    if (k === 'lisan:v1') throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    return set(k, v);
  };
  try {
    store.setCard('tr', 'after', card);
    store.flush();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(JSON.parse(native.get('lisan:v1')).progress.tr.cards.after, 'the mirror has it');
  } finally {
    globalThis.localStorage.setItem = set;
  }
  // Next launch: init() checks the WebView and its mirror.
  store._resetAll();
  await store.init();
  assert.ok(store.getCard('tr', 'after'), 'the outdated WebView copy did not win');
  assert.ok(store.getCard('tr', 'before'));
});

test('violet is the default colour; settings saved under an older default move to it, picks made since stay', () => {
  const load = (settings) => { store.importData(JSON.stringify({ settings, progress: {} })); return store.getSettings(); };
  assert.equal(load({}).accent, 'violet');
  assert.equal(load({ accent: 'indigo' }).accent, 'violet', 'the first default (or an old pick, which looks the same)');
  assert.equal(load({ accent: 'tea', colours: 2 }).accent, 'violet', 'the Tea default of 26 November');
  assert.equal(load({ accent: 'indigo', colours: 2 }).accent, 'indigo', 'indigo picked in the Tea days stays');
  assert.equal(load({ accent: 'teal' }).accent, 'teal', 'another colour is kept');
  assert.equal(load({ accent: 'custom', accentHue: 40 }).accent, 'custom');
  const now = load({ accent: 'tea', colours: 3 });
  assert.equal(now.accent, 'tea', 'Tea picked since the change is kept');
  assert.equal(now.colours, 3);
});

test('speech speeds follow the course, retain the old default and survive a backup', () => {
  store.updateSettings({ rate: 0.8 });
  store.setSpeechRate('tr', 1.05);
  store.setSpeechRate('ja', 0.65);
  const backup = JSON.parse(store.exportData());
  backup.settings.rates.ar = 30;
  backup.settings.rates.uk = 'fast';
  backup.settings.rates.en = 1;
  store.importData(JSON.stringify(backup));
  assert.deepEqual(store.getSettings().rates, { tr: 1.05, ja: 0.65 });
  assert.equal(store.speechRate('tr'), 1.05);
  assert.equal(store.speechRate('ja'), 0.65);
  assert.equal(store.speechRate('ar'), 0.8);
  assert.equal(store.speechRate('uk'), 0.8);
});

test('a rejected mirror erase blocks recovery of stale progress until retry', async t => {
  store.setFav('tr', 'merhaba', true);
  store.flush();
  const original = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = original; });
  window.Capacitor.nativePromise = async (...args) => {
    if (['set', 'remove'].includes(args[1])) throw new Error('storage locked');
    return original(...args);
  };
  await assert.rejects(store.deleteAllData(), /retry/);
  assert.ok(native.get('lisan:v1').includes('merhaba'), 'mirror still contains the original');
  store._resetAll();
  await store.init();
  assert.equal(store.erasurePending(), true);
  assert.doesNotMatch(JSON.stringify(store.syncData()), /merhaba/);
  window.Capacitor.nativePromise = original;
  await store.deleteAllData();
  assert.equal(local.has('lisan:v1'), false);
  assert.equal(native.has('lisan:v1'), false);
});

test('an interrupted erase also survives WebView eviction and a failed local removal', async t => {
  const original = window.Capacitor.nativePromise;
  const remove = localStorage.removeItem;
  t.after(() => { window.Capacitor.nativePromise = original; localStorage.removeItem = remove; });
  store.updateSettings({ lang: 'uk' });
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'remove') throw new Error('temporary failure');
    return original(...args);
  };
  await assert.rejects(store.deleteAllData(), /retry/);
  local.clear();
  store._resetAll();
  await store.init();
  assert.equal(store.erasurePending(), true);
  assert.equal(store.getSettings().lang, 'tr');
  window.Capacitor.nativePromise = original;
  localStorage.removeItem = () => { throw new Error('blocked'); };
  await assert.rejects(store.deleteAllData(), /retry/);
  localStorage.removeItem = remove;
  await store.deleteAllData();
  assert.equal(local.size, 0);
  assert.equal(native.size, 0);
});

test('an in-flight write cannot revive the mirror after erasure', async t => {
  const original = window.Capacitor.nativePromise;
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  t.after(() => { window.Capacitor.nativePromise = original; });
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'set') await pending;
    return original(...args);
  };
  store.updateSettings({ lang: 'uk' });
  store.flush();
  const deleting = store.deleteAllData();
  release();
  await deleting;
  assert.equal(native.size, 0);
  assert.equal(local.size, 0);
});

function fullWebView(t) {
  local.clear();
  native.clear();
  store.updateSettings({ lang: 'ar' });
  store.setFav('tr', 'merhaba', true);
  store.flush();
  const set = localStorage.setItem;
  const bridge = window.Capacitor.nativePromise;
  const remove = localStorage.removeItem;
  t.after(() => {
    localStorage.setItem = set;
    localStorage.removeItem = remove;
    window.Capacitor.nativePromise = bridge;
  });
  localStorage.setItem = (key, value) => {
    if (key === 'lisan:v1') throw new DOMException('No space', 'QuotaExceededError');
    return set(key, value);
  };
  const incoming = { progress: { tr: { fav: { merhaba: { last: 100 }, selam: { last: 101 } } } }, game: {} };
  return () => store.applySync(incoming, { requireSave: true });
}

const settled = () => new Promise(resolve => setImmediate(resolve));

test('ordinary quota fallback keeps the old copy until a readback succeeds, then retries on pause', async t => {
  fullWebView(t);
  const original = local.get('lisan:v1');
  const bridge = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = async (...args) => args[1] === 'set' ? {} : bridge(...args);
  store.setFav('tr', 'gece', true);
  store.flush();
  await settled();
  assert.equal(local.get('lisan:v1'), original);
  assert.equal(store.storageProblem(), 'full');
  assert.equal(store.isFav('tr', 'gece'), true);
  window.Capacitor.nativePromise = bridge;
  appListeners['App.pause']();
  await settled();
  assert.equal(store.storageProblem(), null);
  assert.equal(local.has('lisan:v1'), false);
  const launched = await import('../js/store.js?ordinary-quota');
  await launched.init();
  assert.deepEqual(launched.getFavs('tr').sort(), ['gece', 'merhaba']);
});

test('ordinary quota fallback reports a stale WebView copy even if removeItem silently fails', async t => {
  fullWebView(t);
  const remove = localStorage.removeItem;
  localStorage.removeItem = () => {};
  store.setFav('tr', 'gece', true);
  store.flush();
  await settled();
  assert.equal(store.storageProblem(), 'full');
  assert.match(native.get('lisan:v1'), /gece/);
  localStorage.removeItem = remove;
  store.flush();
  await settled();
  assert.equal(store.saveOk(), true);
  assert.equal(local.has('lisan:v1'), false);
});

test('a delayed ordinary mirror cannot replace a newer snapshot after WebView eviction', async t => {
  local.clear();
  native.clear();
  const bridge = window.Capacitor.nativePromise;
  const pause = Promise.withResolvers();
  let first = true;
  t.after(() => { window.Capacitor.nativePromise = bridge; pause.resolve(); });
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'set' && first) {
      first = false;
      await pause.promise;
    }
    return bridge(...args);
  };
  store.setFav('tr', 'merhaba', true);
  store.flush();
  store.setFav('tr', 'gece', true);
  store.flush();
  store.setFav('tr', 'selam', true);
  store.flush();
  pause.resolve();
  await settled();
  assert.equal(native.get('lisan:v1'), local.get('lisan:v1'));
  local.delete('lisan:v1');
  const launched = await import('../js/store.js?ordered-ordinary');
  await launched.init();
  assert.deepEqual(launched.getFavs('tr').sort(), ['gece', 'merhaba', 'selam']);
});

test('rejected mirror writes retry on a later flush without another edit', async t => {
  const bridge = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = bridge; });
  window.Capacitor.nativePromise = async () => { throw new Error('interrupted'); };
  store.setFav('tr', 'gece', true);
  store.flush();
  await settled();
  assert.equal(store.saveOk(), true, 'the local snapshot is current');
  window.Capacitor.nativePromise = bridge;
  store.flush();
  await settled();
  assert.equal(native.get('lisan:v1'), local.get('lisan:v1'));
});

test('a late failed fallback cannot mark a successful local replacement unsaved', async t => {
  const set = localStorage.setItem;
  fullWebView(t);
  const pause = Promise.withResolvers();
  const bridge = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'set' && args[2].value.includes('gece')) {
      await pause.promise;
      throw new Error('rejected');
    }
    return bridge(...args);
  };
  store.setFav('tr', 'gece', true);
  store.flush();
  await settled();
  localStorage.setItem = set;
  const backup = store.prepareRestore(JSON.stringify({ app: 'lisan', version: 1, settings: { lang: 'ja' }, progress: {} }));
  backup.restore();
  pause.resolve();
  await settled();
  assert.equal(store.saveOk(), true);
  assert.equal(native.get('lisan:v1'), local.get('lisan:v1'));
  assert.equal(JSON.parse(native.get('lisan:v1')).settings.lang, 'ja');
});

test('a confirmed merge under WebView quota survives cold launch from Preferences', async t => {
  const merge = fullWebView(t);
  await merge();
  assert.equal(store.isFav('tr', 'selam'), true);
  assert.equal(local.has('lisan:v1'), false);
  const launched = await import('../js/store.js?cold-quota');
  await launched.init();
  assert.deepEqual(launched.getFavs('tr'), ['selam', 'merhaba']);
  assert.equal(launched.getSettings().lang, 'ar');
  await launched.deleteAllData();
  assert.equal(native.size, 0);
  assert.equal(local.size, 0);
});

test('a false native success cannot replace the previous snapshot or the active course', async t => {
  const merge = fullWebView(t);
  const bridge = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'set' && args[2].value.includes('selam')) return {};
    return bridge(...args);
  };
  await assert.rejects(merge(), /unchanged/);
  assert.deepEqual(store.getFavs('tr'), ['merhaba']);
  assert.equal(local.get('lisan:v1'), native.get('lisan:v1'));
});

test('a quota merge rolls back if the old WebView snapshot cannot be retired', async t => {
  const merge = fullWebView(t);
  localStorage.removeItem = () => {};
  await assert.rejects(merge(), /unchanged/);
  assert.equal(local.get('lisan:v1'), native.get('lisan:v1'));
  assert.deepEqual(store.getFavs('tr'), ['merhaba']);
});

function pauseMerge() {
  const bridge = window.Capacitor.nativePromise;
  const started = Promise.withResolvers();
  const pause = Promise.withResolvers();
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'set' && args[2].value.includes('selam')) {
      started.resolve();
      await pause.promise;
    }
    return bridge(...args);
  };
  return { started: started.promise, resume: pause.resolve };
}

test('an edit while a quota merge is pending survives a pause and fresh launch', async t => {
  const merge = fullWebView(t);
  const pause = pauseMerge();
  const pending = merge();
  await pause.started;
  assert.throws(merge, /current merge/);
  store.setFav('tr', 'gece', true);
  store.flush();
  pause.resume();
  await assert.rejects(pending, /progress changed/);
  assert.equal(local.has('lisan:v1'), false);
  const launched = await import('../js/store.js?cold-edit');
  await launched.init();
  assert.deepEqual(launched.getFavs('tr').sort(), ['gece', 'merhaba']);
});

test('an erase waits for a pending quota merge and leaves neither copy behind', async t => {
  const merge = fullWebView(t);
  const pause = pauseMerge();
  const pending = merge();
  await pause.started;
  const deleting = store.deleteAllData();
  pause.resume();
  await assert.rejects(pending, /progress changed/);
  await deleting;
  assert.equal(native.size, 0);
  assert.equal(local.size, 0);
  assert.equal(store.erasurePending(), true);
});

test('a native error after writing a merge restores progress even without a WebView copy', async t => {
  const merge = fullWebView(t);
  local.delete('lisan:v1');
  const bridge = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = async (...args) => {
    const result = await bridge(...args);
    if (args[1] === 'set' && args[2].value.includes('selam')) throw new Error('response lost');
    return result;
  };
  await assert.rejects(merge(), /unchanged/);
  const launched = await import('../js/store.js?cold-rollback');
  await launched.init();
  assert.deepEqual(launched.getFavs('tr'), ['merhaba']);
});

test('a failed rollback warns the learner and preserves the existing WebView and active progress', async t => {
  const merge = fullWebView(t);
  const original = local.get('lisan:v1');
  window.Capacitor.nativePromise = async () => { throw new Error('locked'); };
  await assert.rejects(merge(), /Export your current progress/);
  assert.equal(store.saveOk(), false);
  assert.equal(local.get('lisan:v1'), original);
  assert.deepEqual(store.getFavs('tr'), ['merhaba']);
});

test('startup restores a damaged WebView snapshot from Preferences, keeping valid local data first', async () => {
  const key = 'lisan:v1';
  const backup = JSON.stringify({ settings: { lang: 'ar' }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
  native.set(key, backup);
  for (const [i, raw] of ['{broken', 'null', '{"progress":[]}'].entries()) {
    local.set(key, raw);
    const launched = await import(`../js/store.js?corrupt-local-${i}`);
    await launched.init();
    assert.equal(launched.getSettings().lang, 'ar');
    assert.ok(launched.isFav('tr', 'merhaba'));
    assert.equal(local.get(key), backup);
  }
  local.set(key, JSON.stringify({ settings: { lang: 'ja' }, progress: {} }));
  const latest = await import('../js/store.js?local-first');
  await latest.init();
  assert.equal(latest.getSettings().lang, 'ja');
  assert.deepEqual(latest.getFavs('tr'), []);
});

test('startup never copies malformed native data to an empty WebView', async () => {
  local.clear();
  native.set('lisan:v1', '{broken');
  const launched = await import('../js/store.js?corrupt-native');
  await launched.init();
  assert.equal(local.has('lisan:v1'), false);
  assert.equal(native.get('lisan:v1'), '{broken');
});

test('a failed read of the only copy is retried before the learner can start over', async t => {
  local.clear();
  const backup = JSON.stringify({ settings: { lang: 'ar' }, progress: {} });
  native.set('lisan:v1', backup);
  const bridge = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = bridge; });
  window.Capacitor.nativePromise = async () => { throw new Error('locked'); };
  const launched = await import('../js/store.js?unreadable-native');
  assert.equal(await launched.init(), false);
  launched.flush();
  assert.equal(native.get('lisan:v1'), backup);
  window.Capacitor.nativePromise = bridge;
  assert.equal(await launched.init(), true);
  assert.equal(launched.getSettings().lang, 'ar');
});

for (const locked of ['Preferences', 'WebView']) {
  test(`a failed ${locked} read cannot revive the other copy during an interrupted erase`, async t => {
    const key = 'lisan:v1';
    const marker = '{"erasing":true}';
    const stale = JSON.stringify({ settings: { onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
    const webValue = locked === 'WebView' ? marker : stale;
    const nativeValue = locked === 'Preferences' ? marker : stale;
    local.clear();
    local.set(key, webValue);
    native.set(key, nativeValue);
    if (locked === 'WebView') {
      t.mock.method(localStorage, 'getItem', () => { throw new Error('locked'); });
    } else {
      t.mock.method(window.Capacitor, 'nativePromise', async () => { throw new Error('locked'); });
    }
    const launched = await import(`../js/store.js?locked-erase-${locked}`);
    assert.equal(await launched.init(), false);
    launched.flush();
    assert.equal(launched.getSettings().onboarded, false);
    assert.equal(launched.isFav('tr', 'merhaba'), false);
    assert.deepEqual([...local], [[key, webValue]], 'No profile write or device id during recovery');
    assert.equal(native.get(key), nativeValue);
    t.mock.restoreAll();
    assert.equal(await launched.init(), true);
    assert.equal(launched.erasurePending(), true);
    assert.equal(launched.isFav('tr', 'merhaba'), false);
    await launched.deleteAllData();
    assert.equal(local.has(key) || native.has(key), false);
  });
}

test('retry checks both stores again and keeps newer WebView progress', async t => {
  const key = 'lisan:v1';
  const newest = JSON.stringify({ settings: { lang: 'ja' }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
  local.set(key, newest);
  native.set(key, JSON.stringify({ settings: { lang: 'ar' }, progress: {} }));
  t.mock.method(localStorage, 'getItem', () => { throw new Error('locked'); });
  const launched = await import('../js/store.js?locked-newer-local');
  assert.equal(await launched.init(), false);
  t.mock.restoreAll();
  assert.equal(await launched.init(), true);
  assert.equal(launched.getSettings().lang, 'ja');
  assert.equal(launched.isFav('tr', 'merhaba'), true);
  assert.equal(local.get(key), newest);
  assert.equal(launched.storageProblem(), null);
});

test('an incomplete Preferences reply is not confirmation of an empty mirror', async t => {
  const key = 'lisan:v1';
  const latest = JSON.stringify({ settings: { lang: 'ja' }, progress: {} });
  local.set(key, latest);
  native.delete(key);
  const bridge = window.Capacitor.nativePromise;
  t.mock.method(window.Capacitor, 'nativePromise', async (...args) => args[1] === 'get' ? {} : bridge(...args));
  const launched = await import('../js/store.js?incomplete-read');
  assert.equal(await launched.init(), false);
  launched.flush();
  assert.equal(native.has(key), false);
  t.mock.restoreAll();
  assert.equal(await launched.init(), true);
  assert.equal(JSON.parse(native.get(key)).settings.lang, 'ja');
});

// Review finding (December 2026): an erase that could neither mark nor clear
// the WebView copy leaves the marker only in Preferences. While that store
// cannot be read, the older lessons must not open.
test('an unreadable Preferences store with an erase marker keeps old WebView lessons closed', async t => {
  local.clear();
  local.set('lisan:v1', JSON.stringify({ settings: { lang: 'uk' }, progress: { tr: { fav: { merhaba: { last: 1 } } } } }));
  native.set('lisan:v1', '{"erasing":true}');
  const bridge = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = bridge; });
  window.Capacitor.nativePromise = async () => { throw new Error('locked'); };
  const launched = await import('../js/store.js?erase-marker-unreadable');
  assert.equal(await launched.init(), false);
  launched.flush();
  await settled();
  assert.equal(JSON.parse(local.get('lisan:v1')).settings.lang, 'uk', 'the WebView copy is not rewritten while the read is retried');
  assert.equal(native.get('lisan:v1'), '{"erasing":true}');
  window.Capacitor.nativePromise = bridge;
  assert.equal(await launched.init(), true);
  assert.equal(launched.erasurePending(), true);
  assert.equal(launched.getSettings().lang, 'tr');
});

test('a Preferences answer without a value is a failed read, not an empty mirror', async t => {
  for (const [name, webCopy] of [['with-web', true], ['without-web', false]]) {
    local.clear();
    const backup = JSON.stringify({ settings: { lang: 'ar' }, progress: {} });
    if (webCopy) local.set('lisan:v1', JSON.stringify({ settings: { lang: 'uk' }, progress: {} }));
    native.set('lisan:v1', webCopy ? '{"erasing":true}' : backup);
    const before = native.get('lisan:v1');
    const bridge = window.Capacitor.nativePromise;
    window.Capacitor.nativePromise = async (...args) => args[1] === 'get' ? {} : bridge(...args);
    const launched = await import(`../js/store.js?no-value-${name}`);
    assert.equal(await launched.init(), false, name);
    launched.flush();
    await settled();
    window.Capacitor.nativePromise = bridge;
    assert.equal(native.get('lisan:v1'), before, name);
    assert.equal(await launched.init(), true, name);
    if (webCopy) assert.equal(launched.erasurePending(), true, name);
    else assert.equal(launched.getSettings().lang, 'ar', name);
  }
});

test('a failed WebView read cannot revive the Preferences copy during an interrupted erase', async t => {
  const key = 'lisan:v1';
  const marker = '{"erasing":true}';
  const stale = JSON.stringify({ settings: { onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
  local.clear();
  local.set(key, marker);
  native.set(key, stale);
  const getItem = localStorage.getItem;
  t.after(() => { localStorage.getItem = getItem; });
  localStorage.getItem = () => { throw new Error('locked'); };
  const launched = await import('../js/store.js?locked-erase-webview');
  assert.equal(await launched.init(), false);
  launched.flush();
  await settled();
  assert.deepEqual([...local], [[key, marker]], 'nothing is written while the read is retried');
  assert.equal(native.get(key), stale);
  localStorage.getItem = getItem;
  assert.equal(await launched.init(), true);
  assert.equal(launched.erasurePending(), true);
  assert.equal(launched.isFav('tr', 'merhaba'), false);
  await launched.deleteAllData();
  assert.equal(local.has(key) || native.has(key), false);
});

test('a retry after a failed WebView read keeps the newer WebView progress', async t => {
  const key = 'lisan:v1';
  const newest = JSON.stringify({ settings: { lang: 'ja' }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
  local.clear();
  local.set(key, newest);
  native.set(key, JSON.stringify({ settings: { lang: 'ar' }, progress: {} }));
  const getItem = localStorage.getItem;
  t.after(() => { localStorage.getItem = getItem; });
  const launched = await import('../js/store.js?locked-after-import');
  localStorage.getItem = () => { throw new Error('locked'); };
  assert.equal(await launched.init(), false);
  localStorage.getItem = getItem;
  assert.equal(await launched.init(), true);
  assert.equal(launched.getSettings().lang, 'ja');
  assert.equal(launched.isFav('tr', 'merhaba'), true);
  assert.equal(local.get(key), newest);
});

// Review finding (December 2026): a failed read left the snapshot that the
// module loaded in memory. If both stores changed before the retry, a later
// edit wrote that stale progress back.
test('a retry after both copies were cleared starts empty, not from the progress read before', async t => {
  const key = 'lisan:v1';
  local.clear();
  local.set(key, JSON.stringify({ settings: { lang: 'uk', onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } }));
  native.delete(key);
  const bridge = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = bridge; });
  window.Capacitor.nativePromise = async () => { throw new Error('locked'); };
  const launched = await import('../js/store.js?stale-memory-cleared');
  assert.equal(await launched.init(), false);
  window.Capacitor.nativePromise = bridge;
  local.clear();
  native.clear();
  assert.equal(await launched.init(), true);
  assert.equal(launched.isFav('tr', 'merhaba'), false);
  launched.setFav('tr', 'gece', true);
  launched.flush();
  await settled();
  assert.equal(local.get(key)?.includes('merhaba') ?? false, false);
  assert.equal(native.get(key)?.includes('merhaba') ?? false, false);
});

test('a retry after the WebView copy was replaced uses the replacement', async t => {
  const key = 'lisan:v1';
  local.clear();
  local.set(key, JSON.stringify({ settings: { lang: 'uk' }, progress: { tr: { fav: { merhaba: { last: 100 } } } } }));
  const bridge = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = bridge; });
  window.Capacitor.nativePromise = async () => { throw new Error('locked'); };
  const launched = await import('../js/store.js?stale-memory-replaced');
  assert.equal(await launched.init(), false);
  window.Capacitor.nativePromise = bridge;
  const replacement = JSON.stringify({ settings: { lang: 'ja' }, progress: { tr: { fav: { gece: { last: 200 } } } } });
  local.set(key, replacement);
  native.set(key, replacement);
  assert.equal(await launched.init(), true);
  assert.equal(launched.getSettings().lang, 'ja');
  assert.equal(launched.isFav('tr', 'merhaba'), false);
  assert.equal(launched.isFav('tr', 'gece'), true);
});

function courseContext(t) {
  const previous = globalThis.location;
  const reloaded = [];
  const messages = [];
  globalThis.location = { hash: '#/settings', reload() { reloaded.push(this.hash); } };
  t.after(() => {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  });
  const ctx = { lang: { code: 'ar' }, store, toast: message => messages.push(message) };
  return { reloaded, messages, ctx };
}

test('a course switch waits for confirmation of the only new snapshot before reloading', async t => {
  const { switchLanguage } = await import('../js/views/language.js');
  fullWebView(t);
  const { reloaded, messages, ctx } = courseContext(t);
  const bridge = window.Capacitor.nativePromise;
  const pause = Promise.withResolvers();
  t.after(() => { pause.resolve(); });
  window.Capacitor.nativePromise = async (...args) => {
    if (args[1] === 'get') await pause.promise;
    return bridge(...args);
  };
  const changing = switchLanguage(ctx, 'ja', '/welcome/goal');
  await settled();
  assert.deepEqual(reloaded, []);
  assert.equal(location.hash, '#/settings');
  assert.equal(store.getSettings().lang, 'ar');
  pause.resolve();
  await changing;
  assert.deepEqual(reloaded, ['#/welcome/goal']);
  assert.deepEqual(messages, []);
  assert.equal(local.has('lisan:v1'), false);
  const launched = await import('../js/store.js?course-reload');
  await launched.init();
  assert.equal(launched.getSettings().lang, 'ja');
  assert.ok(launched.isFav('tr', 'merhaba'));
});

test('failed course and speaker changes keep the current view, settings and progress', async t => {
  const { switchLanguage, switchSpeaker } = await import('../js/views/language.js');
  fullWebView(t);
  const { reloaded, messages, ctx } = courseContext(t);
  const original = local.get('lisan:v1');
  const bridge = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = async (...args) => args[1] === 'set' ? {} : bridge(...args);
  await switchLanguage(ctx, 'ja');
  await switchSpeaker(ctx, 'f');
  assert.deepEqual(reloaded, []);
  assert.equal(location.hash, '#/settings');
  assert.equal(messages.length, 2);
  assert.equal(local.get('lisan:v1'), original);
  assert.equal(store.getSettings().lang, 'ar');
  assert.equal(store.getSettings().speakAs, 'm');
  assert.ok(store.isFav('tr', 'merhaba'));
  window.Capacitor.nativePromise = bridge;
  await switchSpeaker(ctx, 'f');
  assert.deepEqual(reloaded, ['#/settings']);
  assert.equal(JSON.parse(native.get('lisan:v1')).settings.speakAs, 'f');
});

for (const locked of ['Preferences', 'WebView']) {
  test(`an erase retries a transient marker write while ${locked} stays locked`, async t => {
    const key = 'lisan:v1';
    const marker = '{"erasing":true}';
    store.setFav('tr', 'merhaba', true);
    store.flush();
    await settled();
    const set = localStorage.setItem;
    const bridge = window.Capacitor.nativePromise;
    let first = true;
    t.mock.method(localStorage, 'setItem', (k, v) => {
      if (locked === 'WebView') throw new Error('locked');
      if (first) { first = false; throw new Error('full'); }
      return set(k, v);
    });
    if (locked === 'WebView') t.mock.method(localStorage, 'removeItem', () => { throw new Error('locked'); });
    t.mock.method(window.Capacitor, 'nativePromise', async (name, method, options) => {
      if (name === 'Preferences' && (method === 'set' || method === 'remove')) {
        if (locked === 'Preferences') throw new Error('locked');
        if (first) { first = false; throw new Error('temporary'); }
      }
      return bridge(name, method, options);
    });
    await assert.rejects(store.deleteAllData(), /retry/);
    assert.equal((locked === 'WebView' ? native : local).get(key), marker);
    t.mock.restoreAll();
    const reopened = await import(`../js/store.js?transient-marker-${locked}`);
    assert.equal(await reopened.init(), true);
    assert.equal(reopened.erasurePending(), true);
    assert.equal(reopened.isFav('tr', 'merhaba'), false);
    await reopened.deleteAllData();
    assert.equal(local.has(key) || native.has(key), false);
  });
}

test('a missing native Preferences plugin cannot open or erase only the WebView copy', async t => {
  const key = 'lisan:v1';
  const cap = window.Capacitor;
  const headers = cap.PluginHeaders;
  t.after(() => { cap.PluginHeaders = headers; });
  local.clear();
  local.set(key, JSON.stringify({ settings: { onboarded: true }, progress: {} }));
  native.set(key, '{"erasing":true}');
  cap.PluginHeaders = headers.filter(h => h.name !== 'Preferences');
  const reopened = await import('../js/store.js?missing-preferences');
  assert.equal(await reopened.init(), false);
  assert.equal(reopened.getSettings().onboarded, false);
  assert.equal(local.has('lisan:device'), false);
  await assert.rejects(reopened.deleteAllData(), /retry/);
  assert.equal(local.get(key), '{"erasing":true}');
  cap.PluginHeaders = headers;
  await reopened.deleteAllData();
  assert.equal(local.has(key) || native.has(key), false);
});

test('a profile cleared during a Preferences retry cannot be written back on the next edit', async t => {
  const key = 'lisan:v1';
  const stale = JSON.stringify({ settings: { onboarded: true }, progress: { tr: { fav: { merhaba: { last: 100 } } } } });
  local.set(key, stale);
  native.set(key, stale);
  t.mock.method(window.Capacitor, 'nativePromise', async () => { throw new Error('locked'); });
  const reopened = await import('../js/store.js?cleared-while-locked');
  assert.equal(await reopened.init(), false);
  local.clear();
  native.clear();
  t.mock.restoreAll();
  assert.equal(await reopened.init(), true);
  assert.equal(reopened.getSettings().onboarded, false);
  reopened.updateSettings({ dailyGoal: 30 });
  reopened.flush();
  await settled();
  assert.doesNotMatch(local.get(key), /merhaba/);
  assert.doesNotMatch(native.get(key), /merhaba/);
});

for (const failure of [
  'readdir', 'rmdir', 'deleteFile', 'incomplete listing', 'incomplete entry',
  'missing root', 'rmdir-noop', 'deleteFile-noop',
]) {
  test(`private export cleanup failure (${failure}) keeps the erase pending until a retry`, async t => {
    const key = 'lisan:v1';
    const folder = '1796000000000-0123456789abcdef';
    const legacy = 'four-tongues-progress-2026-11-30.json';
    const cache = new Set([folder, legacy]);
    const bridge = window.Capacitor.nativePromise;
    let blocked = true;
    t.mock.method(window.Capacitor, 'nativePromise', async (name, method, options) => {
      if (name !== 'Filesystem') return bridge(name, method, options);
      if (blocked && method === failure) throw new Error('cache unavailable');
      if (blocked && failure === method + '-noop') return {};
      if (blocked && failure === 'missing root' && method === 'readdir' && !options.path) {
        throw Object.assign(new Error('not found'), { code: 'OS-PLUG-FILE-0008' });
      }
      if (method === 'readdir') {
        if (blocked && failure === 'incomplete listing') return {};
        if (blocked && failure === 'incomplete entry') return { files: [{ name: 'verbuzo-exports' }] };
        const files = options.path ? [] : [{ name: 'verbuzo-exports', type: 'directory' }];
        if (!options.path && cache.has(legacy)) files.push({ name: legacy, type: 'file' });
        if (options.path && cache.has(folder)) files.push({ name: folder, type: 'directory' });
        return { files };
      }
      if (method === 'rmdir' && options.path === 'verbuzo-exports/' + folder) cache.delete(folder);
      if (method === 'deleteFile') cache.delete(options.path);
    });
    await assert.rejects(store.deleteAllData(), /retry/);
    assert.ok(cache.size > 0);
    assert.equal(local.get(key), '{"erasing":true}');
    assert.equal(native.get(key), '{"erasing":true}');
    blocked = false;
    await store.deleteAllData();
    assert.equal(cache.size, 0);
    assert.equal(local.has(key) || native.has(key), false);
  });
}

test('the website still opens and erases without native plugins', async t => {
  t.mock.method(window.Capacitor, 'isNativePlatform', () => false);
  t.mock.method(window.Capacitor, 'nativePromise', () => assert.fail('no native call on the web'));
  local.set('lisan:v1', JSON.stringify({ settings: { onboarded: true }, progress: {} }));
  const web = await import('../js/store.js?website-erase');
  assert.equal(await web.init(), true);
  assert.equal(web.getSettings().onboarded, true);
  await web.deleteAllData();
  assert.equal(local.size, 0);
});
