import { tx, T } from './moreLabels.js';
// Progress + settings persistence. Everything stays on-device.
// Browser: localStorage. Android/iOS apps: localStorage plus a mirror in
// native storage (Capacitor Preferences), because the OS may clear WebView
// storage when the device runs low on space.
//
// Writes are batched: a change only marks the state as unsaved, and one write
// then saves everything a tap changed (a review answer touches the card, the
// day log and the game state). localStorage is written at most every
// WRITE_GAP ms, the native mirror at most every MIRROR_GAP ms, and both at
// once on hide, close or pause. A force quit can interrupt a native write.
import { meta } from './languages/meta.js';
import {
  cancelExports, clearOldExports, hasPlugin, plugin, isNative, onAppPause,
  PROGRESS_KEY as KEY, discardProgressRead, readProgress,
} from './native.js';
import { sanitize, progressFaults, progressIntact, stamp, DAY_FIELDS, cleanOwnWords, ownWordFields, OWN_WORDS_MAX, OWN_WORD_LIMITS, NOTE_MAX, noteText } from './sync.js';

// Overwrite the previous snapshot before deleting it. A failed removal or
// interrupted erase must never be mistaken for a missing WebView copy.
const ERASING = '{"erasing":true}';
const DEVICE_KEY = 'lisan:device';
const LOG_KEY = 'lisan:synclog';
const BACKUP_KEY = 'lisan:backup'; // when a backup file was last exported on this device (device-only)
const PERSIST_KEY = 'lisan:persist'; // persistent storage was asked for (web, once per device)
const prefs = hasPlugin('Preferences') ? plugin('Preferences') : null;

const WRITE_GAP = 300;
const MIRROR_GAP = 10000;

const DEFAULTS = {
  lang: 'tr',
  from: 'en', // Meanings and instructions. Scheduling and personal content belong to the target.
  rate: 0.9,
  voiceURI: '',
  lessonSize: 5,
  sessionSize: 25,
  autoplay: true,
  sounds: true, // little game sounds: right, wrong, combo, rewards (js/sfx.js)
  dailyGoal: 20, // exercises per day (reviews + new words + practice)
  onboarded: false,
  gameOn: true, // XP, levels, achievements, challenges and celebrations
  reminder: false, // daily study reminder (Android / iOS apps)
  reminderTime: '19:00',
  speakAs: 'm', // 'f': first-person phrases in the form a woman says (Ukrainian, Arabic)
  newsSeen: '', // id of the last “What’s new” list the learner has seen (see news.js)
  aidJa: 'full', // Japanese readings: 'full' (kana · rōmaji), 'script' (kana only), 'off'
  aidAr: 'full', // Arabic transliteration: 'full' or 'off'
  voiceStress: false, // Ukrainian: send words to the voice with their stress marked (молоко́)
  voiceKana: false, // Japanese: send single words to the voice in kana
  typing: true, // typing questions in reviews and Mixed rounds
  speaking: true, // speaking questions in reviews and Mixed rounds
  studyMode: 'all', // 'all', 'listen' (listening only) or 'speak' (speaking only) - see stats.js STUDY_MODES
  cardFront: 'en', // flashcards show first: 'en' (the meaning) or 'word' (the word itself)
  autoNext: false, // after a right multiple-choice answer, go on to the next question by itself
  textSize: 'm', // 'm', 'l' or 'xl'
  motion: 'system', // 'system' (follow the device's reduce-motion setting) or 'off'
  corners: 'round', // 'round' or 'square'
  headings: 'rounded', // 'rounded' or 'serif': the face of titles and big words
  theme: 'system', // 'system' (follow the device), 'light' or 'dark' - see js/themes.js
  accent: 'violet', // a key of ACCENTS, or 'custom' (then accentHue, 0-359, is the colour)
  colours: 3, // which default colour these settings were saved under (see cleanSettings)
  accentHue: 200,
  background: 'warm', // a key of BACKGROUNDS
};

// Allowed ranges for numeric settings (the same limits the Settings view uses).
const RANGES = { rate: [0.5, 1.2, false], lessonSize: [3, 15, true], sessionSize: [5, 100, true], dailyGoal: [1, 500, true], accentHue: [0, 359, true] };

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** The first of the device's languages that the app speaks, if there is one. */
export function deviceLanguage(device = globalThis.navigator) {
  return [device?.language, ...(device?.languages || [])]
    .map(tag => typeof tag === 'string' && tag.toLowerCase().split(/[-_]/, 1)[0]).find(language);
}

// Only a new profile follows the device. Existing profiles, including old
// backups without a teaching language, keep their original course direction.
// (When the phone's language changes later, the app asks: askForPhoneLanguage() in views/language.js.)
function fresh() {
  const from = deviceLanguage() || DEFAULTS.from;
  const lang = from === DEFAULTS.lang ? DEFAULTS.from : DEFAULTS.lang;
  return { settings: { ...DEFAULTS, lang, from }, progress: {}, game: {}, mine: {}, words: {}, say: {}, skills: {} };
}

// The learner's own texts for Read & Listen ("My texts"): kept on this device
// and in backup files, not in sync codes (they are personal, and can be long).
export const OWN_TEXT_MAX = 6000; // characters per text
export const OWN_TEXTS_MAX = 30; // texts per language
const OWN_ID = /^my-[a-z0-9]{1,12}$/;
function cleanMine(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [lang, list] of Object.entries(raw)) {
    if (BAD_KEYS.has(lang) || !/^[a-z]{2,3}$/.test(lang) || !Array.isArray(list)) continue;
    const seen = new Set();
    const texts = [];
    for (const t of list) {
      if (!isObj(t) || typeof t.id !== 'string' || !OWN_ID.test(t.id) || seen.has(t.id)) continue;
      const body = typeof t.body === 'string' ? t.body.slice(0, OWN_TEXT_MAX).trim() : '';
      if (!body) continue;
      seen.add(t.id);
      texts.push({ id: t.id, title: (typeof t.title === 'string' ? t.title : '').trim().slice(0, 80), body, at: Number.isFinite(t.at) ? t.at : 0 });
      if (texts.length >= OWN_TEXTS_MAX) break;
    }
    if (texts.length) out[lang] = texts;
  }
  return out;
}

