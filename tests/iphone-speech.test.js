// Load the speech module on an iPhone from the start. Switching a mock after
// Android initialization would miss the default-locale check at launch.
import test from 'node:test';
import assert from 'node:assert/strict';

const actions = [];
let locales;
let allowed;
// iOS can return several downloads with the same name and locale. The bridge
// lists their identifiers but accepts the current array index for playback.
const kyoko = (tier) => ({
  lang: 'ja-JP', name: 'Kyoko', localService: true, default: false,
  voiceURI: `com.apple.voice.${tier}.ja-JP.Kyoko`,
});
const compact = kyoko('compact');
const enhanced = kyoko('enhanced');
const premium = kyoko('premium');
const installed = [compact, premium, enhanced];
let voices = installed;
const spoken = [];
const bridge = {
  isNativePlatform: () => true,
  getPlatform: () => 'ios',
  PluginHeaders: [{ name: 'SpeechRecognition' }, { name: 'TextToSpeech' }],
  async nativePromise(plugin, method, opts) {
    if (plugin === 'TextToSpeech') {
      if (method === 'getSupportedVoices') return { voices };
      if (method === 'speak') { spoken.push(opts); return {}; }
      if (method === 'stop') return {};
      throw new Error('Unexpected TTS call ' + method);
    }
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

test('iPhone lesson sample uses the highest installed tier unless a speaker is saved', async (t) => {
  t.after(() => { voices = installed; spoken.length = 0; });
  const { default: ja } = await import('../js/languages/ja/index.js');
  await flush();
  assert.equal(speech.voicesReady(), true);
  assert.equal(await speech.sayFor(ja, ja.sampleSentence, { rate: 0.85 }), true);
  assert.deepEqual(spoken, [{
    text: ja.speech(ja.sampleSentence).text, lang: 'ja-JP', voice: 1,
    rate: 0.85, category: 'playback', queueStrategy: 0,
  }]);
  voices = [compact, enhanced];
  assert.equal(await speech.sayFor(ja, ja.sampleSentence), true);
  assert.equal(spoken[1].voice, 1, 'Automatic uses Enhanced when Premium disappears');
  assert.equal(await speech.sayFor(ja, ja.sampleSentence, { voices: { ja: compact.voiceURI } }), true);
  assert.equal(spoken[2].voice, 0, 'the saved Compact voice still wins');
  assert.deepEqual(actions, [], 'playback never requests microphone access');
});

test('iPhone comparison follows the identifier across a reorder and refuses a removed voice', async (t) => {
  t.after(() => { voices = installed; spoken.length = 0; });
  let unavailable = 0;
  const preview = () => speech.previewVoice('こんにちは', enhanced, 1, () => unavailable++);
  assert.equal(await preview(), true);
  voices = [enhanced, compact, premium];
  assert.equal(await preview(), true);
  assert.deepEqual(spoken.map((call) => call.voice), [2, 0]);
  assert.equal(unavailable, 0);
  voices = [premium, compact];
  assert.equal(await preview(), false);
  assert.equal(unavailable, 1);
  assert.equal(spoken.length, 2, 'the voice now at index 0 must not be substituted');
});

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
