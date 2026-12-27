import { tx } from './moreLabels.js';
// Device-to-device sync without a server.
//
// Progress is packed into a "sync code" (or a file containing the same code)
// that the learner moves between their own devices themselves - clipboard,
// AirDrop / Nearby Share, a note to self, their own cloud drive. Verbuzo never
// uploads anything. With a passphrase (at least 8 characters), the code is
// end-to-end encrypted (PBKDF2-SHA-256 → AES-GCM-256), so whatever carries it
// only sees ciphertext.
//
// Code format: LISAN1.<flags>.<base64url data>. Flags: z = deflate-raw
// compressed, e = encrypted, k = the key was derived with 600 000 PBKDF2
// iterations. Codes from older builds have "e" without "k" (210 000 iterations,
// and any passphrase length); they still decode.
//
// Everything that arrives from outside - a sync code, a backup file via
// store.prepareRestore, and the saved data when the app starts - goes through
// sanitize() first: only finite, non-negative numbers survive (XP and counters
// are clamped), cards, days, goals and weeks must have the right shape, unsafe
// keys are dropped, and data in older formats (flat day tallies, top-level XP)
// is converted. Inflated codes are capped at 16 MB.
//
// Receiving a code *merges* it with this device's progress instead of
// overwriting it, so syncing in either order, or repeatedly, is safe:
//  - words: the card with the newest stamp wins (its last review, or when it
//    was marked or unmarked). Unmarking a word leaves a {deleted, last}
//    tombstone, so the removal travels too.
//  - "Reset progress" clears one language on this device only and stamps it
//    (resetAt): cards older than that and daily logs from before that day are
//    left out when codes from other devices are merged here, so a sync can't
//    undo the reset. The other devices keep their own progress.
//  - daily logs: kept per device (days[k].dev[deviceId]) and added up when
//    read; a merge takes the larger count per device, per field. The day's
//    "repaired" and "goalMet" flags are kept if either side has them. Older
//    builds kept one flat tally per day and merged it with max(), so after a
//    sync two devices hold copies of the same numbers: those tallies share one
//    slot (OLD_DEV) that is still merged with max(), never added up twice.
//  - XP & counters: kept per device and added up (each device's own numbers
//    only grow, so taking the larger value per device never double-counts)
//  - personal goals: the most recently set one (removing a goal stores a
//    {removed, set} tombstone). For the same goal, the copy completed first
//    wins, so a goal another device already finished is not paid again.
//  - achievements, alphabet letters, well-spoken words, challenge completions:
//    union
//  - grammar lessons and Read & Listen texts: the best score per lesson / text
//  - saved words and phrases (★, progress[lang].fav): per entry, the newest
//    stamp wins; unsaving leaves a {deleted, last} tombstone, like a card
//  - the last topic started (progress[lang].lastCat, for "Continue"): the
//    newest one
// Older builds read the codes of this one only partly (they don't know
// tombstones or per-device day logs), so every device should be updated.

export const PREFIX = 'LISAN1';
const ITERATIONS = 600000; // OWASP's figure for PBKDF2-HMAC-SHA-256 (flag "k")
const OLD_ITERATIONS = 210000; // encrypted codes made before the "k" flag
export const MIN_PASSPHRASE = 8;
const CODE_RE = /LISAN1\.([a-z-]+)\.([A-Za-z0-9_-]+)/;
const MAX_CODE = 4_000_000; // base64 characters (~3 MB): far above any real code
// Enough room for the longest code, line wrapping and surrounding message text.
const MAX_INPUT = 5 * 1024 * 1024;
const MAX_JSON = 16 * 1024 * 1024; // bytes once inflated: stops "zip bombs"

export class SyncError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Long enough to be worth encrypting with (counted in characters, not bytes). */
export const passphraseOk = (p) => [...String(p || '').trim()].length >= MIN_PASSPHRASE;

// ---------- bytes <-> base64url ----------

function toB64url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** Run bytes through a (de)compression stream, giving up once the output passes `limit`. */
async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new SyncError('too-big', tx('This sync code is far too large to be Verbuzo progress.'));
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
// Some WebViews expose the constructors but only accept gzip or deflate.
export function canCompress() {
  try {
    new CompressionStream('deflate-raw');
    new DecompressionStream('deflate-raw');
    return true;
  } catch { return false; }
}