// The learner's own spellings for the voice ("Voice says it wrong?" on a
// word's page): id → the text sent to the voice instead of the course's. Kept
// on this device and in backup files, not in sync codes - voices differ from
// one device to the next, and so does what they get wrong.
export const SAY_MAX = 240; // characters per spelling (an example sentence fits)
// A key is an entry's id, or "text:" and a sentence as it is shown (an entry's example has no id of its own).
const SAY_KEY_MAX = 300;
const SAYS_MAX = 500; // spellings per language
const cleanSayText = (text) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, SAY_MAX) : '');
function cleanSay(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [lang, map] of Object.entries(raw)) {
    if (BAD_KEYS.has(lang) || !/^[a-z]{2,3}$/.test(lang) || !isObj(map)) continue;
    const kept = {};
    let n = 0;
    for (const [id, text] of Object.entries(map)) {
      const clean = cleanSayText(text);
      if (BAD_KEYS.has(id) || !id || id.length > SAY_KEY_MAX || !clean) continue;
      kept[id] = clean;
      if (++n >= SAYS_MAX) break;
    }
    if (n) out[lang] = kept;
  }
  return out;
}

// Skills (js/skills.js): the last answers of each kind of question, per
// language - a string of 1 (right) and 0 (wrong), newest last. A recent
// window rather than a lifetime total, so it shows how things go now. Kept on
// this device and in backup files, not in sync codes.
export const SKILL_WINDOW = 40;
const SKILL_ID = /^[a-z]{3,12}$/;
function cleanSkills(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [lang, map] of Object.entries(raw)) {
    if (BAD_KEYS.has(lang) || !/^[a-z]{2,3}$/.test(lang) || !isObj(map)) continue;
    const kept = {};
    for (const [id, marks] of Object.entries(map)) {
      if (BAD_KEYS.has(id) || !SKILL_ID.test(id) || typeof marks !== 'string' || !/^[01]+$/.test(marks)) continue;
      kept[id] = marks.slice(-SKILL_WINDOW);
    }
    if (Object.keys(kept).length) out[lang] = kept;
  }
  return out;
}

// The learner's own words and phrases ("My words"): added by hand, learned,
// reviewed and practised like the course's. They are part of backups and of
// sync codes (see sync.js for their shape, checking and merging).
export { OWN_WORDS_MAX, OWN_WORD_LIMITS };

let memDeviceId = null;
const onWebsite = !prefs && !isNative(); // an app has one page, so no other tab
// Website only: which saved profile this tab is working on. Another tab may
// erase it, or erase it and start over, while this one still shows the old one.
let webProfile = null; // its device id, once known
let webSaved = false; // it has been seen in localStorage
let wiped = false; // set by deleteAllData(): nothing may be written back before the reload
let problem = null; // why progress can't be saved: null, 'blocked' (no storage) or 'full'
let state = load();

/**
 * Settings checked against DEFAULTS: known keys keep their type (numbers are
 * also read from numeric strings, then clamped), voices stay a map of strings,
 * and other simple values are kept for settings added later.
 */
function cleanSettings(raw) {
  const out = { ...DEFAULTS };
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (BAD_KEYS.has(k)) continue;
    if (Object.hasOwn(DEFAULTS, k)) {
      const def = DEFAULTS[k];
      if (typeof def === 'number') {
        const n = typeof v === 'string' && v.trim() ? Number(v) : v;
        if (typeof n !== 'number' || !Number.isFinite(n)) continue;
        const [min, max, int] = RANGES[k] || [0, Infinity, false];
        out[k] = Math.min(max, Math.max(min, int ? Math.round(n) : n));
      } else if (typeof v === typeof def) out[k] = typeof v === 'string' ? v.slice(0, 500) : v;
    } else if (k === 'rates') {
      if (!isObj(v)) continue;
      out.rates = {};
      for (const [code, rate] of Object.entries(v)) {
        if (Object.hasOwn(meta, code) && Number.isFinite(rate) && rate >= 0.5 && rate <= 1.2) out.rates[code] = rate;
      }
    } else if (k === 'voices') {
      if (!isObj(v)) continue;
      out.voices = {};
      for (const [lang, uri] of Object.entries(v)) if (!BAD_KEYS.has(lang) && typeof uri === 'string') out.voices[lang] = uri.slice(0, 500);
    } else if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 500)) {
      out[k] = v;
    }
  }
  // The default colour was indigo until 26 November 2026 (settings with no
  // `colours`), then Tea (`colours: 2`), and Verbuzo's violet since 29 November
  // (`colours: 3`). Saved settings hold the default whether or not it was
  // picked, so whoever has the default of their time moves to today's; any
  // other colour stays, and so does a colour picked under the current marker.
  if (!language(out.lang)) out.lang = DEFAULTS.lang;
  if (!language(out.from) || out.from === out.lang) out.from = out.lang === 'en' ? 'tr' : 'en';
  const was = raw.colours === 2 ? 'tea' : raw.colours === 3 ? null : 'indigo';
  if (was && out.accent === was) out.accent = DEFAULTS.accent;
  return out;
}

/** Checked, current-format state from stored or imported data (old flat day logs are converted, see sync.js). */
function fromData(d) {
  const settings = cleanSettings(d?.settings);
  const { progress, game } = sanitize(d, { device: deviceId(), dailyGoal: settings.dailyGoal });
  return { settings, progress, game, mine: cleanMine(d?.mine), words: cleanOwnWords(d?.words), say: cleanSay(d?.say), skills: cleanSkills(d?.skills) };
}

// Only a complete snapshot may replace an existing copy. Missing optional
// sections are normal in old versions, but malformed sections are not.
function completeSnapshot(data) {
  if (!isObj(data?.progress) ||
      ['settings', 'game', 'mine', 'words', 'say', 'skills'].some((k) => k in data && !isObj(data[k]))) return null;
  const next = fromData(data);
  if (!progressIntact(data.progress, next.progress)) return null;
  return next;
}

function readSnapshot(raw) {
  if (!raw) return null;
  try { return completeSnapshot(JSON.parse(raw)); } catch { return null; }
}

