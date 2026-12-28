// Load the speech module on an iPhone from the start. Switching a mock after
// Android initialization would miss the default-locale check at launch.
import test from 'node:test';
import assert from 'node:assert/strict';

const actions = [];
const order = []; // the voice let go, and each microphone opened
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
let voiceChecks = 0;
const spoken = [];
let play;
let request;
let recognize;
let stopMic;
const events = new Map();
const setActive = isActive => events.get('App.appStateChange')?.({ isActive });
const background = () => events.get('App.pause')?.();
const bridge = {
  isNativePlatform: () => true,
  getPlatform: () => 'ios',
  PluginHeaders: [{ name: 'SpeechRecognition' }, { name: 'TextToSpeech' }, { name: 'App' }],
  addListener(plugin, event, callback) { events.set(plugin + '.' + event, callback); },
  async nativePromise(plugin, method, opts) {
    if (plugin === 'TextToSpeech') {
      if (method === 'getSupportedVoices') { voiceChecks++; return { voices }; }
      if (method === 'speak') { spoken.push(opts); return play?.() ?? {}; }
      if (method === 'stop') { if (opts?.release) order.push('voice released'); return {}; }
      throw new Error('Unexpected TTS call ' + method);
    }
    actions.push(method);
    if (method === 'available') return { available: false }; // Unsupported phone locale.
    if (method === 'getSupportedLanguages') return locales();
    if (method === 'requestPermissions') return request?.() ?? { speechRecognition: allowed ? 'granted' : 'denied' };
    if (method === 'stop') return stopMic?.() ?? {};
    if (method === 'start') {
      order.push('listen');
      assert.equal(opts.language, 'tr-TR');
      return recognize?.() ?? { matches: ['merhaba'] };
    }
    throw new Error('Unexpected call ' + method);
  },
};
globalThis.window = Object.assign(new EventTarget(), { Capacitor: bridge });
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const speech = await import('../js/speech.js');
const listen = () => speech.listen({ lang: 'tr-TR' });
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('iPhone lesson sample uses the highest installed tier unless a speaker is saved', async (t) => {
  t.after(() => { voices = installed; spoken.length = 0; });
  const { default: ja } = await import('../js/languages/ja/index.js');
  await flush();
  assert.equal(voiceChecks, 0, 'opening the app and loading a course do not need voice data');
  assert.equal(await speech.sayFor(ja, ja.sampleSentence, { rate: 0.85 }), true);
  assert.equal(voiceChecks, 1, 'the first Play uses one fresh list');
  assert.equal(speech.voicesReady(), true);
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

test('iPhone late cancellation success cannot finish a replacement sample or a long reading', async t => {
  t.after(() => { play = null; spoken.length = 0; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const completions = [];
  play = () => new Promise(resolve => completions.push(resolve));
  const sample = () => speech.speak('こんにちは', { lang: 'ja-JP' });
  const first = sample();
  await flush();
  let result;
  const second = sample().then(ok => { result = ok; });
  await flush();
  completions[0](); // AVSpeechSynthesizer reports didCancel as a successful completion.
  assert.equal(await first, false);
  t.mock.timers.tick(120000);
  await flush();
  assert.equal(result, undefined);
  completions[1]();
  await second;
  assert.equal(result, true);
  const third = sample();
  await flush();
  speech.cancelSpeech();
  completions[2]();
  assert.equal(await third, false);
});

test('iOS interrupts a pending comparison on focus loss and ignores a late success on pause', async t => {
  t.after(() => { play = null; spoken.length = 0; setActive(true); });
  let failed = 0;
  const compare = () => speech.previewVoice('こんにちは', enhanced, 1, () => failed++);
  const lookup = compare();
  setActive(false);
  setActive(true);
  assert.equal(await lookup, false);
  assert.deepEqual(spoken, []);
  let finish;
  play = () => new Promise(resolve => { finish = resolve; });
  const playing = compare();
  await flush();
  background();
  finish({});
  assert.equal(await playing, false);
  assert.equal(failed, 0);
  play = null;
  assert.equal(speech.canPlayRecording(), false);
  assert.equal(await compare(), false, 'a pause alone must also block queued playback');
  setActive(true);
  assert.equal(speech.canPlayRecording(), true);
  assert.equal(await compare(), true);
});

test('a microphone tap cancels speech before the iOS language and permission checks', async t => {
  t.after(() => { locales = undefined; actions.length = spoken.length = 0; });
  locales = () => ({ languages: ['ja-JP'] });
  const preview = speech.previewVoice('こんにちは', enhanced, 1);
  assert.equal((await listen().result).error, 'language-not-supported');
  assert.equal(await preview, false);
  assert.deepEqual(spoken, []);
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

function iosSession(t) {
  actions.length = 0;
  allowed = true;
  locales = () => ({ languages: ['tr-TR'] });
  t.after(() => {
    background();
    setActive(true);
    request = recognize = stopMic = null;
  });
}

test('iPhone autoplay stays silent from the mic tap through the final callback', async t => {
  iosSession(t);
  t.after(() => { spoken.length = 0; });
  const { default: ja } = await import('../js/languages/ja/index.js');
  let grant, finish;
  request = () => new Promise(resolve => { grant = resolve; });
  recognize = () => new Promise(resolve => { finish = resolve; });
  const onNoVoice = t.mock.fn();
  const say = (slow = false) => speech.sayFor(ja, ja.sampleSentence, { slow, auto: true, onNoVoice });
  const checks = voiceChecks;
  const session = listen();
  assert.equal(await say(), false);
  await flush();
  assert.equal(await say(true), false);
  grant({ speechRecognition: 'granted' });
  await flush();
  assert.equal(actions.at(-1), 'start');
  assert.equal(await say(), false);
  session.stop();
  assert.equal(await say(), false);
  finish({ matches: ['merhaba'] });
  assert.equal((await session.result).alternatives[0].transcript, 'merhaba');
  await flush();
  assert.equal(onNoVoice.mock.callCount(), 0);
  assert.equal(voiceChecks, checks);
  assert.deepEqual(spoken, []);
  assert.equal(await say(), true);
  assert.equal(spoken.length, 1);
});

test('iPhone Listen cancels a pending permission request and ignores a late grant', async t => {
  iosSession(t);
  t.after(() => { spoken.length = 0; });
  const { default: ja } = await import('../js/languages/ja/index.js');
  const permission = Promise.withResolvers();
  request = () => permission.promise;
  const attempt = listen();
  await flush();
  assert.equal(actions.at(-1), 'requestPermissions');
  assert.equal(await speech.sayFor(ja, ja.sampleSentence, { slow: true }), true);
  assert.equal((await attempt.result).error, 'aborted');
  permission.resolve({ speechRecognition: 'granted' });
  await flush();
  assert.ok(!actions.includes('start'));
  assert.equal(spoken.length, 1);
});

test('iPhone preview waits for the native input to close and discards late results', async t => {
  iosSession(t);
  t.after(() => { spoken.length = 0; });
  const closing = Promise.withResolvers();
  const result = Promise.withResolvers();
  stopMic = () => closing.promise;
  recognize = () => result.promise;
  const attempt = listen();
  await flush();
  const preview = speech.previewVoice('こんにちは', enhanced, 1);
  assert.equal((await attempt.result).error, 'aborted');
  await flush();
  assert.deepEqual(spoken, []);
  closing.resolve();
  assert.equal(await preview, true);
  result.resolve({ matches: ['too late'] });
  await flush();
  assert.equal(spoken.length, 1);
  assert.equal(speech.micInUse(), false);
});

test('iPhone does not play a word when the microphone stop is unconfirmed', async t => {
  iosSession(t);
  t.after(() => { spoken.length = 0; });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  stopMic = () => new Promise(() => {});
  recognize = () => new Promise(() => {});
  const attempt = listen();
  await flush();
  const word = speech.speak('こんにちは', { lang: 'ja-JP' });
  assert.equal((await attempt.result).error, 'aborted');
  await flush();
  t.mock.timers.tick(2000);
  assert.equal(await word, false);
  assert.deepEqual(spoken, []);
  assert.equal(speech.nativeAudioBusy(), false);
});

test('iPhone stops active scoring and private comparisons on loss of focus without a pause', async t => {
  iosSession(t);
  let finish;
  recognize = () => new Promise(resolve => { finish = resolve; });
  const session = listen();
  await flush();
  assert.equal(actions.at(-1), 'start');
  const stop = t.mock.fn();
  t.after(speech.onComparisonInterrupt(stop));
  setActive(false);
  finish({ matches: ['late'] });
  assert.deepEqual(await session.result, { ok: false, error: 'aborted' });
  assert.equal(actions.at(-1), 'stop');
  assert.equal(stop.mock.callCount(), 1);
  setActive(true);
  await flush();
  assert.equal(actions.filter(a => a === 'start').length, 1);
});

test('iPhone speech permission survives temporary inactivity but never starts the mic while inactive', async t => {
  iosSession(t);
  let allow;
  request = () => new Promise(resolve => { allow = () => resolve({ speechRecognition: 'granted' }); });
  for (const resume of [true, false]) {
    actions.length = 0;
    const session = listen();
    await flush();
    setActive(false);
    allow();
    await flush();
    assert.deepEqual(actions, ['getSupportedLanguages', 'requestPermissions']);
    if (!resume) background();
    setActive(true);
    assert.equal((await session.result).ok, resume);
    assert.equal(actions.includes('start'), resume);
  }
});

function microphone(t) {
  iosSession(t);
  const tracks = [];
  let allow;
  let starts = 0;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: {
    getUserMedia() {
      order.push('record');
      const track = { enabled: true, stop: t.mock.fn() };
      tracks.push(track);
      return new Promise(resolve => { allow = () => resolve({ getTracks: () => [track] }); });
    },
  } } });
  globalThis.MediaRecorder = class {
    start() { starts++; this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Blob(['partial']) });
      this.onstop();
    }
  };
  t.after(() => {
    delete globalThis.MediaRecorder;
    Object.defineProperty(globalThis, 'navigator', previous);
  });
  return { grant: () => allow(), tracks, starts: () => starts };
}

test('recording drops autoplay and a tapped word discards a pending or live clip', async t => {
  const mic = microphone(t);
  t.after(() => { spoken.length = 0; });
  const { default: ja } = await import('../js/languages/ja/index.js');
  const say = auto => speech.sayFor(ja, ja.sampleSentence, { auto });
  const pending = speech.startRecording();
  await flush(); // the voice has let go and the alert is up
  assert.equal(await say(true), false);
  await flush(); // wait for the permission sheet after the voice releases its engine
  assert.equal(await say(false), true);
  mic.grant();
  assert.equal(await pending, null);
  await flush();
  assert.equal(mic.starts(), 0);
  assert.equal(mic.tracks[0].stop.mock.callCount(), 1);
  const next = speech.startRecording();
  await flush();
  mic.grant();
  const clip = await next;
  assert.equal(await say(true), false);
  assert.equal(await say(false), true);
  assert.equal(await clip.stopped, null);
  assert.equal(mic.tracks[1].stop.mock.callCount(), 1);
  assert.equal(spoken.length, 2);
});

test('a finished word gives up its audio before either microphone opens', async t => {
  const mic = microphone(t);
  t.after(() => { recognize = null; actions.length = spoken.length = 0; });
  order.length = 0;
  assert.equal(await speech.speak('こんにちは', { lang: 'ja-JP' }), true);
  assert.equal(await speech.speak('こんにちは', { lang: 'ja-JP' }), true);
  assert.deepEqual(order, [], 'playing and replaying keep one engine');
  await listen().result;
  assert.deepEqual(order, ['voice released', 'listen']);
  order.length = 0;
  const pending = speech.startRecording();
  await flush();
  assert.deepEqual(order, ['voice released', 'record']);
  mic.grant();
  URL.revokeObjectURL(await (await pending).stop());
});

test('leaving the app while the voice lets go never opens the microphone', async t => {
  const mic = microphone(t);
  const pending = speech.startRecording();
  background();
  setActive(true);
  assert.equal(await pending, null);
  await flush();
  assert.equal(mic.tracks.length, 0);
});

test('losing focus during voice release cannot request a recording on return', async t => {
  const mic = microphone(t);
  const pending = speech.startRecording();
  setActive(false);
  setActive(true);
  await flush();
  assert.equal(mic.tracks.length, 0, 'no permission alert was open to resume');
  assert.equal(await pending, null);

  // The WebView can lose focus before a blur event reaches the page.
  const next = speech.startRecording();
  document.hasFocus = () => false;
  t.after(() => { delete document.hasFocus; });
  await flush();
  assert.equal(mic.tracks.length, 0);
  assert.equal(await next, null);
  assert.equal(speech.micInUse(), false);
});

test('iPhone holds a recording grant through the permission alert and discards a later interruption', async t => {
  const mic = microphone(t);
  const pending = speech.startRecording();
  await flush(); // the alert is up
  setActive(false);
  mic.grant();
  await flush();
  assert.equal(mic.starts(), 0);
  assert.equal(mic.tracks[0].enabled, false);
  setActive(true);
  const recording = await pending;
  assert.equal(mic.starts(), 1);
  assert.equal(mic.tracks[0].enabled, true);
  setActive(false);
  assert.equal(mic.tracks[0].stop.mock.callCount(), 1);
  assert.equal(await recording.stopped, null);
  setActive(true);
  assert.equal(mic.starts(), 1);
});

test('a recording grant waits for both native activation and WebView focus in either order', async t => {
  const mic = microphone(t);
  let focused = true;
  document.hasFocus = () => focused;
  t.after(() => { delete document.hasFocus; setActive(true); });
  function focus(value) {
    focused = value;
    window.dispatchEvent(new Event(value ? 'focus' : 'blur'));
  }
  for (const appFirst of [true, false]) {
    const before = mic.starts();
    const pending = speech.startRecording();
    await flush(); // the alert is up
    focus(false);
    setActive(false);
    mic.grant();
    await flush();
    if (appFirst) setActive(true);
    else focus(true);
    await flush();
    assert.equal(mic.starts(), before);
    assert.equal(mic.tracks.at(-1).enabled, false);
    if (appFirst) focus(true);
    else setActive(true);
    const recording = await pending;
    assert.equal(mic.starts(), before + 1);
    focus(false);
    assert.equal(await recording.stopped, null);
    assert.equal(mic.tracks.at(-1).stop.mock.callCount(), 1);
    assert.equal(await speech.startRecording(), null);
    assert.equal((await listen().result).error, 'aborted');
    focus(true);
  }
});

test('hiding a WebView during a permission prompt discards a late recording grant', async t => {
  const mic = microphone(t);
  const pending = speech.startRecording();
  await flush(); // the alert is up
  document.visibilityState = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  mic.grant();
  assert.equal(await pending, null);
  await flush();
  assert.equal(mic.starts(), 0);
  assert.equal(mic.tracks[0].stop.mock.callCount(), 1);
});

test('iPhone backgrounding during recording permission discards grants before and after pause', async t => {
  const mic = microphone(t);
  for (const late of [true, false]) {
    const pending = speech.startRecording();
    await flush(); // the alert is up
    setActive(false);
    if (!late) mic.grant();
    await flush();
    background();
    if (late) mic.grant();
    setActive(true);
    assert.equal(await pending, null);
    await flush();
    assert.equal(mic.tracks.at(-1).stop.mock.callCount(), 1);
  }
  assert.equal(mic.starts(), 0);
});

test('on the iPhone, Listen stops the open microphone before the word is played', async t => {
  const before = { locales, allowed, request };
  t.after(() => { ({ locales, allowed, request } = before); recognize = null; play = undefined; actions.length = spoken.length = 0; });
  locales = () => ({ languages: ['tr-TR'] });
  allowed = true;
  request = null;
  const opened = Promise.withResolvers();
  recognize = () => { opened.resolve(); return new Promise(() => {}); };
  play = () => { actions.push('speak'); };
  const attempt = listen();
  await opened.promise;
  actions.length = 0;
  assert.equal(await speech.speak('こんにちは', { lang: 'ja-JP' }), true);
  assert.deepEqual(await attempt.result, { ok: false, error: 'aborted' });
  assert.deepEqual(actions, ['stop', 'speak']);
});

test('a phone call during a speaking attempt reads as stopped, not as a fault', async t => {
  t.after(() => { recognize = null; });
  const before = { locales, allowed, request };
  t.after(() => ({ locales, allowed, request } = before));
  locales = () => ({ languages: ['tr-TR'] });
  allowed = true;
  request = null;
  recognize = async () => { throw new Error('Speech interrupted'); };
  const result = await listen().result;
  assert.deepEqual(result, { ok: false, error: 'aborted' });
  assert.equal(speech.RECOGNITION_ERRORS[result.error], 'Stopped.');
});

test('silence on an iPhone reads as not heard, whatever language the phone is in', async t => {
  iosSession(t);
  for (const [message, code, error] of [
    ['Retry', 'kAFAssistantErrorDomain 203', 'no-speech'],
    ['Aucune parole d\u00e9tect\u00e9e', 'kAFAssistantErrorDomain 1110', 'no-speech'],
    ['No speech detected', undefined, 'no-speech'],
    ['Retry', 'kLSRErrorDomain 203', 'unknown'], // another service's 203 is not silence
    ['Broken', 'kAFAssistantErrorDomain 1101', 'unknown'],
  ]) {
    recognize = async () => { throw Object.assign(new Error(message), { code }); };
    assert.deepEqual(await listen().result, { ok: false, error }, message + ' ' + code);
  }
  assert.match(speech.RECOGNITION_ERRORS['no-speech'], /didn.t catch that/);
});

test('iPhone never times out the permission alert but releases a grant if activation never arrives', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const mic = microphone(t);
  const pending = speech.startRecording();
  await flush(); // the alert is up
  setActive(false);
  t.mock.timers.tick(60_000);
  mic.grant();
  await flush();
  assert.equal(mic.tracks[0].stop.mock.callCount(), 0);
  t.mock.timers.tick(2000);
  assert.equal(await pending, null);
  assert.equal(mic.tracks[0].stop.mock.callCount(), 1);
  assert.equal(await speech.startRecording(), null, 'ignore queued taps while inactive');
  assert.equal((await listen().result).error, 'aborted');
  setActive(true);
  assert.equal(mic.starts(), 0);
  assert.deepEqual(actions, []);
});

test('stopping an iPhone permission wait cannot attach it to the next scoring request', async t => {
  iosSession(t);
  let grant;
  request = () => new Promise(resolve => { grant = () => resolve({ speechRecognition: 'granted' }); });
  const old = listen();
  await flush();
  setActive(false);
  grant();
  await flush();
  old.stop();
  assert.equal((await old.result).error, 'aborted');
  setActive(true);
  request = null;
  assert.equal((await listen().result).ok, true);
  assert.equal(actions.filter(a => a === 'start').length, 1);
});