async function keyFrom(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

// ---------- encode / decode ----------

/**
 * Pack a payload into a sync code.
 * @param {object} payload  { device, at, progress, game }
 * @param {{ passphrase?: string, compress?: boolean }} [opts]  a passphrase must have MIN_PASSPHRASE+ characters
 */
export async function encode(payload, { passphrase = '', compress = true } = {}) {
  if (passphrase && !passphraseOk(passphrase)) {
    throw new SyncError('weak-passphrase', tx('Use a passphrase of at least {0} characters.', MIN_PASSPHRASE));
  }
  let bytes = new TextEncoder().encode(JSON.stringify({ app: 'lisan', v: 1, ...payload }));
  if (bytes.length > MAX_JSON) throw new SyncError('too-big', tx('Progress is too large for a code. Save a full backup instead.'));
  let flags = '';
  if (compress && canCompress()) {
    bytes = await pipe(bytes, new CompressionStream('deflate-raw'));
    flags += 'z';
  }
  if (passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await keyFrom(passphrase, salt, ITERATIONS);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    bytes = new Uint8Array(salt.length + iv.length + ct.length);
    bytes.set(salt, 0);
    bytes.set(iv, salt.length);
    bytes.set(ct, salt.length + iv.length);
    flags += 'ek';
  }
  const data = toB64url(bytes);
  if (data.length > MAX_CODE) throw new SyncError('too-big', tx('Progress is too large for a code. Save a full backup instead.'));
  return `${PREFIX}.${flags || '-'}.${data}`;
}

function checkSize(size) {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_INPUT) {
    throw new SyncError('too-big', tx('Choose a sync file or paste a message under 5 MiB.'));
  }
}

export async function readSyncFile(file) {
  checkSize(file.size);
  return file.text();
}

/** Find a sync code inside pasted text (chat apps may add line breaks or extra words). */
export function extractCode(text) {
  if (typeof text !== 'string' || text.length > MAX_INPUT) return null;
  const m = text.replace(/\s+/g, '').match(CODE_RE);
  return m ? { flags: m[1], data: m[2] } : null;
}

export const isEncrypted = (text) => !!extractCode(text)?.flags.includes('e');

/** Read a sync code. The result is sanitized: { app, device, at, progress, game }. */
export async function decode(text, { passphrase = '' } = {}) {
  if (typeof text === 'string') checkSize(text.length);
  const found = extractCode(text);
  if (!found) throw new SyncError('invalid', tx('That doesn’t look like a Verbuzo sync code.'));
  if (found.data.length > MAX_CODE) throw new SyncError('too-big', tx('This sync code is far too large to be Verbuzo progress.'));
  let bytes;
  try { bytes = fromB64url(found.data); } catch { throw new SyncError('invalid', tx('The sync code is incomplete or damaged.')); }
  if (found.flags.includes('e')) {
    if (!passphrase) throw new SyncError('needs-passphrase', tx('This sync code is protected - enter its passphrase.'));
    try {
      const key = await keyFrom(passphrase, bytes.subarray(0, 16), found.flags.includes('k') ? ITERATIONS : OLD_ITERATIONS);
      bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(16, 28) }, key, bytes.subarray(28)));
    } catch {
      throw new SyncError('wrong-passphrase', tx('Wrong passphrase (or the code was cut off).'));
    }
  }
  if (found.flags.includes('z')) {
    if (!canCompress()) throw new SyncError('unsupported', tx('This device can’t read a compressed code. Create a new code on the other device with “Compress code” off.'));
    try {
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_JSON);
    } catch (e) {
      if (e instanceof SyncError) throw e;
      throw new SyncError('invalid', tx('The sync code is incomplete or damaged.'));
    }
  }
  if (bytes.length > MAX_JSON) throw new SyncError('too-big', tx('This sync code is far too large to be Verbuzo progress.'));
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new SyncError('invalid', tx('The sync code is incomplete or damaged.')); }
  if (!isObj(payload) || payload.app !== 'lisan' || !isObj(payload.progress)) throw new SyncError('invalid', tx('That isn’t Verbuzo progress.'));
  const device = okKey(payload.device) ? payload.device : 'other';
  return { app: 'lisan', device, at: num(payload.at, MAX_TIME) ?? null, ...sanitize(payload, { device }), words: cleanOwnWords(payload.words) };
}

// ---------- sanitizing ----------

