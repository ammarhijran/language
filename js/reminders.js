// Daily study reminders (Android / iOS apps).
//
// Reminders are local notifications scheduled on the device by the
// @capacitor/local-notifications plugin: nothing is sent anywhere. Instead of
// one fixed repeating notification, the next two weeks are scheduled one day
// at a time, so each message can be honest about what is waiting ("12 words
// are due for review") and today's is skipped once the daily goal is met.
// They are re-planned whenever the app starts, the settings change or the
// goal is reached; after two weeks without opening the app they simply stop.

import { hasPlugin, plugin } from './native.js';

const LN = plugin('LocalNotifications');
export const DAYS_AHEAD = 14;
export const FIRST_ID = 4100; // two banks of DAYS_AHEAD IDs for safe replacement
export const DEFAULT_TIME = '19:00';

export const remindersSupported = () => hasPlugin('LocalNotifications');

/** "19:05" → { hour: 19, minute: 5 }; anything else → the default time. */
export function parseTime(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || ''));
  const hour = m ? Number(m[1]) : NaN;
  const minute = m ? Number(m[2]) : NaN;
  if (!(hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59)) return parseTime(DEFAULT_TIME);
  return { hour, minute };
}

// Messages for days with nothing due: rotated by date, so they vary but stay predictable.
const NUDGES = [
  (name) => `A few minutes of ${name} today keeps it fresh.`,
  (name) => `Ready for today's ${name}? One short lesson is enough.`,
  (name) => `Your ${name} is waiting - learn five new words.`,
  (name) => `Little and often wins. Time for some ${name}?`,
];

/** The reminder text for one day. `due` = words due for review by then. */
export function messageFor({ langName, due, streak, dayIndex }) {
  const title = streak >= 2 && dayIndex === 0 ? `Keep your ${streak}-day streak going` : `Time for ${langName}`;
  if (due > 0) {
    return { title, body: `${due} ${langName} word${due === 1 ? ' is' : 's are'} ready for review.` };
  }
  return { title, body: NUDGES[dayIndex % NUDGES.length](langName) };
}

/**
 * The notifications to schedule: one per day for the next DAYS_AHEAD days at
 * the chosen local time. Today is skipped when the time has passed or the
 * daily goal is already met. Dates are built from calendar fields, so a
 * daylight-saving change never shifts the hour.
 * @param {{ time: string, now?: Date, langName: string, dueAt: (ms: number) => number, streak?: number, goalMetToday?: boolean }} o
 */
export function plan({ time, now = new Date(), langName, dueAt, streak = 0, goalMetToday = false }) {
  const { hour, minute } = parseTime(time);
  const out = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, minute, 0, 0);
    if (at <= now || (i === 0 && goalMetToday)) continue;
    const { title, body } = messageFor({ langName, due: dueAt(at.getTime()), streak, dayIndex: i });
    out.push({ id: FIRST_ID + i, title, body, at });
  }
  return out;
}

const ids = (offset) => Array.from({ length: DAYS_AHEAD }, (_, i) => ({ id: FIRST_ID + offset + i }));

/** 'granted' | 'denied' | 'prompt' | 'unsupported' */
export async function permission() {
  if (!remindersSupported()) return 'unsupported';
  try { return (await LN.checkPermissions()).display || 'prompt'; } catch { return 'prompt'; }
}

/** Ask for notification permission (Android 13+, iOS). Resolves true when granted. */
export async function askPermission() {
  if (!remindersSupported()) return false;
  try {
    let state = (await LN.checkPermissions()).display;
    if (state !== 'granted') state = (await LN.requestPermissions()).display;
    return state === 'granted';
  } catch { return false; }
}

const banks = [ids(0), ids(DAYS_AHEAD)];
const studyIds = banks.flat();
const isStudyId = id => Number.isInteger(id) && id >= FIRST_ID && id < FIRST_ID + 2 * DAYS_AHEAD;

