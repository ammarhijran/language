// Load a fresh iOS bridge so the sound screen is the first voice consumer.
import test from 'node:test';
import assert from 'node:assert/strict';

test('iPhone voice screens share a cold lookup and pick up new downloads on return', async () => {
  const original = { lang: 'tr-TR', name: 'Yelda', voiceURI: 'compact', localService: true };
  const download = { ...original, voiceURI: 'enhanced' };
  const calls = [];
  let finish;
  const bridge = {
    isNativePlatform: () => true,
    getPlatform: () => 'ios',
    PluginHeaders: [{ name: 'TextToSpeech' }],
    nativePromise(plugin, method) {
      calls.push(plugin + '.' + method);
      return new Promise(resolve => { finish = voices => resolve({ voices }); });
    },
  };
  globalThis.window = Object.assign(new EventTarget(), { Capacitor: bridge });
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const speech = await import('../js/speech.js');
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const resume = () => {
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('resume'));
  };
  resume();
  await flush();
  assert.deepEqual(calls, [], 'returning to the language picker should leave the bridge free');
  assert.equal(speech.voicesReady(), false);

  const choices = [];
  const unsubscribe = speech.onVoicesChanged(() => choices.push(speech.pickVoice('tr-TR')?.voiceURI));
  await flush();
  assert.equal(speech.canSpeak('tr-TR'), null);
  assert.deepEqual(speech.voicesFor('tr-TR'), []);
  await flush();
  const lookup = 'TextToSpeech.getSupportedVoices';
  assert.deepEqual(calls, [lookup]);
  finish([original]);
  await flush();
  assert.deepEqual(choices, ['compact']);
  assert.equal(speech.canSpeak('tr-TR'), true);

  document.visibilityState = 'hidden';
  resume();
  await flush();
  assert.deepEqual(calls, [lookup]);
  document.visibilityState = 'visible';
  resume();
  await flush();
  assert.deepEqual(calls, [lookup, lookup]);
  finish([original, download]);
  await flush();
  assert.deepEqual(choices, ['compact', 'enhanced']);
  unsubscribe();
});