const MAX_XP = 1e9;
const MAX_COUNT = 1e7;
const MAX_TIME = 8.64e15; // the largest valid Date
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LANG_RE = /^[a-z]{2,3}$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/; // achievement and challenge ids
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const DAY_FIELDS = ['reviews', 'learned', 'practiced', 'correct'];
/** The day-log slot for tallies from builds before per-device logs (device ids never contain "_"). */
export const OLD_DEV = '_old';

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
/** Keys that are safe to use as property names in plain objects. */
const okKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 200 && !BAD_KEYS.has(k);
/** A finite number in [0, max], or undefined. */
const num = (x, max = MAX_COUNT) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.min(x, max) : undefined);
/** Own [key, value] pairs with safe keys, at most `max` of them. */
const pairs = (o, max = 50000) => (isObj(o) ? Object.entries(o).filter(([k]) => okKey(k)).slice(0, max) : []);
/** A list of short, unique strings. */
const strList = (a, max = 50000, test = (s) => s.length <= 200) =>
  (Array.isArray(a) ? [...new Set(a.filter((s) => typeof s === 'string' && s && test(s)))].slice(0, max) : []);

function numMap(o, max = MAX_COUNT) {
  const out = {};
  for (const [k, v] of pairs(o, 1000)) { const n = num(v, max); if (n !== undefined) out[k] = n; }
  return out;
}

/** A word's card: finite scheduling fields, or a {deleted, last} tombstone. Anything else is dropped. */
function sanitizeCard(c) {
  if (!isObj(c)) return null;
  if (c.deleted === true) {
    const last = num(c.last, MAX_TIME);
    return last === undefined ? null : { deleted: true, last };
  }
  const ease = num(c.ease, 10);
  const interval = num(c.interval, 36500);
  const reps = num(c.reps);
  const due = num(c.due, MAX_TIME);
  if (ease === undefined || interval === undefined || reps === undefined || due === undefined) return null;
  const out = { ...extraFields(c), ease, interval, reps, lapses: num(c.lapses) ?? 0, due };
  const added = num(c.added, MAX_TIME);
  if (added !== undefined) out.added = added;
  const last = num(c.last, MAX_TIME);
  out.last = last ?? null;
  if (typeof c.known === 'boolean') out.known = c.known;
  return out;
}

/** Card fields this build doesn't know about yet: kept if they are simple values. */
function extraFields(c) {
  const out = {};
  for (const [k, v] of pairs(c, 30)) {
    if (['ease', 'interval', 'reps', 'lapses', 'due', 'added', 'last', 'known', 'deleted'].includes(k)) continue;
    if (typeof v === 'boolean' || (typeof v === 'string' && v.length <= 100)) out[k] = v;
    else if (num(v, MAX_TIME) !== undefined) out[k] = num(v, MAX_TIME);
  }
  return out;
}

/** One device's tallies for a day, or null when it has none. */
function tally(t) {
  const out = {};
  for (const f of DAY_FIELDS) { const n = num(t?.[f], 1e6); if (n !== undefined) out[f] = n; }
  return Object.keys(out).length ? out : null;
}

const maxTally = (a, b) => {
  if (!a) return { ...b };
  const out = { ...a };
  for (const f of DAY_FIELDS) if (b[f] !== undefined) out[f] = Math.max(out[f] || 0, b[f]);
  return out;
};

const tallyTotal = (t) => (t.reviews || 0) + (t.learned || 0) + (t.practiced || 0);

/**
 * A day log: { dev: { deviceId: tallies }, repaired?, goalMet? }. Days from
 * older builds have the tallies at the top level. Those builds merged them
 * with max(), so they may already include another device's work: they go into
 * the shared OLD_DEV slot (see the top of this file). Those builds also paid
 * the daily goal without recording it, so `legacyGoalMet` says whether that
 * already happened.
 */
function sanitizeDay(d, legacyGoalMet) {
  if (!isObj(d)) return null;
  const dev = {};
  for (const [id, t] of pairs(d.dev, 200)) { const s = tally(t); if (s) dev[id] = s; }
  const flat = tally(d);
  const out = {};
  if (flat) dev[OLD_DEV] = maxTally(dev[OLD_DEV], flat);
  if (Object.keys(dev).length) out.dev = dev;
  if (d.repaired === true) out.repaired = true;
  if (d.goalMet === true || (flat && legacyGoalMet(tallyTotal(flat)))) out.goalMet = true;
  return Object.keys(out).length ? out : null;
}