// When no copy is complete, one odd row must not keep a learner out for good:
// open with every row that can be read. The app always saves its settings, so
// a snapshot without them or any readable row is not one to start from.
function salvageSnapshot(raw) {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!isObj(data?.progress)) return null;
    const next = fromData(data);
    const rows = Object.values(next.progress).reduce((n, p) =>
      n + ['cards', 'days', 'fav', 'notes'].reduce((m, k) => m + Object.keys(p[k] || {}).length, 0), 0);
    return rows || isObj(data.settings) ? { next, rows } : null;
  } catch { return null; }
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    problem = 'blocked'; // storage blocked (privacy settings, some private modes)
    return fresh();
  }
  try {
    if (raw === ERASING) { wiped = true; return fresh(); }
    webSaved = onWebsite && raw !== null;
    // Preserve the legacy, best-effort read for a standalone website. Native
    // startup rechecks both stores in init() before opening any lessons.
    if (raw) return fromData(JSON.parse(raw));
  } catch { /* malformed JSON */ }
  return fresh();
}

// ---------- Two tabs of the website ----------

// Everything was erased in another tab: drop the old lessons and all waiting
// writes, then load again. If the page can't reload it still never saves.
function letGo() {
  if (wiped) return;
  beginErase();
  try { window.location.reload(); } catch { /* stays unable to save */ }
}

// A tab in the background can save (as it is hidden or closed) before the
// browser tells it about the erase, so every website write checks first.
function checkWebProfile() {
  if (!onWebsite) return;
  if (!wiped) {
    const raw = localStorage.getItem(KEY);
    if (raw === ERASING || (webSaved && raw === null) ||
      (webProfile && localStorage.getItem(DEVICE_KEY) !== webProfile)) letGo();
  }
  if (wiped) throw new Error(tx('Reopen Verbuzo before saving progress.'));
}

if (onWebsite && typeof window !== 'undefined') {
  window.addEventListener?.('storage', (e) => {
    // `key` is null when all of the site's storage was cleared at once.
    const erased = e.key === null || (e.key === KEY && (e.newValue === null || e.newValue === ERASING));
    try { if (erased && e.storageArea === localStorage) letGo(); } catch { /* storage blocked: saving fails too */ }
  });
}

function saveLocal(value) {
  checkWebProfile();
  localStorage.setItem(KEY, value);
  if (!onWebsite) return;
  webSaved = true;
  if (!webProfile) deviceId(); // from now on a different profile can be told apart
}

// ---------- Saving (batched) ----------

let gen = 0; // bumped by every change; the serialized copy is reused while it matches
let jsonGen = -1;
let json = '';
let dirty = false; // localStorage is behind the in-memory state
let pendingMirror = null; // one drain, including the latest queued snapshot
let queuedMirror = null;
let nativeCommit = null; // serializes a quota fallback with normal saves and erasure
let mirrorDirty = false; // the native mirror is behind
let writeTimer = null;
let mirrorTimer = null;
let lastWrite = -Infinity;
let lastMirror = -Infinity;

function serialized() {
  if (jsonGen !== gen) {
    json = JSON.stringify(state);
    jsonGen = gen;
  }
  return json;
}

// A clock that only goes forward (Date.now() jumps when the device's time is
// changed, which could push a write far into the future).
const clock = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

function later(fn, ms) {
  const t = setTimeout(fn, Math.max(0, ms));
  t?.unref?.(); // Node (tests): a pending write never keeps the process alive
  return t;
}

function save() {
  if (wiped) return;
  gen++;
  dirty = true;
  if (prefs) mirrorDirty = true;
  if (writeTimer == null) writeTimer = later(writeNow, lastWrite + WRITE_GAP - clock());
  if (prefs && mirrorTimer == null) mirrorTimer = later(mirrorNow, lastMirror + MIRROR_GAP - clock());
}

const isQuota = (err) => err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err?.code === 22 || err?.code === 1014;

function setProblem(p) {
  if (p === problem) return;
  problem = p;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('lisan:storage', { detail: { problem } }));
  }
}

function writeNow() {
  clearTimeout(writeTimer);
  writeTimer = null;
  if (!dirty || wiped || nativeCommit) return;
  dirty = false;
  lastWrite = clock();
  try {
    saveLocal(serialized());
    setProblem(null);
  } catch (err) {
    if (wiped) return; // erased in another tab
    const kind = isQuota(err) ? 'full' : 'blocked';
    if (!prefs) {
      dirty = true; // another flush can retry even without another edit
      setProblem(kind);
      return;
    }
    mirrorDirty = true;
    mirrorNow(kind);
  }
}

async function sendMirror({ value, revision, fallback }) {
  await prefs.set({ key: KEY, value });
  if (!fallback || wiped || revision !== gen) return;

  // The native mirror would be the only current copy. Verify it before
  // retiring an older WebView snapshot, which takes precedence on launch.
  const result = await prefs.get({ key: KEY });
  if (wiped || revision !== gen) return;
  if (result.value !== value) throw new Error('Device write was not confirmed');
  localStorage.removeItem(KEY);
  if (localStorage.getItem(KEY) !== null) throw new Error('Previous snapshot still present');
  setProblem(null);
}

// A delayed bridge write can otherwise overwrite a newer save or restore.
// Keep at most the active write and the latest complete snapshot in memory.
async function drainMirrors() {
  while (queuedMirror) {
    const snapshot = queuedMirror;
    queuedMirror = null;
    try {
      await sendMirror(snapshot);
    } catch {
      if (wiped || snapshot.revision !== gen) continue;
      mirrorDirty = true;
      if (snapshot.fallback) {
        dirty = true;
        setProblem(snapshot.fallback);
      }
    }
  }
  pendingMirror = null;
}

function mirrorNow(fallback = null) {
  clearTimeout(mirrorTimer);
  mirrorTimer = null;
  if (!mirrorDirty || wiped || !prefs || nativeCommit) return;
  mirrorDirty = false;
  lastMirror = clock();
  queuedMirror = { value: serialized(), revision: gen, fallback };
  pendingMirror ??= drainMirrors();
}

/** Write everything that isn't saved yet, now (the app is being hidden, closed or reloaded). */
export function flush() {
  writeNow();
  mirrorNow();
}

/** Why progress can't be saved on this device right now: null (it can), 'blocked' or 'full'. */
export const storageProblem = () => problem;
export const saveOk = () => !problem;

