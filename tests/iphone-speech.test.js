// Load the speech module on an iPhone from the start. Switching a mock after
// Android initialization would miss the default-locale check at launch.
import test from 'node:test';
import assert from 'node:assert/strict';

const actions = [];
let locales;
let allowed;
const bridge = {
  isNativePlatform: () => true,
  getPlatform: () => 'ios',
  PluginHeaders: [{ name: 'SpeechRecognition' }, { name: 'TextToSpeech' }],
  async nativePromise(plugin, method, opts) {
    if (plugin === 'TextToSpeech') return { voices: [{ lang: 'tr-TR', name: 'Test voice' }] };
    actions.push(method);
    if (method === 'available') return { available: false }; // Unsupported phone locale.
    if (method === 'getSupportedLanguages') return locales();
    if (method === 'requestPermissions') return { speechRecognition: allowed ? 'granted' : 'denied' };
    if (method === 'start') {
      assert.equal(opts.language, 'tr-TR');
      return { matches: ['merhaba'] };
    }
    throw new Error('Unexpected call ' + method);
  },
};
globalThis.window = { Capacitor: bridge };
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const speech = await import('../js/speech.js');
const listen = () => speech.listen({ lang: 'tr-TR' });
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('iPhone Speak stays available for the course after a failed locale check and resume', async () => {
  await flush();
  assert.equal(speech.recognitionSupported(), true);
  assert.deepEqual(actions, []);
  locales = () => { throw new Error('temporarily unavailable'); };
  assert.deepEqual(await listen().result, { ok: false, error: 'locale-unavailable' });
  locales = () => ({ languages: ['tr_TR'] });
  document.dispatchEvent(new Event('resume'));
  await flush();
  assert.deepEqual(actions, ['getSupportedLanguages'], 'resume never prompts or starts recording');
  allowed = false;
  assert.deepEqual(await listen().result, { ok: false, error: 'not-allowed' });
  assert.ok(!actions.includes('start'));
  allowed = true;
  assert.equal((await listen().result).ok, true);
  assert.deepEqual(actions.slice(-3), ['getSupportedLanguages', 'requestPermissions', 'start']);
});

test('a timed-out locale query can never claim the microphone after retry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  actions.length = 0;
  allowed = true;
  let finish;
  locales = () => new Promise((resolve) => { finish = resolve; });
  const first = listen();
  t.mock.timers.tick(3000);
  assert.deepEqual(await first.result, { ok: false, error: 'locale-unavailable' });
  locales = () => ({ languages: ['tr-TR'] });
  assert.equal((await listen().result).ok, true);
  finish(locales());
  await flush();
  assert.deepEqual(actions, ['getSupportedLanguages', 'getSupportedLanguages', 'requestPermissions', 'start']);
});