function sanitizeProgress(progress, legacyGoalMet) {
  const out = {};
  for (const [code, p] of pairs(progress, 50)) {
    if (!LANG_RE.test(code) || !isObj(p)) continue;
    const cards = {};
    for (const [id, c] of pairs(p.cards)) { const s = sanitizeCard(c); if (s) cards[id] = s; }
    const days = {};
    for (const [k, d] of pairs(p.days, 20000)) {
      if (!DATE_RE.test(k)) continue;
      const s = sanitizeDay(d, (total) => legacyGoalMet(k, total));
      if (s) days[k] = s;
    }
    out[code] = { cards, days };
    // A reset can't be in the future: one that was would keep out everything learned until then.
    const resetAt = num(p.resetAt, Date.now());
    if (resetAt) out[code].resetAt = resetAt;
    const fav = {};
    for (const [id, f] of pairs(p.fav, 20000)) { const s = sanitizeFav(f); if (s) fav[id] = s; }
    if (Object.keys(fav).length) out[code].fav = fav;
    const notes = {};
    for (const [id, n] of pairs(p.notes, 20000)) { const s = sanitizeNote(n); if (s) notes[id] = s; }
    if (Object.keys(notes).length) out[code].notes = notes;
    const lastCat = sanitizeLastCat(p.lastCat);
    if (lastCat) out[code].lastCat = lastCat;
  }
  return out;
}

// A merge can ignore an unreadable row. Replacing an entire profile must not do
// so in silence: even one dropped card or tombstone is lost on the next save.
// Check the sanitizer's result so its limits, legacy conversions and key rules
// remain the same for backups and both native snapshots.
/** The rows of `raw` that `clean` lost or could keep only in part, by kind: { cards, days, fav, notes, other }. */
export function progressFaults(raw, clean) {
  const faults = {};
  const fault = (kind, n = 1) => { if (n) faults[kind] = (faults[kind] || 0) + n; };
  if (!isObj(raw)) { fault('other'); return faults; }
  const intactTally = (row) => DAY_FIELDS.every((k) => row[k] === undefined || num(row[k]) !== undefined);
  const intact = {
    cards: (card) => {
      if (card.deleted !== undefined && typeof card.deleted !== 'boolean') return false;
      return card.deleted || !((card.last != null && num(card.last, MAX_TIME) === undefined) ||
        (card.added !== undefined && num(card.added, MAX_TIME) === undefined) ||
        (card.lapses !== undefined && num(card.lapses) === undefined) ||
        (card.known !== undefined && typeof card.known !== 'boolean'));
    },
    days: (day, kept) => intactTally(day) && (day.dev === undefined || (isObj(day.dev) &&
      Object.entries(day.dev).every(([id, row]) => Object.hasOwn(kept.dev || {}, id) && isObj(row) && intactTally(row)))),
    fav: () => true,
    notes: () => true,
  };
  for (const [code, p] of Object.entries(raw)) {
    const kept = Object.hasOwn(clean, code) ? clean[code] : null;
    let rows = 0;
    for (const kind of Object.keys(intact)) {
      const map = p?.[kind];
      if (map === undefined) continue;
      if (!isObj(map)) { fault(kind); rows++; continue; }
      const bad = Object.entries(map).filter(([id, row]) => !Object.hasOwn(kept?.[kind] || {}, id) || !intact[kind](row, kept[kind][id])).length;
      fault(kind, bad);
      rows += bad;
    }
    if (!kept) { if (!rows) fault('other'); continue; }
    if (p.resetAt !== undefined && num(p.resetAt, MAX_TIME) === undefined) fault('other');
    if (p.lastCat != null && !kept.lastCat) fault('other');
  }
  return faults;
}

/** Whether `clean` kept every row of `raw`, whole. */
export const progressIntact = (raw, clean) => !Object.keys(progressFaults(raw, clean)).length;

/** A saved entry: { last }, or a { deleted, last } tombstone once it was unsaved. */
function sanitizeFav(f) {
  if (!isObj(f)) return null;
  const last = num(f.last, MAX_TIME);
  if (last === undefined) return null;
  return f.deleted === true ? { deleted: true, last } : { last };
}

/** How long a learner's note on an entry may be. */
export const NOTE_MAX = 300;
/** One line of text, trimmed to NOTE_MAX. */
export const noteText = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX).trim() : '');
/** A learner's note on an entry: { text, last }, or a { deleted, last } tombstone once removed. */
function sanitizeNote(n) {
  if (!isObj(n)) return null;
  const last = num(n.last, MAX_TIME);
  if (last === undefined) return null;
  if (n.deleted === true) return { deleted: true, last };
  const text = noteText(n.text);
  return text ? { text, last } : null;
}

/** The topic of the last lesson started: { id, at }. */
function sanitizeLastCat(x) {
  if (!isObj(x) || !okKey(x.id) || x.id.length > 60) return null;
  return { id: x.id, at: num(x.at, MAX_TIME) ?? 0 };
}

function devEntry(d) {
  return { xp: num(d?.xp, MAX_XP) ?? 0, xpBy: numMap(d?.xpBy, MAX_XP), c: numMap(d?.c) };
}