// In Capacitor 8.3 Android's getPending also returns stored, already delivered
// reminders. Only SCHEDULED records belong in a replacement or cancellation.
async function scheduled() {
  let timer;
  try {
    const { notifications } = await Promise.race([
      LN.getAll({ state: 'SCHEDULED' }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Reminder lookup timed out')), 3000); }),
    ]);
    if (!Array.isArray(notifications) || notifications.some(n => !Number.isInteger(n?.id))) {
      throw new Error('Invalid reminder list');
    }
    return new Map(notifications.filter(n => isStudyId(n.id)).map(n => [n.id, n]));
  } finally { clearTimeout(timer); }
}

// iOS can acknowledge a batch before the notification center finishes adding
// the requests. Check for the actual change without issuing another schedule.
async function confirmChange(accept) {
  for (const delay of [0, 75, 225]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (accept(await scheduled())) return;
  }
  throw new Error('Reminder change not confirmed');
}

async function remove(notifications, keep = []) {
  if (!notifications.length) return;
  // Cancel first, even if the phone cannot list reminders during an erase or rollback.
  await LN.cancel({ notifications });
  await confirmChange(active => notifications.every(n => !active.has(n.id)) && matches(active, keep));
}

function matches(active, batch) {
  return batch.every(n => {
    const saved = active.get(n.id);
    return saved?.title === n.title && saved.body === n.body &&
      saved.extra?.route === '/review' && saved.extra.studyAt === n.extra.studyAt;
  });
}

// Serialize launch, goal and Settings changes. Snapshot the two settings
// because the view mutates its settings object while earlier calls are pending.
let queue = Promise.resolve();

/** Returns the scheduled count, 0 when off or unavailable, and -1 on a failed change. */
export function syncReminders({ settings, ...options }) {
  const { reminder, reminderTime } = settings;
  queue = queue.then(() => replacePlan({ ...options, reminder, time: reminderTime })).catch(() => -1);
  return queue;
}

async function replacePlan({ reminder, ...options }) {
  if (!remindersSupported()) return 0;
  if (!reminder) {
    await remove(studyIds);
    return 0;
  }
  if ((await permission()) !== 'granted') return -1;
  const active = await scheduled();
  const days = plan(options);
  const choices = banks.map((bank, index) => ({
    present: bank.filter(n => active.has(n.id)),
    batch: days.map(n => ({
      id: n.id + index * DAYS_AHEAD, title: n.title, body: n.body,
      schedule: { at: n.at, allowWhileIdle: true },
      isExactNotification: false, // no Android special alarm access for study reminders
      // Android and iOS serialize schedule.at differently on readback.
      extra: { route: '/review', studyAt: n.at.toISOString() },
    })),
  }));

  // A repeated refresh or a restart between verification and cleanup needs
  // only to remove obsolete IDs. Never reschedule the already verified batch.
  const current = choices.find(choice => matches(active, choice.batch));
  if (current) {
    const keep = new Set(current.batch.map(n => n.id));
    await remove(studyIds.filter(n => active.has(n.id) && !keep.has(n.id)), current.batch);
    return days.length;
  }

  // Keep the more complete bank if an interruption left a partial second
  // batch. Android cancels an alarm as soon as its ID is reused.
  const [next, previous] = choices.sort((a, b) => a.present.length - b.present.length);
  const attempted = next.batch.map(({ id }) => ({ id }));
  await remove(next.present);
  try {
    await LN.schedule({ notifications: next.batch });
    await confirmChange(saved => matches(saved, next.batch));
  } catch {
    await remove(attempted);
    return -1;
  }
  try {
    await remove(previous.present, next.batch);
  } catch {
    // Cancellation can fail after removing some IDs. Roll back only when
    // the previous bank is still intact. Otherwise keep the verified one.
    const saved = await scheduled();
    const remaining = previous.present.filter(n => saved.has(n.id));
    if (remaining.length === previous.present.length) {
      await remove(attempted);
      return -1;
    }
    if (!matches(saved, next.batch)) return -1;
    await remove(remaining, next.batch);
  }
  return days.length;
}

/** Run fn(route) when the learner taps a reminder. */
export function onReminderTap(fn) {
  if (!remindersSupported()) return;
  LN.addListener('localNotificationActionPerformed', (e) => {
    const n = e?.notification;
    if (e?.actionId === 'tap' && isStudyId(n?.id) && n.extra?.route === '/review') fn('/review');
  }).catch(() => {});
}