// Save before the page goes away: closing the tab or app, reloading, switching
// apps (mobile browsers may kill a hidden page without another event), and the
// native apps' pause event.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('pagehide', flush);
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
}
onAppPause(() => { discardProgressRead(); flush(); });

/**
 * Recover a missing or damaged WebView copy before displaying lessons.
 * False asks the startup screen to retry: either store failed to read, or
 * Preferences answered without a value. Either failure could hide an erase
 * marker that only the other store holds (deleteAllData may have been able
 * to mark only one), so even readable lessons in one copy wait for a retry.
 */
export async function init() {
  if (wiped || !prefs) { discardProgressRead(); return true; }
  let local;
  try { local = localStorage.getItem(KEY); } catch { discardProgressRead(); return false; }
  if (local === ERASING) { beginErase(); return true; }
  let value;
  try {
    ({ value } = await readProgress());
  } catch {
    return wiped;
  }
  if (wiped) return true;
  if (value !== null && typeof value !== 'string') return false;
  if (value === ERASING) { beginErase(); return true; }
  let web = readSnapshot(local);
  let mirror = web ? null : readSnapshot(value);
  if (!web && !mirror) {
    const a = salvageSnapshot(local);
    const b = salvageSnapshot(value);
    if (a && (!b || a.rows >= b.rows)) web = a.next;
    else if (b) mirror = b.next;
  }
  // Both absent means a new installation. If bytes exist but nothing in them
  // can be read, keep them for recovery rather than let onboarding write over them.
  if (!web && !mirror && (local !== null || value !== null)) return false;
  // Memory follows what this try found, never the snapshot read at module
  // load: both copies may have changed or gone since an earlier failed try.
  if (problem === 'blocked') setProblem(null);
  gen++;
  if (web) {
    state = web;
    if (!value) {
      mirrorDirty = true;
      mirrorNow();
    }
    return true;
  }
  state = mirror ?? fresh();
  if (mirror) {
    try {
      localStorage.setItem(KEY, value);
    } catch { /* keep going from the mirror */ }
  }
  return true;
}

/**
 * Web only, once per device, when there is progress worth keeping: ask the
 * browser to keep this site's storage when space runs low instead of
 * clearing it (Safari also clears unvisited sites' storage after a while).
 * Resolves to whether storage is persistent, or null when nothing was asked.
 */
export async function requestPersistence() {
  const sm = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (prefs || isNative() || wiped || problem || !sm?.persist || !hasAnyProgress()) return null;
  try {
    checkWebProfile();
    if (localStorage.getItem(PERSIST_KEY)) return null;
    localStorage.setItem(PERSIST_KEY, String(Date.now()));
    if (await sm.persisted?.()) return true;
    return await sm.persist();
  } catch {
    return null;
  }
}

/**
 * A random id for this installation. Kept outside the synced/exported data on
 * purpose: when progress is merged from another device, each device's XP,
 * counters and daily tallies stay separate and are added up, so nothing is
 * counted twice.
 */
export function deviceId() {
  try {
    if (wiped) throw new Error('wiped');
    if (webProfile) checkWebProfile();
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10);
      localStorage.setItem(DEVICE_KEY, id);
    }
    if (onWebsite) webProfile = id;
    return id;
  } catch {
    memDeviceId ??= Math.random().toString(36).slice(2, 10);
    return memDeviceId;
  }
}

/** Game state (XP, achievements, challenges…) - owned by game.js. */
export const getGame = () => state.game;
export const persist = () => save();

function prog(lang) {
  if (!state.progress[lang]) state.progress[lang] = { cards: {}, days: {} };
  return state.progress[lang];
}

export const getSettings = () => state.settings;
// A single speed from an older install stays the starting point in each course.
export const speechRate = (code) => state.settings.rates?.[code] ?? state.settings.rate;
export function setSpeechRate(code, rate) {
  if (Object.hasOwn(meta, code) && Number.isFinite(rate) && rate >= 0.5 && rate <= 1.2) {
    updateSettings({ rates: { ...state.settings.rates, [code]: rate } });
  }
}

function language(value) {
  return typeof value === 'string' && Object.hasOwn(meta, value);
}

function languagePair(previous, patch) {
  const lang = patch.lang ?? (patch.from === previous.lang ? previous.from : previous.lang);
  const from = patch.from ?? (patch.lang === previous.from ? previous.lang : previous.from);
  if (!language(lang) || !language(from) || lang === from) throw new Error(tx('Choose two different languages.'));
  return { lang, from };
}

export function updateSettings(patch) {
  if ('lang' in patch || 'from' in patch) patch = { ...patch, ...languagePair(state.settings, patch) };
  const goalBefore = state.settings.dailyGoal;
  Object.assign(state.settings, patch);
  save();
  writeNow(); // settings are rare and some are read right after (a language switch reloads the app)
  // A new daily goal may already be met today: credit it now (once per day).
  if (state.settings.dailyGoal !== goalBefore) Object.keys(state.progress).forEach(checkGoal);
}

// ---------- Words ----------
// Unmarked/removed words are kept as { deleted, last } tombstones so the
// removal survives a sync (see sync.js). Everything here skips them; the raw
// data, tombstones included, is only handed out by syncData() and exportData().

const live = (c) => !!c && !c.deleted;

/** The learner's cards for a language (no tombstones). */
export function getCards(lang) {
  const out = {};
  for (const [id, c] of Object.entries(prog(lang).cards)) if (live(c)) out[id] = c;
  return out;
}
export function getCard(lang, id) {
  const cards = prog(lang).cards;
  return Object.hasOwn(cards, id) && live(cards[id]) ? cards[id] : undefined;
}
export function setCard(lang, id, card) {
  prog(lang).cards[id] = card;
  save();
}
/** Forget a word (it becomes "new" again). Stamped newer than the card it replaces, so the removal wins a merge. */
export function deleteCard(lang, id) {
  const cards = prog(lang).cards;
  const old = Object.hasOwn(cards, id) ? cards[id] : null;
  cards[id] = { deleted: true, last: Math.max(Date.now(), stamp(old) + 1) };
  save();
}