const maxDev = (a, b) => (a ? { xp: Math.max(a.xp, b.xp), xpBy: maxMap(a.xpBy, b.xpBy), c: maxMap(a.c, b.c) } : b);

function sanitizeGoal(x) {
  if (!isObj(x)) return null;
  const set = num(x.set, MAX_TIME) ?? 0;
  if (x.removed === true) return { removed: true, set };
  const words = Math.round(num(x.words, 1e5) ?? 0);
  if (words < 1) return null;
  return {
    words,
    by: typeof x.by === 'string' && DATE_RE.test(x.by) ? x.by : null,
    set,
    doneAt: num(x.doneAt, MAX_TIME) || null,
  };
}

function sanitizeWeek(w, device) {
  if (!isObj(w) || typeof w.key !== 'string' || !DATE_RE.test(w.key)) return undefined;
  // Very old builds kept one progress map; newer ones keep one per device.
  const p = isObj(w.p) && Object.values(w.p).some((v) => typeof v === 'number') ? { [device]: w.p } : w.p;
  const perDev = {};
  for (const [id, m] of pairs(p, 200)) if (isObj(m)) perDev[id] = numMap(m, MAX_XP);
  const done = {};
  for (const [id, v] of pairs(w.done, 100)) if (ID_RE.test(id) && v === true) done[id] = true;
  return {
    key: w.key,
    picks: strList(w.picks, 3, (s) => ID_RE.test(s)),
    p: perDev,
    done,
    goalDays: strList(w.goalDays, 7, (s) => DATE_RE.test(s)),
  };
}

function sanitizeGame(g, device) {
  if (!isObj(g)) return {};
  const out = { dev: {} };
  for (const [id, d] of pairs(g.dev, 200)) if (isObj(d)) out.dev[id] = devEntry(d);
  // Before per-device counters, XP and counters sat at the top level.
  if (g.xp !== undefined || isObj(g.c) || isObj(g.xpBy)) out.dev[device] = maxDev(out.dev[device], devEntry(g));
  out.letters = {};
  for (const [lang, list] of pairs(g.letters, 50)) out.letters[lang] = strList(list, 1000, (s) => s.length <= 20);
  out.unlocked = {};
  for (const [id, at] of pairs(g.unlocked, 500)) { const t = num(at, MAX_TIME); if (ID_RE.test(id) && t !== undefined) out.unlocked[id] = t; }
  out.unseen = strList(g.unseen, 500).filter((id) => Object.hasOwn(out.unlocked, id));
  out.goals = {};
  for (const [lang, goal] of pairs(g.goals, 50)) { const s = sanitizeGoal(goal); if (s) out.goals[lang] = s; }
  out.grammar = {};
  for (const [lang, lessons] of pairs(g.grammar, 50)) out.grammar[lang] = numMap(lessons, 1);
  // Read & Listen: best comprehension score (0..1) per text, like grammar.
  out.texts = {};
  for (const [lang, texts] of pairs(g.texts, 50)) out.texts[lang] = numMap(texts, 1);
  const week = sanitizeWeek(g.week, device);
  if (week) out.week = week;
  if (isObj(g.spoken) && typeof g.spoken.day === 'string' && (DATE_RE.test(g.spoken.day) || g.spoken.day === '')) {
    out.spoken = { day: g.spoken.day, ids: strList(g.spoken.ids, 5000), best: numMap(g.spoken.best, 1) };
  }
  if (isObj(g.said)) out.said = { great: strList(g.said.great), perfect: strList(g.said.perfect) };
  // Today's quests (game.js): only a well-formed day is kept; anything else starts the day afresh.
  const d = g.daily;
  if (isObj(d) && typeof d.day === 'string' && DATE_RE.test(d.day) && Array.isArray(d.picks) && d.picks.length === 3 && d.picks.every((x) => typeof x === 'string' && ID_RE.test(x))) {
    const done = {};
    for (const [id, v] of pairs(d.done, 10)) if (v === true && ID_RE.test(id)) done[id] = true;
    out.daily = { day: d.day, picks: [...d.picks], p: numMap(d.p, 1e6), done, chest: ['ready', 'open'].includes(d.chest) ? d.chest : '' };
  }
  return out;
}

/**
 * Clean data that came from outside (a sync code or a backup) and convert
 * older formats. `device` owns any XP and challenge progress from before
 * per-device counters (old day tallies go to OLD_DEV); `dailyGoal`, when
 * known, tells which old days already met the goal (otherwise the data's own
 * weekly goal days are used).
 * @returns {{ progress, game }}
 */
