// A phone keeps the app in memory overnight: in 1.0.0 Home still said "Daily goal met" the next morning.
// What the screens then do is walked in a real browser (checkNewDay in scripts/smoke.cjs).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { watchDay } from '../js/boot.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

/** watchDay() with a page of its own and a clock that is moved by hand. */
function watch(t, now) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
  t.after(() => mock.timers.reset());
  const heard = {}, days = [];
  const page = { addEventListener: (type, fn) => { heard[type] = fn; } };
  const doc = { hidden: false, addEventListener: (type, fn) => { heard[type] = fn; } };
  watchDay(() => days.push(new Date().getDate()), { page, doc, resumed: (fn) => { heard.resume = fn; } });
  return { heard, doc, days };
}

test('a new day: at midnight on the open screen, every midnight', (t) => {
  const { days } = watch(t, at(28, 23, 40));
  mock.timers.tick(19 * MINUTE);
  assert.deepEqual(days, [], 'not a minute early');
  mock.timers.tick(MINUTE + 1000);
  assert.deepEqual(days, [29]);
  mock.timers.tick(24 * HOUR);
  assert.deepEqual(days, [29, 30]);
});

test('a new day: once, when the app comes back in the morning, however the phone says so', (t) => {
  for (const event of ['visibilitychange', 'focus', 'pageshow', 'resume']) {
    const { heard, doc, days } = watch(t, at(28, 23, 40));
    doc.hidden = true;
    heard.visibilitychange();
    mock.timers.tick(HOUR); // a phone may let the app run on for a while
    assert.deepEqual(days, [], 'nothing behind the scenes');
    mock.timers.setTime(at(29, 7, 30)); // asleep: no timer rings
    doc.hidden = false;
    heard[event]();
    assert.deepEqual(days, [29], event);
    for (const again of Object.values(heard)) again();
    assert.deepEqual(days, [29], 'the same day is not told twice');
    mock.timers.tick(17 * HOUR);
    assert.deepEqual(days, [29, 30], 'and the next midnight is waited for again');
    mock.timers.reset();
  }
});

test('a new day: the same evening is not one', (t) => {
  const { heard, doc, days } = watch(t, at(28, 20));
  for (const hidden of [true, false, true, false]) { doc.hidden = hidden; heard.visibilitychange(); mock.timers.tick(30 * MINUTE); }
  assert.deepEqual(days, []);
});