// ---------- Saved words and phrases (★), and the last topic ----------
// progress[lang].fav: { id: { last } } for each saved entry. Unsaving leaves a
// { deleted, last } tombstone stamped newer than what it replaces, so the
// removal survives a sync like a card's (sync.js: the newest stamp wins).
// progress[lang].lastCat: { id, at }, the topic of the last lesson started, so
// the app can offer to continue it (sync: the newest one wins).

/** The ids of the saved entries of a language, most recently saved first. */
export function getFavs(lang) {
  const fav = prog(lang).fav || {};
  // A merge keeps local keys first. Break equal timestamps by stable ID so
  // both phones show the same list regardless of merge order or system locale.
  return Object.keys(fav).filter(id => live(fav[id])).sort((a, b) =>
    fav[b].last - fav[a].last || (a < b ? -1 : a > b ? 1 : 0));
}
export function isFav(lang, id) {
  const fav = prog(lang).fav;
  return !!fav && Object.hasOwn(fav, id) && live(fav[id]);
}
/** Save (on) or unsave an entry. Returns whether it is saved now. */
export function setFav(lang, id, on) {
  const fav = (prog(lang).fav ||= {});
  const old = Object.hasOwn(fav, id) ? fav[id] : null;
  if (!!on === live(old)) return !!on;
  const last = Math.max(Date.now(), (old?.last ?? 0) + 1);
  fav[id] = on ? { last } : { deleted: true, last };
  save();
  return !!on;
}

// ---------- The learner's notes on entries ----------
// progress[lang].notes: { id: { text, last } } - a memory hook, a sentence of
// one's own. Removing a note leaves a { deleted, last } tombstone, so the
// removal reaches a synced device. Like ★ they are not progress: a reset keeps them.
export { NOTE_MAX };
/** The learner's note on an entry, or '' when there is none. */
export function getNote(lang, id) {
  const notes = prog(lang).notes;
  const n = notes && Object.hasOwn(notes, id) ? notes[id] : null;
  return live(n) ? n.text || '' : '';
}
/** Every note in a language: { id: text }. */
export function getNotes(lang) {
  const out = {};
  for (const [id, n] of Object.entries(prog(lang).notes || {})) if (live(n) && n.text) out[id] = n.text;
  return out;
}
/** Write, change or (with empty text) remove the note on an entry. Returns the note as kept. */
export function setNote(lang, id, text) {
  const clean = noteText(text);
  const notes = (prog(lang).notes ||= {});
  const old = Object.hasOwn(notes, id) ? notes[id] : null;
  if (clean === (live(old) ? old.text : '')) return clean;
  const last = Math.max(Date.now(), (old?.last ?? 0) + 1);
  notes[id] = clean ? { text: clean, last } : { deleted: true, last };
  save();
  return clean;
}

/** One more answer of a kind of question (a skill id from js/skills.js): right or wrong. */
export function logSkill(lang, skill, right) {
  if (!/^[a-z]{2,3}$/.test(lang) || typeof skill !== 'string' || !SKILL_ID.test(skill) || BAD_KEYS.has(skill)) return;
  state.skills ||= {};
  const map = Object.hasOwn(state.skills, lang) ? state.skills[lang] : (state.skills[lang] = {});
  map[skill] = `${Object.hasOwn(map, skill) ? map[skill] : ''}${right ? '1' : '0'}`.slice(-SKILL_WINDOW);
  save();
}

/** The last answers per skill in a language: { id: { right, total } }. */
export function getSkills(lang) {
  const map = state.skills && Object.hasOwn(state.skills, lang) ? state.skills[lang] : {};
  return Object.fromEntries(Object.entries(map).map(([id, marks]) => [id, { right: marks.split('1').length - 1, total: marks.length }]));
}

/** The learner's own spellings for the voice in a language: { id: text } (a copy). */
export const getSay = (lang) => ({ ...(state.say && Object.hasOwn(state.say, lang) ? state.say[lang] : {}) });

/**
 * Set (or, with an empty text, remove) the learner's spelling of an entry
 * for the voice. Returns what was stored: the cleaned text, or '' when
 * nothing is - also when the language already has SAYS_MAX of them.
 */
export function setSay(lang, id, text) {
  if (!/^[a-z]{2,3}$/.test(lang) || typeof id !== 'string' || !id || id.length > SAY_KEY_MAX || BAD_KEYS.has(id)) return '';
  const clean = cleanSayText(text);
  state.say ||= {};
  const map = Object.hasOwn(state.say, lang) ? state.say[lang] : {};
  const had = Object.hasOwn(map, id);
  if (!clean) {
    if (!had) return '';
    delete map[id];
  } else {
    if (!had && Object.keys(map).length >= SAYS_MAX) return '';
    map[id] = clean;
  }
  if (Object.keys(map).length) state.say[lang] = map; else delete state.say[lang];
  save();
  return clean;
}

/** The learner's own texts in a language, newest first: [{ id, title, body, at }]. */
export const getOwnTexts = (lang) => [...(state.mine && Object.hasOwn(state.mine, lang) ? state.mine[lang] : [])].sort((a, b) => b.at - a.at);

/**
 * Add a text, or replace the one with `id`. Returns its id, or null when the
 * text is empty or the language already has OWN_TEXTS_MAX texts.
 */
export function saveOwnText(lang, { id = null, title = '', body = '' }) {
  const text = String(body).slice(0, OWN_TEXT_MAX).trim();
  if (!text) return null;
  state.mine ||= {};
  const list = (state.mine[lang] ||= []);
  let rec = id ? list.find((t) => t.id === id) : null;
  if (!rec) {
    if (list.length >= OWN_TEXTS_MAX) return null;
    let n = Date.now().toString(36).slice(-8);
    while (list.some((t) => t.id === `my-${n}`)) n = (parseInt(n, 36) + 1).toString(36);
    rec = { id: `my-${n}` };
    list.push(rec);
  }
  Object.assign(rec, { title: String(title).trim().slice(0, 80), body: text, at: Date.now() });
  save();
  return rec.id;
}

export function deleteOwnText(lang, id) {
  const list = state.mine?.[lang];
  if (!list?.some((t) => t.id === id)) return;
  state.mine[lang] = list.filter((t) => t.id !== id);
  if (!state.mine[lang].length) delete state.mine[lang];
  save();
}