export function sanitize(data, { device, dailyGoal } = {}) {
  const dev = okKey(device) ? device : 'other';
  const game = sanitizeGame(data?.game, dev);
  const goalDays = game.week?.goalDays || [];
  const legacyGoalMet = (key, total) => (num(dailyGoal) ? total >= dailyGoal : goalDays.includes(key));
  return { progress: sanitizeProgress(data?.progress, legacyGoalMet), game };
}

// ---------- The learner's own words ("My words") ----------
// { lang: [entry] } in the order the words were added. An entry is
// { id, tr, en, read, note, at, last } - `at` when it was added, `last` when it
// last changed - or, once deleted, a { id, deleted, last } tombstone, so the
// deletion wins over an older copy on another device.
export const OWN_WORDS_MAX = 300; // words per language
export const OWN_WORD_LIMITS = { tr: 80, en: 120, read: 120, note: 200 }; // characters per field
const OWN_WORD_ID = /^mw-[a-z0-9]{1,12}$/;
const oneLine = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max).trim() : '');
/** { tr, en, read, note } trimmed to one line each and to their limits. */
export const ownWordFields = (w) => Object.fromEntries(Object.entries(OWN_WORD_LIMITS).map(([k, max]) => [k, oneLine(w?.[k], max)]));
const time = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);

/** Own words from stored, imported or synced data, checked entry by entry. */
export function cleanOwnWords(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [lang, list] of Object.entries(raw)) {
    if (BAD_KEYS.has(lang) || !/^[a-z]{2,3}$/.test(lang) || !Array.isArray(list)) continue;
    const seen = new Set();
    const words = [];
    let live = 0;
    let gone = 0;
    for (const w of list) {
      if (!isObj(w) || typeof w.id !== 'string' || !OWN_WORD_ID.test(w.id) || seen.has(w.id)) continue;
      if (w.deleted === true) {
        if (gone++ >= OWN_WORDS_MAX) continue;
        seen.add(w.id);
        words.push({ id: w.id, deleted: true, last: time(w.last) });
        continue;
      }
      const fields = ownWordFields(w);
      if (!fields.tr || !fields.en || live >= OWN_WORDS_MAX) continue;
      live++;
      seen.add(w.id);
      const at = time(w.at);
      words.push({ id: w.id, ...fields, at, last: Math.max(time(w.last), at) });
    }
    if (words.length) out[lang] = words;
  }
  return out;
}

/**
 * Combine two (clean) lists of own words: for a word both have, the copy that
 * changed last wins - a deletion included; words only the other device has are
 * added after this device's. Neither argument is changed.
 * @returns {{ words, added, updated, removed }} - the counts are what changes on this device.
 */
export function mergeOwnWords(local = {}, remote = {}) {
  const words = {};
  let added = 0; let updated = 0; let removed = 0;
  const same = (a, b) => Object.keys(OWN_WORD_LIMITS).every((k) => a[k] === b[k]);
  for (const lang of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const theirs = new Map((remote[lang] || []).map((w) => [w.id, w]));
    const list = [];
    for (const w of local[lang] || []) {
      const r = theirs.get(w.id);
      theirs.delete(w.id);
      if (!r || r.last <= w.last) { list.push(w); continue; }
      list.push(r);
      if (r.deleted) { if (!w.deleted) removed++; } else if (w.deleted) added++; else if (!same(r, w)) updated++;
    }
    for (const r of theirs.values()) {
      list.push(r);
      if (!r.deleted) added++;
    }
    let live = 0;
    const kept = list.filter((w) => w.deleted || ++live <= OWN_WORDS_MAX).map((w) => ({ ...w }));
    if (kept.length) words[lang] = kept;
  }
  return { words, added, updated, removed };
}

// ---------- merge ----------

const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
export const stamp = (card) => card?.last ?? card?.added ?? 0;

