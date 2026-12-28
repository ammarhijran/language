// A fresh bridge and motion settings for each test. No vibration hardware needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const impacts = [];
const pulses = [];
let platform;
let reduceMotion;
const bridge = {
  isNativePlatform: () => true,
  getPlatform: () => platform,
  nativePromise(name, method, opts) {
    impacts.push([name, method, opts]);
    return Promise.resolve();
  },
};
globalThis.window = { Capacitor: bridge };
globalThis.document = { documentElement: { dataset: {} } };
globalThis.matchMedia = () => ({ matches: reduceMotion });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
const { feedbackTap } = await import('../js/native.js');

beforeEach(() => {
  platform = 'ios';
  bridge.PluginHeaders = [{ name: 'Haptics' }];
  navigator.vibrate = (duration) => { pulses.push(duration); return true; };
  reduceMotion = false;
  document.documentElement.dataset = {};
  impacts.length = pulses.length = 0;
});

test('iPhone wrong answers and celebrations each use a single light impact', () => {
  feedbackTap(35);
  feedbackTap(30);
  const light = ['Haptics', 'impact', { style: 'LIGHT' }];
  assert.deepEqual(impacts, [light, light]);
  assert.deepEqual(pulses, []);
});

test('nothing buzzes before somebody has touched the page: Chrome would refuse, and call it an error', () => {
  platform = 'android';
  navigator.userActivation = { hasBeenActive: false };
  feedbackTap(35);
  assert.deepEqual([pulses, impacts], [[], []]);
  navigator.userActivation.hasBeenActive = true;
  feedbackTap(35);
  assert.deepEqual(pulses, [35]);
  delete navigator.userActivation;
});

test('Android keeps its original vibration lengths without firing a second cue', () => {
  platform = 'android';
  feedbackTap(35);
  feedbackTap(30);
  assert.deepEqual(pulses, [35, 30]);
  assert.equal(impacts.length, 0);
  delete navigator.vibrate;
  feedbackTap(35);
  assert.equal(impacts.length, 1);
});

test('system Reduce Motion and Animations Off suppress both feedback paths', () => {
  for (platform of ['ios', 'android']) {
    reduceMotion = true;
    feedbackTap(35);
    reduceMotion = false;
    document.documentElement.dataset.motion = 'off';
    feedbackTap(30);
    delete document.documentElement.dataset.motion;
  }
  assert.deepEqual([impacts, pulses], [[], []]);
});

test('an absent or rejecting iPhone plugin cannot block an answer', async (t) => {
  delete navigator.vibrate;
  bridge.PluginHeaders = [];
  feedbackTap(35);
  assert.equal(impacts.length, 0);
  bridge.PluginHeaders = [{ name: 'Haptics' }];
  t.mock.method(bridge, 'nativePromise', () => Promise.reject(new Error('unavailable')));
  assert.doesNotThrow(() => feedbackTap(30));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bridge.nativePromise.mock.callCount(), 1);
});