const ownList = (lang) => (state.words && Object.hasOwn(state.words, lang) ? state.words[lang] : []);
const newer = (old) => Math.max(Date.now(), (old?.last ?? 0) + 1); // a change is always stamped after what it replaces
/** The learner's own words in a language, in the order they were added: [{ id, tr, en, read, note, at }]. */
export const getOwnWords = (lang) => ownList(lang).filter((w) => !w.deleted)
  .map(({ id, tr, en, read, note, at }) => ({ id, tr, en, read, note, at }));

/**
 * Add a word or phrase, or change the one with `id`. Returns its id, or null
 * when the word or its meaning is missing, or the language already has
 * OWN_WORDS_MAX entries. `read` is an optional reading (kana, transliteration,
 * the stress of a Ukrainian word).
 */
export function saveOwnWord(lang, { id = null, ...input }) {
  const fields = ownWordFields(input);
  if (!fields.tr || !fields.en) return null;
  const list = ownList(lang);
  let rec = id ? list.find((w) => w.id === id && !w.deleted) : null;
  if (!rec) {
    if (list.filter((w) => !w.deleted).length >= OWN_WORDS_MAX) return null;
    let n = Date.now().toString(36).slice(-8);
    while (list.some((w) => w.id === `mw-${n}`)) n = (parseInt(n, 36) + 1).toString(36);
    rec = { id: `mw-${n}`, at: Date.now() };
    state.words ||= {};
    (state.words[lang] ||= list).push(rec);
  }
  Object.assign(rec, fields, { last: newer(rec) });
  save();
  return rec.id;
}

/**
 * Remove one of the learner's own words, with what was learned about it. A
 * tombstone stays in its place, so the deletion also reaches a synced device.
 */
export function deleteOwnWord(lang, id) {
  const list = ownList(lang);
  const at = list.findIndex((w) => w.id === id && !w.deleted);
  if (at < 0) return;
  list[at] = { id, deleted: true, last: newer(list[at]) };
  if (Object.hasOwn(prog(lang).cards, id)) deleteCard(lang, id);
  if (prog(lang).fav && Object.hasOwn(prog(lang).fav, id)) setFav(lang, id, false);
  save();
}

export const getLastCat = (lang) => prog(lang).lastCat?.id ?? null;
export function setLastCat(lang, id) {
  const p = prog(lang);
  p.lastCat = { id, at: Math.max(Date.now(), (p.lastCat?.at ?? 0) + 1) };
  save();
}

// ---------- Days ----------
// Each day keeps one tally per device (days[k].dev[deviceId]) so that syncing
// two devices that were both used on the same day adds their work up (tallies
// from before this format share the OLD_DEV slot). Read days only through
// these helpers, which sum the slots.

