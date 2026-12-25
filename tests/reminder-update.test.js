import { test } from 'node:test';
import assert from 'node:assert/strict';

// Each Node test file runs in its own process. Simulate the native bridge before importing it.
const pending = new Map();
const delivered = new Map();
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
    if (method === 'getAll') {
      assert.equal(options.state, 'SCHEDULED', 'Android getPending can include delivered notifications');
      return { notifications: [...pending.values()] };
    }
    if (method === 'cancel') for (const { id } of options.notifications) pending.delete(id);
    if (method === 'getDeliveredNotifications') return { notifications: [...delivered.values()] };
    if (method === 'removeDeliveredNotifications') {
      for (const { id } of options.notifications) delivered.delete(id);
    }
    if (method === 'schedule') {
      if (fail) throw new Error('Simulated native failure');
      for (const n of options.notifications) pending.set(n.id, n);
    }
  },
} };
test.beforeEach(() => { pending.clear(); delivered.clear(); fail = false; });

function intercept(t, handle) {
  const bridge = window.Capacitor.nativePromise;
  return t.mock.method(window.Capacitor, 'nativePromise', async (plugin, method, options) =>
    handle(method, options, () => bridge(plugin, method, options)));
}

const { syncReminders, eraseReminders, onReminderTap, FIRST_ID, DAYS_AHEAD } = await import('../js/reminders.js');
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

test('a silent or partial native schedule never retires the previous plan', async t => {
  pending.set(101, { id: 101, title: 'unrelated' });
  await update('19:00');
  const previous = [...pending.values()];
  let mode;
  intercept(t, (method, options, proceed) => {
    if (method !== 'schedule' || mode === 'retry') return proceed();
    const batch = options.notifications;
    if (mode !== 'silent') pending.set(batch[0].id, batch[0]);
    if (mode === 'reject') throw new Error('failed partway through scheduling');
    if (mode === 'wrong data') {
      for (const n of batch) pending.set(n.id, { ...n, extra: { route: '/review' } });
    }
    return { notifications: batch.map(({ id }) => ({ id })) };
  });
  for (mode of ['silent', 'partial', 'reject', 'wrong data']) {
    assert.equal(await update('17:00'), -1, mode);
    assert.deepEqual([...pending.values()], previous, mode);
  }
  mode = 'retry';
  assert.equal(await update('17:00'), DAYS_AHEAD);
  assert.equal(pending.size, DAYS_AHEAD + 1);
  assert.equal(pending.get(101).title, 'unrelated');
});

test('verification read failure rolls back attempted IDs even when the bridge cannot list them', async t => {
  await update('19:00');
  const previous = [...pending.values()];
  let scheduled = false;
  intercept(t, async (method, options, proceed) => {
    if (method === 'schedule') scheduled = true;
    if (scheduled && method.startsWith('get')) throw new Error('read blocked');
    return proceed();
  });
  assert.equal(await update('20:00'), -1);
  assert.deepEqual([...pending.values()], previous);
  assert.equal(await update('20:00', false), -1, 'cannot verify cancellation');
  assert.equal(pending.size, 0, 'turning off still issued the cancellation');
});

test('an unreadable initial plan cannot be mistaken for an empty phone', async t => {
  await update('19:00');
  const previous = [...pending.values()];
  const calls = intercept(t, (method, options, proceed) => method.startsWith('get') ? {} : proceed());
  assert.equal(await update('15:00'), -1);
  assert.deepEqual([...pending.values()], previous);
  assert.ok(!calls.mock.calls.some(call => ['schedule', 'cancel'].includes(call.arguments[1])));
});

test('delayed native visibility and a duplicate refresh use one inexact replacement', async t => {
  await update('19:00');
  const previous = [...pending.values()];
  let schedules = 0;
  let delayed = false;
  intercept(t, (method, options, proceed) => {
    if (method === 'schedule') {
      schedules++;
      assert.ok(options.notifications.every(n => n.isExactNotification === false));
      delayed = true;
    }
    if (method.startsWith('get') && delayed) {
      delayed = false;
      assert.ok(previous.every(n => pending.has(n.id)));
      return { notifications: previous };
    }
    return proceed();
  });
  assert.deepEqual(await Promise.all([update('20:00'), update('20:00')]), [DAYS_AHEAD, DAYS_AHEAD]);
  assert.equal(schedules, 1);
  assert.equal(pending.size, DAYS_AHEAD);
  assert.ok([...pending.values()].every(n => n.schedule.at.getHours() === 20));
});