/** YYYY-MM-DD in local time (the same as store.dayKey). */
function dayKeyOf(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Two copies of one day: per device, the larger count per field; flags from either. */
function mergeDay(a, b) {
  if (!a) return clone(b);
  const out = clone(a);
  for (const [id, t] of Object.entries(b.dev || {})) (out.dev ||= {})[id] = maxTally(out.dev[id], t);
  if (b.repaired) out.repaired = true;
  if (b.goalMet) out.goalMet = true;
  return out;
}

// Card fields are scalar. Sort keys so property insertion order cannot break a tie.
function preferIncomingCard(local, remote) {
  const delta = stamp(remote) - stamp(local);
  if (delta !== 0) return delta > 0;
  if (!!remote.deleted !== !!local.deleted) return !!remote.deleted;
  if ((remote.reps || 0) !== (local.reps || 0)) return (remote.reps || 0) > (local.reps || 0);
  const key = (card) => JSON.stringify(card, Object.keys(card).sort());
  return key(remote) > key(local);
}

/**
 * Merge one language's progress. Only this device's own reset (local.resetAt)
 * filters anything: the other device's cards and days from before it are left
 * out (counted as `skipped`), and a reset made on the other device never
 * deletes progress here - the confirm dialog promises "on this device".
 * Returns { cards, days, resetAt?, added, updated, removed, skipped }.
 */
function mergeLang(local = {}, remote = {}) {
  const resetAt = local.resetAt || 0;
  const resetDay = resetAt ? dayKeyOf(resetAt) : '';
  const cards = clone(local.cards || {});
  let added = 0;
  let updated = 0;
  let removed = 0;
  let skipped = 0;
  for (const [id, rc] of Object.entries(remote.cards || {})) {
    const lc = cards[id];
    const had = !!lc && !lc.deleted;
    if (stamp(rc) < resetAt) { if (!rc.deleted && !had) skipped++; continue; }
    if (lc && !preferIncomingCard(lc, rc)) continue;
    cards[id] = clone(rc); // tombstones are kept too, so the removal reaches other devices
    if (rc.deleted) { if (had) removed++; } else if (had) updated++; else added++;
  }
  const days = clone(local.days || {});
  for (const [k, d] of Object.entries(remote.days || {})) if (k >= resetDay) days[k] = mergeDay(days[k], d);
  // Saved entries: the newest stamp wins (a tombstone on a tie, so either
  // merge order agrees). A reset doesn't touch them: they aren't progress.
  const fav = clone(local.fav || {});
  let savedAdded = 0;
  let savedRemoved = 0;
  for (const [id, rf] of Object.entries(remote.fav || {})) {
    const lf = fav[id];
    if (!lf || rf.last > lf.last || (rf.last === lf.last && rf.deleted && !lf.deleted)) {
      const wasSaved = !!lf && !lf.deleted;
      if (!rf.deleted && !wasSaved) savedAdded++;
      else if (rf.deleted && wasSaved) savedRemoved++;
      fav[id] = clone(rf);
    }
  }
  // The learner's notes on entries: like saved entries, the newest wins and a reset leaves them.
  const notes = clone(local.notes || {});
  let notesChanged = 0;
  for (const [id, rn] of Object.entries(remote.notes || {})) {
    const ln = notes[id];
    if (!ln || rn.last > ln.last || (rn.last === ln.last && rn.deleted && !ln.deleted)) {
      if (!(rn.deleted && (!ln || ln.deleted)) && rn.text !== ln?.text) notesChanged++;
      notes[id] = clone(rn);
    }
  }
  const lastCat = newerLastCat(local.lastCat, remote.lastCat);
  return {
    cards, days, ...(resetAt ? { resetAt } : {}),
    ...(Object.keys(fav).length ? { fav } : {}), ...(Object.keys(notes).length ? { notes } : {}), ...(lastCat ? { lastCat: clone(lastCat) } : {}),
    added, updated, removed, skipped, savedAdded, savedRemoved, notesChanged,
  };
}

/** The more recent of two "last topic" stamps (on a tie, the smaller id, so either merge order agrees). */
function newerLastCat(a, b) {
  if (!a || !b) return a || b || null;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  return a.id <= b.id ? a : b;
}

function maxMap(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(num(out[k]) ?? 0, num(v) ?? 0);
  return out;
}

const union = (a = [], b = []) => [...new Set([...a, ...b])];

/** True when goal copy `a` should replace `b`: newer set wins; for the same goal, the copy completed first. */
function goalWins(a, b) {
  if (!b) return true;
  if ((a.set || 0) !== (b.set || 0)) return (a.set || 0) > (b.set || 0);
  return (a.doneAt || Infinity) < (b.doneAt || Infinity);
}

/** Merge game state (see the rules at the top of this file). Expects sanitized input. */
export function mergeGame(local = {}, remote = {}) {
  const out = clone(local) || {};
  // per-device XP & counters: take the larger value per device, per field
  out.dev = clone(local.dev) || {};
  for (const [id, rd] of Object.entries(remote.dev || {})) {
    const ld = out.dev[id] || {};
    out.dev[id] = { xp: Math.max(num(ld.xp, MAX_XP) ?? 0, num(rd.xp, MAX_XP) ?? 0), xpBy: maxMap(ld.xpBy, rd.xpBy), c: maxMap(ld.c, rd.c) };
  }
  // alphabet letters heard: union
  out.letters = clone(local.letters) || {};
  for (const [lang, list] of Object.entries(remote.letters || {})) out.letters[lang] = union(out.letters[lang], list);
  // words said well (for the "different words" achievements): union
  if (local.said || remote.said) {
    out.said = { great: union(local.said?.great, remote.said?.great), perfect: union(local.said?.perfect, remote.said?.perfect) };
  }
  // achievements: union, earliest date; newly arrived ones count as unseen here
  out.unlocked = { ...(local.unlocked || {}) };
  out.unseen = [...(local.unseen || [])];
  for (const [id, at] of Object.entries(remote.unlocked || {})) {
    if (!out.unlocked[id]) { out.unlocked[id] = at; out.unseen.push(id); } else out.unlocked[id] = Math.min(out.unlocked[id], at);
  }
  // personal goals: the most recently set one (or removal); same goal → completed first
  out.goals = clone(local.goals) || {};
  for (const [lang, rg] of Object.entries(remote.goals || {})) {
    if (rg && goalWins(rg, out.goals[lang])) out.goals[lang] = clone(rg);
  }
  // grammar lessons: best score per lesson
  out.grammar = clone(local.grammar) || {};
  for (const [lang, lessons] of Object.entries(remote.grammar || {})) out.grammar[lang] = maxMap(out.grammar[lang], lessons);
  // Read & Listen texts: best score per text
  out.texts = clone(local.texts) || {};
  for (const [lang, texts] of Object.entries(remote.texts || {})) out.texts[lang] = maxMap(out.texts[lang], texts);
  // weekly challenges: same week → merge progress; otherwise the newer week
  const lw = local.week;
  const rw = remote.week;
  if (rw && (!lw || rw.key > lw.key)) out.week = clone(rw);
  else if (rw && lw && rw.key === lw.key) {
    out.week = clone(lw);
    out.week.p ||= {};
    for (const [id, rp] of Object.entries(rw.p || {})) out.week.p[id] = maxMap(out.week.p[id], rp);
    out.week.done = { ...(lw.done || {}), ...(rw.done || {}) };
    out.week.goalDays = union(lw.goalDays, rw.goalDays);
  }
  return out;
}

/**
 * Merge a payload into local data without touching either. The payload is
 * sanitized first; `device` is this device's id (it owns any old-format
 * local day logs). summary.changed is false when merging would change nothing.
 * @returns {{ progress, game, words, summary }}
 */
export function mergeAll(local, payload, { device = 'this' } = {}) {
  const mine = sanitize(local, { device });
  const before = JSON.stringify(mine);
  const from = okKey(payload?.device) ? payload.device : 'other';
  const theirs = sanitize(payload, { device: from });
  const progress = mine.progress;
  const langs = [];
  for (const [code, rp] of Object.entries(theirs.progress)) {
    const empty = !Object.keys(rp.cards).length && !Object.keys(rp.days).length && !rp.fav && !rp.notes && !rp.lastCat;
    if (empty && !progress[code]) continue; // a language the other device only opened (or reset)
    const m = mergeLang(progress[code], rp);
    progress[code] = {
      cards: m.cards, days: m.days, ...(m.resetAt ? { resetAt: m.resetAt } : {}),
      ...(m.fav ? { fav: m.fav } : {}), ...(m.notes ? { notes: m.notes } : {}), ...(m.lastCat ? { lastCat: m.lastCat } : {}),
    };
    const remoteWords = Object.values(rp.cards).filter((c) => !c.deleted).length;
    langs.push({
      code, remoteWords, added: m.added, updated: m.updated, removed: m.removed, skipped: m.skipped,
      // ★ entries the merge saves / unsaves here (only when there are any)
      ...(m.savedAdded ? { savedAdded: m.savedAdded } : {}), ...(m.savedRemoved ? { savedRemoved: m.savedRemoved } : {}),
      ...(m.notesChanged ? { notesChanged: m.notesChanged } : {}),
    });
  }
  const game = mergeGame(mine.game, theirs.game);
  // The learner's own words travel with the progress about them.
  const localWords = cleanOwnWords(local?.words);
  const own = mergeOwnWords(localWords, cleanOwnWords(payload?.words));
  const changed = JSON.stringify({ progress, game }) !== before || JSON.stringify(own.words) !== JSON.stringify(localWords);
  return {
    progress, game, words: own.words,
    summary: { langs, changed, from: payload?.device, at: payload?.at, own: { added: own.added, updated: own.updated, removed: own.removed } },
  };
}
