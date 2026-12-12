import { test } from 'node:test';
import assert from 'node:assert/strict';

// Each Node test file runs in its own process. Simulate the native bridge before importing it.
const pending = new Map();
let fail = false;
globalThis.window = { Capacitor: {
  isNativePlatform: () => true,
  PluginHeaders: [{ name: 'LocalNotifications' }],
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
const { syncReminders } = await import('../js/reminders.js');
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