test('a silent failure to cancel cannot report reminders off', async t => {
  await update('19:00');
  const cancel = intercept(t, (method, options, proceed) => method === 'cancel' ? {} : proceed());
  assert.equal(await update('19:00', false), -1);
  assert.equal(pending.size, DAYS_AHEAD);
  cancel.mock.restore();
  assert.equal(await update('19:00', false), 0);
  assert.equal(pending.size, 0);
});

test('if the old bank cannot be retired and is intact, the new batch is rolled back', async t => {
  await update('19:00');
  const before = [...pending.values()];
  const oldIds = new Set(pending.keys());
  const cancellation = intercept(t, (method, options, proceed) => {
    if (method === 'cancel' && options.notifications.some(n => oldIds.has(n.id))) throw new Error('old alarms busy');
    return proceed();
  });
  assert.equal(await update('14:00'), -1);
  assert.deepEqual([...pending.values()], before);
  cancellation.mock.restore();
  assert.equal(await update('14:00'), DAYS_AHEAD);
  assert.equal(pending.size, DAYS_AHEAD);
});

test('restart after an interrupted edit preserves the full second bank on failure', async t => {
  await update('19:00');
  const stale = [...pending.values()];
  await update('20:00');
  const previous = [...pending.values()];
  pending.set(stale[0].id, stale[0]);
  const broken = intercept(t, (method, options, proceed) => {
    if (method !== 'schedule') return proceed();
    for (const n of options.notifications.slice(0, 3)) pending.set(n.id, n);
    throw new Error('partial write');
  });
  assert.equal(await update('21:00'), -1);
  assert.deepEqual([...pending.values()], previous);
  broken.mock.restore();
  // If both plans were saved before shutdown, finish the matching edit
  // without overwriting either batch.
  for (const n of stale) pending.set(n.id, n);
  const calls = intercept(t, (method, options, proceed) => proceed());
  assert.equal(await update('20:00'), DAYS_AHEAD);
  assert.deepEqual([...pending.values()], previous);
  assert.ok(!calls.mock.calls.some(call => call.arguments[1] === 'schedule'));
});

test('turning reminders off while native scheduling is pending runs last', async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  intercept(t, async (method, options, proceed) => {
    if (method === 'schedule') {
      entered.resolve();
      await release.promise;
    }
    return proceed();
  });
  const first = update('19:00');
  await entered.promise;
  const disable = update('19:00', false);
  release.resolve();
  assert.deepEqual(await Promise.all([first, disable]), [DAYS_AHEAD, 0]);
  assert.equal(pending.size, 0);
});

test('erase clears both banks in the tray and schedule, leaving unrelated notifications alone', async t => {
  const last = FIRST_ID + 2 * DAYS_AHEAD - 1;
  for (const id of [FIRST_ID - 1, FIRST_ID, last, last + 1]) {
    pending.set(id, { id });
    delivered.set(id, { id });
  }
  delivered.set('other-tag', { id: FIRST_ID, tag: 'other' });
  const bridge = intercept(t, (method, options, proceed) => {
    if (method === 'removeDeliveredNotifications') {
      assert.ok(!pending.has(FIRST_ID), 'cancel before clearing the tray');
      assert.ok(options.notifications.every(n => Object.keys(n).length === 1 && n.id >= FIRST_ID && n.id <= last));
    }
    return proceed();
  });
  assert.equal(await eraseReminders(), 0);
  assert.deepEqual([...pending.keys()], [FIRST_ID - 1, last + 1]);
  assert.deepEqual([...delivered.keys()], [FIRST_ID - 1, last + 1, 'other-tag']);
  assert.ok(!bridge.mock.calls.some(call => ['checkPermissions', 'requestPermissions', 'removeAllDeliveredNotifications'].includes(call.arguments[1])));
  assert.equal(await eraseReminders(), 0, 'safe to retry after an interrupted erase');
});

test('ordinary disable keeps delivered messages and erase runs after a pending schedule', async t => {
  delivered.set(FIRST_ID, { id: FIRST_ID });
  assert.equal(await update('15:00', false), 0);
  assert.equal(delivered.size, 1);
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  intercept(t, async (method, options, proceed) => {
    if (method === 'schedule') {
      entered.resolve();
      await release.promise;
    }
    return proceed();
  });
  const first = update('16:00');
  await entered.promise;
  const erase = eraseReminders();
  assert.equal(eraseReminders(), erase);
  const staleRefresh = update('18:00');
  release.resolve();
  assert.deepEqual(await Promise.all([first, erase, staleRefresh]), [DAYS_AHEAD, 0, 0]);
  assert.equal(pending.size + delivered.size, 0);
});