export function dayKey(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** A day's tallies summed over devices. Also accepts a summed day (top-level fields). */
export function dayCounts(d) {
  const out = { reviews: 0, learned: 0, practiced: 0, correct: 0 };
  const add = (t) => { for (const f of DAY_FIELDS) if (Number.isFinite(t?.[f])) out[f] += t[f]; };
  add(d);
  for (const t of Object.values(d?.dev || {})) add(t);
  return out;
}

/** Everything that counts toward the daily goal. */
export function dayTotal(d) {
  const c = dayCounts(d);
  return c.reviews + c.learned + c.practiced;
}

/** One language's day, summed over devices: { reviews, learned, practiced, correct, repaired, goalMet }. */
export function getDay(lang, d = new Date()) {
  const raw = prog(lang).days[dayKey(d)];
  return { ...dayCounts(raw), repaired: !!raw?.repaired, goalMet: !!raw?.goalMet };
}

/** The raw day logs (per device). For streaks use streak()/isActive(), for numbers getDay(). */
export const getDays = (lang) => prog(lang).days;

export const isActive = (x) => !!x && (!!x.repaired || dayTotal(x) > 0);

/**
 * Today's daily goal counts once per language: the day remembers it was met
 * (merged by sync like "repaired"), so raising the goal later doesn't pay
 * again, and lowering it below today's total still credits today.
 */
function checkGoal(lang) {
  const d = prog(lang).days[dayKey()];
  if (!d || d.goalMet || dayTotal(d) < state.settings.dailyGoal) return;
  d.goalMet = true;
  save();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lisan:goal-reached', { detail: { lang } }));
}

export function logActivity(lang, delta) {
  const days = prog(lang).days;
  const d = (days[dayKey()] ||= {});
  const mine = ((d.dev ||= {})[deviceId()] ||= { reviews: 0, learned: 0, practiced: 0, correct: 0 });
  for (const [key, v] of Object.entries(delta)) if (DAY_FIELDS.includes(key)) mine[key] = (mine[key] || 0) + v;
  save();
  checkGoal(lang);
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lisan:activity', { detail: { lang, total: dayTotal(d) } }));
}

/** Mark a missed day as repaired so it keeps the streak alive. */
export function repairDay(lang, key) {
  const days = prog(lang).days;
  days[key] = { ...(days[key] || {}), repaired: true };
  save();
}

const hasCards = (progress) => Object.values(progress).some((p) => Object.values(p.cards || {}).some(live));
export const hasAnyProgress = () => hasCards(state.progress);

/** Consecutive active days ending today (or yesterday, if today has no activity yet). */
export function streak(lang, now = new Date()) {
  const days = prog(lang).days;
  const d = new Date(now);
  if (!isActive(days[dayKey(d)])) d.setDate(d.getDate() - 1);
  let n = 0;
  while (isActive(days[dayKey(d)])) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

// ---------- Backup, sync and deletion ----------

export function exportData() {
  return JSON.stringify({ app: 'lisan', version: 1, exported: new Date().toISOString(), ...state }, null, 2);
}

// Includes personal texts and settings, which a sync code intentionally omits.
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

function activateReplacement(next, value) {
  cancelExports();
  cancelWrites();
  state = next;
  json = value;
  jsonGen = ++gen;
  lastWrite = clock();
  setProblem(null);
}

// A full WebView can still read an older snapshot, which init() prefers.
// Drain earlier writes and keep that snapshot until Preferences confirms the
// replacement. A concurrent edit or erase takes precedence over it.
// The three things that are saved in one piece. Each has its whole sentence, so that a translation
// need not fit an English word into it.
const NOT_SAVED = {
  merge: T('Could not save the merge. Free some space and retry. Your progress is unchanged.'),
  backup: T('Could not save the backup. Free some space and retry. Your progress is unchanged.'),
  'language change': T('Could not save the language change. Free some space and retry. Your progress is unchanged.'),
};
const notSaved = (label) => tx(NOT_SAVED[label]);

async function commitInPreferences(next, value, label) {
  const revision = gen;
  const changed = () => wiped || revision !== gen;
  let attempted = false;
  try {
    await pendingMirror;
    if (changed()) throw new Error();
    attempted = true;
    await prefs.set({ key: KEY, value });
    if ((await prefs.get({ key: KEY })).value !== value || changed()) throw new Error();
    localStorage.removeItem(KEY);
    if (localStorage.getItem(KEY) !== null) throw new Error();
    activateReplacement(next, value);
    lastMirror = clock();
  } catch {
    if (attempted && !wiped) {
      // The bridge can reject after a write. Restore the current snapshot,
      // including any intervening edits, before letting ordinary saves resume.
      const current = serialized();
      try {
        await prefs.set({ key: KEY, value: current });
        if ((await prefs.get({ key: KEY })).value !== current) throw new Error();
      } catch {
        setProblem('full');
        throw new Error(tx('Could not verify device storage. Export your current progress before closing Verbuzo.'));
      }
    }
    if (changed()) throw new Error(label === 'merge'
      ? tx('Your progress changed. Check the code again before merging.')
      : tx('Your progress changed. Try the language change again.'));
    throw new Error(notSaved(label));
  }
}

// Commit an incoming snapshot before touching active progress or pending writes.
function commitReplacement(next, label) {
  if (wiped) throw new Error(tx('Reopen Verbuzo before importing progress.'));
  if (nativeCommit) throw new Error(tx('Wait for the current merge or language change to finish.'));
  const value = JSON.stringify(next);
  try { saveLocal(value); } catch (err) {
    if (wiped) throw new Error(tx('Reopen Verbuzo before importing progress.')); // erased in another tab
    if (prefs && (label === 'language change' || (label === 'merge' && isQuota(err)))) {
      nativeCommit = commitInPreferences(next, value, label).finally(() => {
        nativeCommit = null;
        flush(); // save any changes made while awaiting Preferences
      });
      return nativeCommit;
    }
    throw new Error(notSaved(label));
  }
  activateReplacement(next, value);
  mirrorDirty = !!prefs;
  mirrorNow();
}

// A course or speaker change reloads the language pack immediately. Keep the
// old choice active until a copy that will win on the next launch is saved.
export function setLanguageChoice(key, value) {
  let changes;
  if (key === 'speakAs' && ['m', 'f'].includes(value)) changes = { speakAs: value };
  else if (key === 'pair' && isObj(value) && language(value.lang) && language(value.from)) {
    changes = languagePair(state.settings, value);
  } else if ((key === 'lang' || key === 'from') && language(value)) {
    changes = languagePair(state.settings, { [key]: value });
  } else throw new Error('Unknown language setting.');
  const settings = { ...state.settings, ...changes };
  return commitReplacement({ ...state, settings }, 'language change');
}

/**
 * Inspect the full export before letting a file replace the current device.
 * Entries that cannot be read are counted by kind in `leftOut`, for the learner
 * to see before confirming; the rest can be restored.
 */
export function prepareRestore(text) {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) throw new Error(tx('Backup exceeds 32 MiB.'));
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!isObj(data) || data.app !== 'lisan' || data.version !== 1 || !isObj(data.settings) || !isObj(data.progress) ||
      ('lang' in data.settings && (typeof data.settings.lang !== 'string' || !Object.hasOwn(meta, data.settings.lang))) ||
      ('from' in data.settings && (!language(data.settings.from) || data.settings.from === (data.settings.lang ?? DEFAULTS.lang))) ||
      ('speakAs' in data.settings && !['m', 'f'].includes(data.settings.speakAs))) {
    throw new Error(tx('Choose a complete Verbuzo backup. Open sync codes in Sync between devices.'));
  }
  const next = fromData(data);
  const leftOut = progressFaults(data.progress, next.progress);
  const leave = (kind, n = 1) => { if (n > 0) leftOut[kind] = (leftOut[kind] || 0) + n; };
  if ('game' in data && !isObj(data.game)) leave('other');
  for (const [section, kind] of [['mine', 'mine'], ['words', 'words'], ['say', 'say'], ['skills', 'other']]) {
    if (!(section in data)) continue;
    if (!isObj(data[section])) { leave(kind); continue; }
    const list = section === 'mine' || section === 'words';
    for (const [lang, entries] of Object.entries(data[section])) {
      const kept = Object.hasOwn(next[section], lang) ? next[section][lang] : {};
      // A removed word is only a marker, and the app keeps the newest few hundred of them.
      const count = (all) => Object.values(all).filter((entry) => entry?.deleted !== true).length;
      if (!(list ? Array.isArray(entries) : isObj(entries))) leave(kind);
      else leave(kind, count(entries) - count(kept));
    }
  }
  const readable = [...Object.values(next.progress).flatMap((p) => [p.cards, p.days, p.fav, p.notes]),
    ...[next.mine, next.words, next.say, next.skills].flatMap((all) => Object.values(all))]
    .some((rows) => Object.keys(rows || {}).length);
  if (!readable && Object.keys(leftOut).length) throw new Error(tx('Nothing in this backup is readable. Your progress is unchanged.'));
  const cards = Object.values(next.progress).flatMap((entry) => Object.values(entry.cards || {}));
  const active = (items) => items.filter((item) => !item.deleted).length;
  return {
    lang: next.settings.lang,
    from: next.settings.from,
    speakAs: next.settings.speakAs,
    cards: active(cards),
    words: active(Object.values(next.words).flat()),
    texts: Object.values(next.mine).flat().length,
    leftOut,
    restore() { commitReplacement(next, 'backup'); },
  };
}

/** Convert older raw snapshots for migration. File imports go through prepareRestore. */
export function importData(text) {
  let d;
  try { d = JSON.parse(text); } catch { d = null; }
  if (!isObj(d) || !isObj(d.progress)) throw new Error(tx('That file is not a Verbuzo backup.'));
  state = fromData(d);
  cancelExports();
  save();
  flush();
}

