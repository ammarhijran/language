import { test } from 'node:test';
import assert from 'node:assert/strict';

// Each Node test file runs in its own process. Simulate the native bridge before importing it.
const pending = new Map();
let fail = false;
let notify;
globalThis.window = { Capacitor: {
  isNativePlatform: () => true,
  PluginHeaders: [{ name: 'LocalNotifications' }],
  addListener(_, name, listener) {
    assert.equal(name, 'localNotificationActionPerformed');
    notify = listener;
    return { remove() {} };
  },
  nativePromise: async (_, method, options) => {
    if (method === 'checkPermissions') return { display: 'granted' };
    if (method === 'getPending') return { notifications: [...pending.values()] };
    if (method === 'cancel') for (const { id } of options.notifications) pending.delete(id);
    if (method === 'schedule') {
      if (fail) throw new Error('Simulated native failure');
      for (const n of options.notifications) pending.set(n.id, n);
    }
  },
} };
const { syncReminders, onReminderTap, FIRST_ID, DAYS_AHEAD } = await import('../js/reminders.js');
const update = (time, on = true) => syncReminders({
  settings: { reminder: on, reminderTime: time }, now: new Date(2026, 5, 1, 9), langName: 'Turkish', dueAt: () => 0,
});

test('failed reminder edits preserve the last plan and later changes are serialized', async () => {
  assert.equal(await update('19:00'), 14);
  const previous = [...pending.values()];
  fail = true;
  assert.equal(await update('21:00'), -1);
  assert.deepEqual([...pending.values()], previous);
  fail = false;
  await Promise.all([update('16:00'), update('18:00')]);
  assert.equal(pending.size, 14);
  assert.ok([...pending.values()].every((n) => n.schedule.at.getHours() === 18));
  assert.equal(await update('18:00', false), 0);
  assert.equal(pending.size, 0);
});

test('only tapping a scheduled study reminder opens Review', () => {
  const routes = [];
  onReminderTap(route => routes.push(route));
  const event = (id, actionId = 'tap', route = '/review') => notify({ actionId, notification: { id, extra: { route } } });
  event(FIRST_ID);
  event(FIRST_ID + DAYS_AHEAD);
  event(FIRST_ID, 'dismiss');
  event(FIRST_ID - 1);
  event(FIRST_ID + DAYS_AHEAD * 2);
  event(FIRST_ID, 'tap', '/sync');
  assert.deepEqual(routes, ['/review', '/review']);
});