test('failed alarm cancellation still attempts to remove visible study messages', async t => {
  delivered.set(FIRST_ID, { id: FIRST_ID });
  intercept(t, (method, options, proceed) => {
    if (method === 'cancel') throw new Error('alarms unavailable');
    return proceed();
  });
  assert.equal(await eraseReminders(), -1);
  assert.equal(delivered.size, 0);
});

test('a native shell without the plugin cannot verify that old reminders were removed', async () => {
  const installed = window.Capacitor.PluginHeaders;
  try {
    window.Capacitor.PluginHeaders = [];
    assert.equal(await eraseReminders(), -1);
  } finally {
    window.Capacitor.PluginHeaders = installed;
  }
});

test('silent or unverifiable tray cleanup reports failure and can be retried', async t => {
  delivered.set(FIRST_ID, { id: FIRST_ID });
  let mode = 'silent';
  intercept(t, (method, options, proceed) => {
    if (method === 'removeDeliveredNotifications' && mode === 'silent') return {};
    if (method === 'getDeliveredNotifications' && mode === 'invalid') return { notifications: [{}] };
    if (method === 'getDeliveredNotifications' && mode === 'denied') throw new Error('not available');
    return proceed();
  });
  for (mode of ['silent', 'invalid', 'denied']) assert.equal(await eraseReminders(), -1, mode);
  mode = 'retry';
  assert.equal(await eraseReminders(), 0);
});

for (const blocked of ['cancel', 'removeDeliveredNotifications', 'getDeliveredNotifications']) {
  test('erase handles a hanging ' + blocked + ' and releases the queue', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const entered = Promise.withResolvers();
    const late = Promise.withResolvers();
    const mock = intercept(t, (method, options, proceed) => {
      if (method !== blocked) return proceed();
      entered.resolve();
      return late.promise;
    });
    const erase = eraseReminders();
    await entered.promise;
    t.mock.timers.tick(3000);
    assert.equal(await erase, -1);
    mock.mock.restore();
    assert.equal(await update('20:00'), DAYS_AHEAD);
    late.resolve({ notifications: [] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(pending.size, DAYS_AHEAD);
  });
}

test('a schedule still pending in native code cannot make an erase look successful', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const entered = Promise.withResolvers();
  const late = Promise.withResolvers();
  intercept(t, (method, options, proceed) => {
    if (method !== 'schedule') return proceed();
    entered.resolve();
    return late.promise;
  });
  const scheduling = update('12:00');
  await entered.promise;
  const erase = eraseReminders();
  t.mock.timers.tick(3000);
  assert.deepEqual(await Promise.all([scheduling, erase]), [-1, -1]);
  late.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await eraseReminders(), 0);
});

test('a partial cancellation keeps the verified replacement and clears remaining old IDs', async t => {
  await update('19:00');
  let partial = true;
  intercept(t, (method, options, proceed) => {
    if (method === 'cancel' && partial) {
      partial = false;
      pending.delete(options.notifications[0].id);
      throw new Error('response lost after one removal');
    }
    return proceed();
  });
  assert.equal(await update('15:00'), DAYS_AHEAD);
  assert.equal(pending.size, DAYS_AHEAD);
  assert.ok([...pending.values()].every(n => n.schedule.at.getHours() === 15));
});

test('a hanging verification cannot block the next update or cancel it when the read finally resolves', async t => {
  await update('19:00');
  const previous = [...pending.values()];
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const paused = Promise.withResolvers();
  const late = Promise.withResolvers();
  let delayRead = false;
  intercept(t, (method, options, proceed) => {
    if (method === 'schedule') delayRead = true;
    if (method === 'getAll' && delayRead) {
      delayRead = false;
      paused.resolve([...pending.values()]);
      return late.promise;
    }
    return proceed();
  });
  const attempt = update('15:00');
  const delayed = await paused.promise;
  const disable = update('19:00', false);
  t.mock.timers.tick(3000);
  assert.equal(await attempt, -1);
  assert.deepEqual(delayed.slice(0, previous.length), previous);
  assert.equal(await disable, 0);
  late.resolve({ notifications: delayed });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending.size, 0);
});