/**
 * Clear one language's progress. The reset time is kept so that a later sync
 * can't bring back cards and days from before it (see sync.js). Today keeps
 * its "goal met" flag, so resetting can't earn today's daily goal twice.
 */
export function resetProgress(lang) {
  cancelExports();
  const k = dayKey();
  const met = !!state.progress[lang]?.days?.[k]?.goalMet;
  // Saved words and phrases are a phrasebook, not progress: they stay.
  const fav = state.progress[lang]?.fav;
  const notes = state.progress[lang]?.notes;
  state.progress[lang] = { cards: {}, days: met ? { [k]: { goalMet: true } } : {}, resetAt: Date.now(), ...(fav ? { fav } : {}), ...(notes ? { notes } : {}) };
  if (state.skills && Object.hasOwn(state.skills, lang)) delete state.skills[lang]; // how the answers went is progress
  save();
  flush();
}

/**
 * "Erase all data": every language's progress, game state, settings, the
 * device id and the sync log - in localStorage and in the native mirror.
 * The caller reloads the app afterwards.
 */
function beginErase() {
  discardProgressRead();
  cancelExports({ erase: true });
  wiped = true;
  state = fresh();
  memDeviceId = null;
  cancelWrites();
  gen++;
  json = '';
}

export const erasurePending = () => wiped;

export async function deleteAllData() {
  beginErase();
  // Avoid a delayed Preferences.set writing old progress back after removal.
  // Each marker gets a second attempt: one transient failure in each store
  // must not leave old progress in one copy and no marker in either.
  const markLocal = () => {
    try { localStorage.setItem(KEY, ERASING); return localStorage.getItem(KEY) === ERASING; } catch { return false; }
  };
  const markNative = async () => {
    try { await prefs.set({ key: KEY, value: ERASING }); return true; } catch { return false; }
  };
  if (!markLocal()) markLocal();
  await Promise.allSettled([pendingMirror, nativeCommit]);
  if (prefs && !(await markNative())) await markNative();

  let failed = false;
  try {
    const keys = new Set([DEVICE_KEY, LOG_KEY, BACKUP_KEY, PERSIST_KEY]);
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('lisan:') && k !== KEY) keys.add(k);
    }
    for (const key of keys) {
      try {
        localStorage.removeItem(key);
        if (localStorage.getItem(key) !== null) failed = true;
      } catch { failed = true; }
    }
  } catch { failed = true; }
  if (!(await clearOldExports({ all: true }))) failed = true; // an export copy is still in the app's folder
  // If the local marker could not be written, first remove the old local
  // snapshot. Keep the native marker in place if that too is blocked.
  try {
    const local = localStorage.getItem(KEY);
    if (local !== null && local !== ERASING) {
      localStorage.removeItem(KEY);
      if (localStorage.getItem(KEY) !== null) failed = true;
    }
  } catch { failed = true; }
  // Only remove the local marker after the native copy is confirmed absent.
  if (!failed && prefs) {
    try {
      await prefs.remove({ key: KEY });
      if ((await prefs.get({ key: KEY })).value !== null) failed = true;
    } catch { failed = true; }
  }
  if (!failed) {
    try {
      localStorage.removeItem(KEY);
      if (localStorage.getItem(KEY) !== null) failed = true;
    } catch { failed = true; }
  }
  if (failed) throw new Error(tx('Some data could not be erased. Check device storage and retry.'));
}

/** Everything that sync carries between devices, tombstones included (no settings - those stay per device). */
export const syncData = () => ({ progress: state.progress, game: state.game, words: state.words || {} });

/**
 * Replace progress and game state with a merged version (see sync.js).
 * Callers using requireSave must await this before reporting success. A full
 * native WebView needs an asynchronous write and readback through Preferences.
 */
export function applySync({ progress, game, words }, { requireSave = false } = {}) {
  const clean = sanitize({ progress, game }, { device: deviceId() }); // already clean; this is only a safety net
  if (words) clean.words = cleanOwnWords(words); // older callers omit the list
  if (requireSave) {
    const settings = { ...state.settings };
    if (hasCards(clean.progress)) settings.onboarded = true;
    const saved = commitReplacement({ ...state, ...clean, settings }, 'merge');
    if (saved) return saved.then(() => Object.keys(state.progress).forEach(checkGoal));
  } else {
    Object.assign(state, clean);
    if (hasAnyProgress()) state.settings.onboarded = true;
    save();
    flush();
  }
  // Work done on the other device today may complete today's goal here.
  Object.keys(state.progress).forEach(checkGoal);
}

/** A short, device-only log of syncs (never synced or exported itself). */
export function syncLog(entry) {
  let log = [];
  try { log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch { /* ignore */ }
  if (!Array.isArray(log)) log = [];
  if (entry && !wiped) {
    log = [{ ...entry, at: Date.now() }, ...log].slice(0, 10);
    try { checkWebProfile(); localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* ignore */ }
  }
  return log;
}

/** Remember that a backup file has just been saved somewhere else. */
export function noteBackup(at = Date.now()) {
  if (wiped) return;
  try { checkWebProfile(); localStorage.setItem(BACKUP_KEY, String(at)); } catch { /* blocked: the reminder simply stays */ }
}
/**
 * Most recent full export on this device. A code can be created without ever
 * leaving the device and omits settings, pronunciation edits and saved texts.
 */
export function lastBackup() {
  let at = 0;
  try { at = Number(localStorage.getItem(BACKUP_KEY)) || 0; } catch { at = 0; }
  return Number.isFinite(at) && at > 0 ? at : null;
}

function cancelWrites() {
  clearTimeout(writeTimer);
  clearTimeout(mirrorTimer);
  writeTimer = mirrorTimer = null;
  dirty = mirrorDirty = false;
  queuedMirror = null;
}

/** Tests only: start from a clean in-memory state (nothing waiting to be written). */
export function _resetAll() {
  wiped = false;
  webProfile = null;
  webSaved = false;
  state = fresh();
  cancelWrites();
  lastWrite = lastMirror = -Infinity;
  problem = null;
  gen++;
}
