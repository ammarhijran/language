// Native (Capacitor) code paths of js/native.js and js/speech.js, run against a
// fake bridge that behaves like the Android app's plugins.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const calls = [];
const handlers = { TextToSpeech: {}, SpeechRecognition: {}, App: {} };
const listeners = {};
let platform = 'android';

globalThis.window = {
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    PluginHeaders: [{ name: 'TextToSpeech' }, { name: 'SpeechRecognition' }, { name: 'App' }],
    nativePromise: (plugin, method, options) => {
      calls.push({ plugin, method, options });
      const fn = handlers[plugin]?.[method];
      return Promise.resolve().then(() => (fn ? fn(options) : {}));
    },
    addListener: (plugin, eventName, fn) => {
      listeners[`${plugin}.${eventName}`] = fn;
      return { remove() {} };
    },
  },
};
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });

// Like the Android plugin: every voice of a locale has the same display name.
const voice = (voiceURI, lang, name = voiceURI) => ({ voiceURI, name, lang, localService: true, default: false });
const TR = voice('tr-tr-x-cfs-local', 'tr-TR', 'Turkish Turkey');
const EN = voice('en-us-x-sfg-local', 'en-US');
const AR = voice('ar-xa-x-ard-local', 'ar');

// Android binds its TTS engine in the background: the first request fails
// (the plugin's NullPointerException), later ones work.
let voiceCalls = 0;
let engineVoices = [TR, EN];
handlers.TextToSpeech.getSupportedVoices = () => {
  voiceCalls++;
  if (voiceCalls === 1) throw new Error("Attempt to invoke interface method 'java.util.Iterator java.util.Set.iterator()' on a null object reference");
  return { voices: engineVoices };
};
handlers.SpeechRecognition.available = () => ({ available: true });
handlers.SpeechRecognition.checkPermissions = () => ({ speechRecognition: 'granted' });

mock.timers.enable({ apis: ['setTimeout'] });
const speech = await import('../js/speech.js');
const native = await import('../js/native.js');

/** Let pending promise callbacks run (timers are mocked, setImmediate is not). */
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
const countCalls = (plugin, method) => calls.filter((c) => c.plugin === plugin && c.method === method).length;

test('voice list: a failed first request is retried instead of reporting "no voice"', async () => {
  let notified = 0;
  speech.onVoicesChanged(() => notified++);
  await flush();
  assert.equal(voiceCalls, 1);
  assert.equal(speech.voicesReady(), false, 'not "ready" (and so no "no voice" banner) while retrying');
  mock.timers.tick(300);
  await flush();
  assert.equal(voiceCalls, 2);
  assert.equal(speech.voicesReady(), true);
  assert.deepEqual(speech.voicesFor('tr-TR').map((v) => v.voiceURI), [TR.voiceURI]);
  assert.ok(notified >= 1, 'listeners hear about the voices');
});

test('leaving Android before a sample voice lookup completes cannot start it later', async t => {
  const { default: tr } = await import('../js/languages/tr/index.js');
  const sample = () => speech.sayFor(tr, tr.sampleSentence, { sample: true });
  t.after(() => listeners['App.appStateChange']({ isActive: true }));
  const before = countCalls('TextToSpeech', 'speak');
  const interrupted = sample();
  listeners['App.appStateChange']({ isActive: false });
  listeners['App.appStateChange']({ isActive: true });
  assert.equal(await interrupted, false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
  assert.equal(await sample(), true);
  assert.equal(countCalls('TextToSpeech', 'speak'), before + 1);
});

test('asking for the Android mic retires a pending voice even if permission is denied', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; });
  handlers.SpeechRecognition = {
    checkPermissions: () => ({ speechRecognition: 'prompt' }),
    requestPermissions: () => ({ speechRecognition: 'denied' }),
  };
  const before = countCalls('TextToSpeech', 'speak');
  const pending = speech.speak('Merhaba', { lang: 'tr-TR' });
  assert.equal((await speech.listen({ lang: 'tr-TR' }).result).error, 'not-allowed');
  assert.equal(await pending, false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
});

test('Android rechecks the speech service on return without opening the mic or asking for access', async t => {
  const original = handlers.SpeechRecognition.available;
  const changes = [];
  const unsubscribe = speech.observeRecognition(ready => changes.push(ready));
  t.after(() => { unsubscribe(); handlers.SpeechRecognition.available = original; document.visibilityState = 'visible'; });
  const before = calls.length;
  handlers.SpeechRecognition.available = () => ({ available: false });
  document.visibilityState = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal(calls.length, before);
  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal((await speech.listen({ lang: 'tr-TR' }).result).error, 'unsupported');
  listeners['App.appStateChange']({ isActive: true });
  await flush();
  handlers.SpeechRecognition.available = original;
  document.dispatchEvent(new Event('resume'));
  await flush();
  assert.equal(speech.recognitionSupported(), true);
  assert.deepEqual(changes, [true, false, true], 'only changes after the initial state');
  assert.deepEqual(calls.slice(before).filter(c => c.plugin === 'SpeechRecognition').map(c => c.method),
    ['available', 'available', 'available']);
});

test('Android ignores a stale service reply and keeps the last state on an inconclusive check', async t => {
  const original = handlers.SpeechRecognition.available;
  const changes = [];
  const unsubscribe = speech.observeRecognition(ready => changes.push(ready));
  const resume = async () => { listeners['App.appStateChange']({ isActive: true }); await flush(); };
  t.after(() => { unsubscribe(); handlers.SpeechRecognition.available = original; });
  let finish;
  handlers.SpeechRecognition.available = () => new Promise(resolve => { finish = resolve; });
  await resume();
  handlers.SpeechRecognition.available = () => ({ available: false });
  await resume();
  finish({ available: true });
  await flush();
  handlers.SpeechRecognition.available = () => ({ available: 'false' });
  await resume();
  handlers.SpeechRecognition.available = () => { throw new Error('busy'); };
  await resume();
  assert.equal(speech.recognitionSupported(), false);
  unsubscribe();
  handlers.SpeechRecognition.available = original;
  await resume();
  assert.equal(speech.recognitionSupported(), true);
  assert.deepEqual(changes, [true, false], 'disposed controls stay detached');
});

test('voice list: fetched again when the app comes back (e.g. after installing voice data)', async () => {
  engineVoices = [AR, TR, EN];
  let notified = 0;
  const off = speech.onVoicesChanged(() => notified++);
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  off();
  assert.deepEqual(speech.voicesFor('ar').map((v) => v.voiceURI), [AR.voiceURI]);
  assert.equal(notified, 1);
});

test('a failed foreground check withdraws readiness until the engine confirms the voices again', async (t) => {
  const lookup = handlers.TextToSpeech.getSupportedVoices;
  const changes = [];
  const off = speech.onVoicesChanged(() => changes.push([speech.voicesReady(), speech.voiceLookupFailed()]));
  t.after(() => { off(); handlers.TextToSpeech.getSupportedVoices = lookup; });
  handlers.TextToSpeech.getSupportedVoices = () => { throw new Error('busy'); };
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  assert.equal(speech.canSpeak('tr-TR'), null);
  assert.equal(speech.pickVoice('tr-TR'), null);
  handlers.TextToSpeech.getSupportedVoices = lookup;
  mock.timers.tick(300);
  await flush();
  assert.equal(speech.canSpeak('tr-TR'), true);
  assert.deepEqual(changes, [[false, true], [true, false]]);
});

test('speak() picks the voice index from the engine\'s current list', async () => {
  engineVoices = [TR, EN];
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  // The engine's list changes while the app is open (voice data finished downloading).
  engineVoices = [AR, EN, TR];
  const before = calls.length;
  assert.equal(await speech.speak('merhaba', { lang: 'tr-TR', voiceURI: TR.voiceURI }), true);
  const spoke = calls.slice(before).find((c) => c.method === 'speak');
  assert.equal(spoke.options.voice, 2, 'index of the Turkish voice in the fresh list, not the old one');
  assert.equal(spoke.options.lang, 'tr-TR');
});

test('speak() with no voice for the language stays silent (Android would keep its last voice)', async () => {
  engineVoices = [TR, EN];
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  const before = countCalls('TextToSpeech', 'speak');
  assert.equal(await speech.speak('привіт', { lang: 'uk-UA' }), false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before, 'not read by the Turkish voice');
  assert.equal(speech.canSpeak('uk-UA'), false);
  assert.equal(speech.canSpeak('tr-TR'), true);
});

test('Android voices of one locale get told apart by their code', () => {
  assert.deepEqual(speech.voicesFor('tr-TR').map((v) => v.name), ['Turkish Turkey · cfs']);
});

test('speak() on an engine that lists no voices asks whether it supports the language', async () => {
  engineVoices = [];
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  handlers.TextToSpeech.isLanguageSupported = ({ lang }) => ({ supported: lang === 'tr-TR' });
  const before = countCalls('TextToSpeech', 'speak');
  assert.equal(await speech.speak('привіт', { lang: 'uk-UA' }), false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
  assert.equal(await speech.speak('merhaba', { lang: 'tr-TR' }), true);
  const spoke = calls.filter((c) => c.method === 'speak').at(-1);
  assert.equal(spoke.options.voice, undefined, 'no voice index: the engine picks its Turkish voice');
  engineVoices = [TR, EN];
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
});

test('speak() cancelled while the voice list loads stays silent', async () => {
  const before = countCalls('TextToSpeech', 'speak');
  const said = speech.speak('merhaba', { lang: 'tr-TR' });
  speech.cancelSpeech();
  assert.equal(await said, false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
});

test('Android stop and replacement settle even when a flushed utterance never calls back', async t => {
  const old = engineVoices;
  t.after(() => { engineVoices = old; delete handlers.TextToSpeech.speak; });
  const network = voice('tr-tr-x-cfs-network', 'tr-TR');
  engineVoices = [TR, network];
  const opts = { lang: 'tr-TR', voiceURI: network.voiceURI };
  const before = countCalls('TextToSpeech', 'speak');
  const stops = countCalls('TextToSpeech', 'stop');
  const pending = [];
  handlers.TextToSpeech.speak = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
  let errors = 0;
  const first = speech.previewVoice('merhaba', TR, 1, () => errors++);
  await flush();
  speech.cancelSpeech();
  assert.equal(await first, false);
  assert.equal(errors, 0, 'stopping a preview is not a missing voice');
  const second = speech.speak('merhaba', opts);
  await flush();
  const third = speech.speak('güle güle', opts);
  await flush();
  assert.equal(await second, false);
  assert.equal(countCalls('TextToSpeech', 'stop'), stops + 2);
  pending[1].reject(new Error('network'));
  await flush();
  assert.equal(countCalls('TextToSpeech', 'speak'), before + 3, 'a late error cannot retry over a new word');
  pending[2].resolve();
  assert.equal(await third, true);
});

test('microphone takeover retires native audio before recognition starts', async t => {
  const previous = handlers.SpeechRecognition.start;
  t.after(() => { handlers.SpeechRecognition.start = previous; delete handlers.TextToSpeech.speak; });
  handlers.TextToSpeech.speak = () => new Promise(() => {});
  let stopped;
  handlers.TextToSpeech.stop = () => new Promise(resolve => { stopped = resolve; });
  t.after(() => { delete handlers.TextToSpeech.stop; });
  handlers.SpeechRecognition.start = () => ({ matches: ['merhaba'] });
  const before = countCalls('SpeechRecognition', 'start');
  const word = speech.speak('merhaba', { lang: 'tr-TR' });
  await flush();
  const mic = speech.listen({ lang: 'tr-TR' });
  await flush();
  assert.equal(await word, false);
  assert.equal(countCalls('SpeechRecognition', 'start'), before);
  stopped();
  assert.equal((await mic.result).ok, true);
});

test('a recording attempt retires model playback even while microphone access is pending', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    Object.defineProperty(globalThis, 'navigator', original);
    delete handlers.TextToSpeech.speak;
  });
  const permission = new Promise(() => {});
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { mediaDevices: { getUserMedia: () => permission } },
  });
  handlers.TextToSpeech.speak = () => new Promise(() => {});
  const model = speech.speak('merhaba', { lang: 'tr-TR' });
  await flush();
  const stops = countCalls('TextToSpeech', 'stop');
  const lifetime = new AbortController();
  const recording = speech.startRecording({ signal: lifetime.signal });
  assert.equal(await model, false);
  assert.equal(countCalls('TextToSpeech', 'stop'), stops + 1);
  lifetime.abort();
  assert.equal(await recording, null);
});

test('a failed native refresh never uses the old index for an offline lesson', async (t) => {
  const lookup = handlers.TextToSpeech.getSupportedVoices;
  const old = engineVoices;
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    handlers.TextToSpeech.getSupportedVoices = lookup;
    engineVoices = old;
    Object.defineProperty(globalThis, 'navigator', navigator);
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
  const network = voice('tr-tr-x-cfs-network', 'tr-TR');
  const { default: tr } = await import('../js/languages/tr/index.js');
  const notices = [];
  const say = () => speech.sayFor(tr, tr.sampleSentence, { voices: { tr: TR.voiceURI }, onNoVoice: msg => notices.push(msg) });
  engineVoices = [TR, network];
  assert.equal(await say(), true);
  const before = countCalls('TextToSpeech', 'speak');
  const checks = countCalls('TextToSpeech', 'isLanguageSupported');
  engineVoices = [network]; // The old local slot now addresses an online voice.
  handlers.TextToSpeech.getSupportedVoices = () => { throw new Error('busy'); };
  assert.equal(await say(), false);
  assert.match(notices[0], /try again/);
  handlers.TextToSpeech.getSupportedVoices = () => ({});
  assert.equal(await say(), false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
  assert.equal(countCalls('TextToSpeech', 'isLanguageSupported'), checks, 'a failed lookup is not a confirmed empty list');
});

test('a timed-out voice lookup cannot block a new tap or overwrite its result', async (t) => {
  const lookup = handlers.TextToSpeech.getSupportedVoices;
  const old = engineVoices;
  t.after(() => { handlers.TextToSpeech.getSupportedVoices = lookup; engineVoices = old; });
  let finish;
  handlers.TextToSpeech.getSupportedVoices = () => new Promise(resolve => { finish = resolve; });
  const before = countCalls('TextToSpeech', 'speak');
  const first = speech.speak('merhaba', { lang: 'tr-TR' });
  await flush();
  mock.timers.tick(1500);
  assert.equal(await first, false);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
  handlers.TextToSpeech.getSupportedVoices = lookup;
  engineVoices = [EN, TR];
  assert.equal(await speech.speak('merhaba', { lang: 'tr-TR' }), true);
  assert.equal(calls.findLast(c => c.method === 'speak').options.voice, 1);
  finish({ voices: [EN] });
  await flush();
  assert.equal(speech.pickVoice('tr-TR').voiceURI, TR.voiceURI);
  assert.equal(countCalls('TextToSpeech', 'speak'), before + 1);
});

test('native Automatic prefers a local course voice while respecting saved choices and Standard Arabic', async (t) => {
  const old = engineVoices;
  t.after(() => { engineVoices = old; });
  const remote = voice('tr-tr-x-cfs-network', 'tr-TR', 'Premium');
  const msa = voice('ar-sa-x-a-network', 'ar-SA', 'Natural');
  const egypt = voice('ar-eg-x-a-local', 'ar-EG');
  const world = voice('majed', 'ar-001');
  engineVoices = [remote, TR, egypt, msa];
  assert.equal(await speech.speak('merhaba', { lang: 'tr-TR' }), true);
  assert.equal(calls.findLast(c => c.method === 'speak').options.voice, 1);
  assert.equal(speech.pickVoice('tr-TR', { voiceURI: remote.voiceURI }).voiceURI, remote.voiceURI);
  assert.equal(speech.pickVoice('tr-TR', { voiceURI: remote.voiceURI, localOnly: true }).voiceURI, TR.voiceURI);
  const opts = { regions: ['ar-SA', 'ar-001'] };
  assert.equal(speech.pickVoice('ar-SA', opts).voiceURI, msa.voiceURI);
  assert.equal(speech.pickVoice('ar-SA', { ...opts, localOnly: true }).voiceURI, egypt.voiceURI);
  engineVoices = [...engineVoices, world];
  assert.equal(await speech.speak('مرحبا', { ...opts, lang: 'ar-SA' }), true);
  assert.equal(calls.findLast(c => c.method === 'speak').options.voice, 4);
  assert.equal(speech.pickVoice('ar-SA', { ...opts, voiceURI: msa.voiceURI }).voiceURI, msa.voiceURI);
});

test('native Standard Arabic keeps a neutral download ahead of a dialect or a network voice', async (t) => {
  const { default: ar } = await import('../js/languages/ar/index.js');
  const old = engineVoices;
  t.after(() => { engineVoices = old; });
  const egypt = voice('egypt', 'ar-EG', 'Premium');
  const saudi = voice('ar-sa-x-a-network', 'ar-SA', 'Natural');
  const played = () => calls.findLast(c => c.method === 'speak').options.voice;
  for (const neutral of [AR, voice('arabic', 'ar_XA'), voice('majed', 'ar-001')]) {
    engineVoices = [egypt, saudi, neutral];
    assert.equal(await speech.sayFor(ar, ar.sampleSentence), true);
    assert.equal(played(), 2, neutral.lang);
    assert.equal(await speech.sayFor(ar, { text: '12', lang: ar.speechLang }), true);
    assert.equal(played(), 2, 'numbers keep the same installed voice');
    assert.equal(await speech.sayFor(ar, ar.byId('عاملايه')), true);
    assert.equal(played(), 0, 'Egyptian words keep their dialect');
  }
  engineVoices = [voice('general', 'ar', 'Premium'), voice('majed', 'ar-001')];
  for (const text of [ar.sampleSentence, { text: '12', lang: ar.speechLang }]) {
    assert.equal(await speech.sayFor(ar, text), true);
    assert.equal(played(), 1, 'World Arabic takes precedence over an unspecified accent');
  }
  engineVoices = [voice('compact', 'ar-SA'), voice('majed', 'ar-001', 'Premium')];
  for (const text of [ar.sampleSentence, { text: '12', lang: ar.speechLang }]) {
    assert.equal(await speech.sayFor(ar, text), true);
    assert.equal(played(), 1, 'recognize Premium World Arabic alongside a standard Saudi voice');
  }
  engineVoices = [egypt, voice('ar-xa-x-ard-network', 'ar')];
  assert.equal(await speech.sayFor(ar, ar.sampleSentence), true);
  assert.equal(played(), 0, 'a language-only label does not justify sending text online');
});

test('an Egyptian speaker saved for Standard Arabic cannot override Egyptian Automatic', async (t) => {
  const { default: ar } = await import('../js/languages/ar/index.js');
  const old = engineVoices;
  t.after(() => { engineVoices = old; });
  const online = voice('ar-eg-x-a-network', 'ar-EG');
  const local = voice('ar-eg-x-b-local', 'ar-EG');
  engineVoices = [online, local];
  const voices = { ar: online.voiceURI };
  const target = ar.byId('عاملايه');
  const played = () => calls.findLast(c => c.method === 'speak').options.voice;
  await speech.sayFor(ar, ar.sampleSentence, { voices });
  assert.equal(played(), 0, 'explicit choice on the Standard Arabic selector');
  await speech.sayFor(ar, target, { voices });
  assert.equal(played(), 1, 'Egyptian Automatic prefers an installed voice');
  await speech.sayFor(ar, target, { voices: { ...voices, 'ar-EG': online.voiceURI } });
  assert.equal(played(), 0, 'a saved Egyptian voice still wins');
});

test('listen(): the safety timer of a failed attempt does not stop the next attempt', async () => {
  // Attempt 1: the recogniser gives up straight away ("No speech input").
  handlers.SpeechRecognition.start = () => { throw new Error('No speech input'); };
  const first = speech.listen({ lang: 'tr-TR', timeout: 8000 });
  assert.deepEqual(await first.result, { ok: false, error: 'no-speech' });

  // Attempt 2, five seconds later, keeps listening until stop() is called.
  mock.timers.tick(5000);
  let finish;
  handlers.SpeechRecognition.start = () => new Promise((resolve) => { finish = resolve; });
  handlers.SpeechRecognition.stop = () => finish?.({ matches: [] });
  const stopsBefore = countCalls('SpeechRecognition', 'stop');
  const second = speech.listen({ lang: 'tr-TR', timeout: 8000 });
  await flush();
  // 8 s after attempt 1 began: its timer must be gone.
  mock.timers.tick(3000);
  await flush();
  assert.equal(countCalls('SpeechRecognition', 'stop'), stopsBefore, 'attempt 2 was not cut off');
  // Attempt 2's own limit still applies.
  mock.timers.tick(5000);
  await flush();
  assert.equal(countCalls('SpeechRecognition', 'stop'), stopsBefore + 1);
  assert.deepEqual(await second.result, { ok: false, error: 'no-speech' });
});

test('listen(): a successful attempt clears its timer too', async () => {
  handlers.SpeechRecognition.start = () => ({ matches: ['merhaba'] });
  const stopsBefore = countCalls('SpeechRecognition', 'stop');
  const res = await speech.listen({ lang: 'tr-TR', timeout: 8000 }).result;
  assert.equal(res.ok, true);
  mock.timers.tick(10000);
  await flush();
  assert.equal(countCalls('SpeechRecognition', 'stop'), stopsBefore);
});

test('backAction: dialog first, exit only from a top-level screen, else back or home', () => {
  const { backAction } = native;
  assert.equal(backAction({ dialogOpen: true, atRoot: true, canGoBack: true }), 'close-dialog');
  assert.equal(backAction({ dialogOpen: true, atRoot: false, canGoBack: false }), 'close-dialog');
  assert.equal(backAction({ dialogOpen: false, atRoot: true, canGoBack: true }), 'exit');
  assert.equal(backAction({ dialogOpen: false, atRoot: true, canGoBack: false }), 'exit');
  assert.equal(backAction({ dialogOpen: false, atRoot: false, canGoBack: true }), 'back');
  assert.equal(backAction({ dialogOpen: false, atRoot: false, canGoBack: false }), 'home');
});

test('onBackButton: subscribes to the App plugin\'s backButton event on Android only', async () => {
  const seen = [];
  platform = 'ios';
  native.onBackButton((e) => seen.push(e));
  await flush();
  assert.equal(listeners['App.backButton'], undefined, 'iOS has no back button');

  platform = 'android';
  native.onBackButton((e) => seen.push(e));
  await flush();
  listeners['App.backButton']({ canGoBack: true });
  assert.deepEqual(seen, [{ canGoBack: true }]);
});

test('leaveApp: moves the app to the background, or closes it if that fails', async () => {
  const before = calls.length;
  native.leaveApp();
  await flush();
  assert.deepEqual(calls.slice(before).map((c) => `${c.plugin}.${c.method}`), ['App.minimizeApp']);

  handlers.App.minimizeApp = () => { throw new Error('not implemented'); };
  const mid = calls.length;
  native.leaveApp();
  await flush();
  assert.deepEqual(calls.slice(mid).map((c) => `${c.plugin}.${c.method}`), ['App.minimizeApp', 'App.exitApp']);
});

test('plugin().addListener rejects for a plugin the app does not have', async () => {
  await assert.rejects(native.plugin('Nope').addListener('x', () => {}), /not available/);
});

test('native speech resolves the dialect after refreshing, then retries a failed online voice with the matching text', async () => {
  const { default: ar } = await import('../js/languages/ar/index.js');
  const target = ar.byId('عاملايه');
  const sp = ar.speech(target);
  const before = calls.length;
  const old = engineVoices;
  const egypt = voice('ar-eg-x-a-network', 'ar-EG');
  engineVoices = [AR, egypt];
  handlers.TextToSpeech.speak = ({ voice }) => {
    if (voice === 1) {
      engineVoices = [EN, egypt, AR]; // A download changed the index during the first attempt.
      throw new Error('network');
    }
  };
  try {
    assert.equal(await speech.sayFor(ar, target), true);
    const attempts = calls.slice(before).filter((c) => c.method === 'speak');
    assert.deepEqual(attempts.map(({ options: o }) => [o.voice, o.text]), [[1, sp.text], [2, sp.alt.text]]);
  } finally {
    delete handlers.TextToSpeech.speak;
    engineVoices = old;
  }
});

test('a local retry never guesses an index after a failed check or cancellation', async (t) => {
  const previous = engineVoices;
  const lookup = handlers.TextToSpeech.getSupportedVoices;
  t.after(() => {
    engineVoices = previous;
    handlers.TextToSpeech.getSupportedVoices = lookup;
    delete handlers.TextToSpeech.speak;
  });
  const remote = voice('tr-tr-x-cfs-network', 'tr-TR');
  for (const reason of ['failed', 'malformed', 'cancelled']) {
    engineVoices = [TR, remote];
    handlers.TextToSpeech.getSupportedVoices = lookup;
    let finish;
    handlers.TextToSpeech.speak = () => {
      handlers.TextToSpeech.getSupportedVoices = () => new Promise((resolve, reject) => {
        finish = () => reason === 'failed' ? reject(new Error('busy'))
          : resolve({ voices: reason === 'malformed' ? [{ lang: 'tr-TR', name: 'missing ID' }, TR] : [EN, TR] });
      });
      throw new Error('network');
    };
    const before = countCalls('TextToSpeech', 'speak');
    const utterance = speech.speak('merhaba', { lang: 'tr-TR', voiceURI: remote.voiceURI });
    await flush();
    assert.equal(typeof finish, 'function', 'a retry must check the current voice list');
    if (reason === 'cancelled') speech.cancelSpeech();
    finish();
    assert.equal(await utterance, false);
    assert.equal(countCalls('TextToSpeech', 'speak'), before + 1);
  }
});

test('iPhone compares the exact download after reordering and refuses stale indexes', async (t) => {
  const previous = engineVoices;
  const lookup = handlers.TextToSpeech.getSupportedVoices;
  t.after(() => {
    engineVoices = previous;
    handlers.TextToSpeech.getSupportedVoices = lookup;
    platform = 'android';
  });
  platform = 'ios';
  const compact = voice('com.apple.voice.compact.ja-JP.Kyoko', 'ja-JP', 'Kyoko');
  const enhanced = voice('com.apple.voice.enhanced.ja-JP.Kyoko', 'ja-JP', 'Kyoko');
  engineVoices = [compact, enhanced];
  assert.equal(await speech.speak('こんにちは', { lang: 'ja-JP' }), true);
  assert.equal(calls.findLast(c => c.method === 'speak').options.voice, 1);
  engineVoices = [EN, compact, enhanced];
  let errors = 0;
  const preview = () => speech.previewVoice('こんにちは', enhanced, 0.95, () => errors++);
  assert.equal(await preview(), true);
  assert.equal(calls.findLast(c => c.method === 'speak').options.voice, 2);
  const before = countCalls('TextToSpeech', 'speak');
  engineVoices = [compact, EN, TR];
  handlers.TextToSpeech.getSupportedVoices = () => { throw new Error('voice service busy'); };
  assert.equal(await preview(), false, 'failed refresh');
  handlers.TextToSpeech.getSupportedVoices = lookup;
  assert.equal(await preview(), false, 'download removed');
  assert.equal(errors, 2);
  assert.equal(countCalls('TextToSpeech', 'speak'), before);
});

test('iOS listening checks the exact locale and both permissions before starting', async (t) => {
  const previous = handlers.SpeechRecognition;
  platform = 'ios';
  t.after(() => { handlers.SpeechRecognition = previous; platform = 'android'; });
  let microphone = 'denied';
  handlers.SpeechRecognition = {
    getSupportedLanguages: () => ({ languages: ['ar_SA', 'tr-TR'] }),
    checkPermissions: () => ({ speechRecognition: 'granted' }),
    requestPermissions: () => ({ speechRecognition: microphone }),
    start: () => ({ matches: ['مرحبا'] }),
  };
  const starts = countCalls('SpeechRecognition', 'start');
  const prompts = countCalls('SpeechRecognition', 'requestPermissions');
  const dialect = await speech.listen({ lang: 'ar-EG' }).result;
  assert.deepEqual(dialect, { ok: false, error: 'language-not-supported' });
  assert.equal(countCalls('SpeechRecognition', 'requestPermissions'), prompts);
  const denied = await speech.listen({ lang: 'ar-SA' }).result;
  assert.deepEqual(denied, { ok: false, error: 'not-allowed' });
  assert.equal(countCalls('SpeechRecognition', 'start'), starts);

  microphone = 'granted';
  assert.equal((await speech.listen({ lang: 'ar-SA' }).result).ok, true);
  assert.equal(countCalls('SpeechRecognition', 'start'), starts + 1);
});

test('an unavailable input ends the attempt without a dialect retry and releases the mic', async (t) => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; platform = 'android'; });
  const pack = { speech: () => ({ lang: 'ar-EG' }), speechLang: 'ar-SA' };
  for (const [os, error] of [
    ['ios', { code: 'audio-capture', message: 'Input failed' }],
    ['ios', new Error('audio-capture')],
    ['android', new Error('Audio recording error')],
  ]) {
    platform = os;
    handlers.SpeechRecognition = {
      getSupportedLanguages: () => ({ languages: ['ar_EG', 'ar_SA'] }),
      checkPermissions: () => ({ speechRecognition: 'granted' }),
      requestPermissions: () => ({ speechRecognition: 'granted' }),
      start: () => { throw error; },
    };
    const starts = countCalls('SpeechRecognition', 'start');
    assert.deepEqual(await speech.listenFor(pack, {}).result, { ok: false, error: 'audio-capture' });
    assert.equal(countCalls('SpeechRecognition', 'start'), starts + 1);
    assert.equal(speech.nativeAudioBusy(), false);
    handlers.SpeechRecognition.start = () => ({ matches: ['مرحبا'] });
    assert.equal((await speech.listenFor(pack, {}).result).ok, true);
    assert.equal(countCalls('SpeechRecognition', 'start'), starts + 2);
  }
});

test('leaving an iOS exercise during the permission dialog cannot start recording later', async (t) => {
  const previous = handlers.SpeechRecognition;
  platform = 'ios';
  t.after(() => { handlers.SpeechRecognition = previous; platform = 'android'; });
  let grant;
  handlers.SpeechRecognition = {
    getSupportedLanguages: () => ({ languages: ['tr_TR'] }),
    checkPermissions: () => ({ speechRecognition: 'prompt' }),
    requestPermissions: () => new Promise((resolve) => { grant = resolve; }),
    start: () => ({ matches: ['merhaba'] }),
  };
  const starts = countCalls('SpeechRecognition', 'start');
  const stops = countCalls('SpeechRecognition', 'stop');
  const session = speech.listen({ lang: 'tr-TR' });
  await flush();
  session.stop();
  grant({ speechRecognition: 'granted' });
  assert.deepEqual(await session.result, { ok: false, error: 'aborted' });
  assert.equal(countCalls('SpeechRecognition', 'start'), starts);
  assert.equal(countCalls('SpeechRecognition', 'stop'), stops);
});

// Android can pause under a translucent activity without ever sending
// appStateChange(false). The permission sheet also pauses the activity.
const pauseAndroid = () => listeners['App.pause']();
const stopAndroid = () => listeners['App.appStateChange']({ isActive: false });
const resumeAndroid = () => listeners['App.appStateChange']({ isActive: true });

test('Android pause alone stops scoring and discards late speech and comparison playback', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; delete handlers.TextToSpeech.speak; resumeAndroid(); });
  let score, finish;
  handlers.SpeechRecognition = {
    checkPermissions: () => ({ speechRecognition: 'granted' }),
    start: () => new Promise(resolve => { score = resolve; }),
  };
  const stops = countCalls('SpeechRecognition', 'stop');
  const session = speech.listen({ lang: 'tr-TR' });
  await flush();
  pauseAndroid();
  score({ matches: ['late'] });
  assert.deepEqual(await session.result, { ok: false, error: 'aborted' });
  assert.equal(countCalls('SpeechRecognition', 'stop'), stops + 1);
  assert.equal(await speech.speak('Merhaba', { lang: 'tr-TR' }), false);
  resumeAndroid();
  handlers.TextToSpeech.speak = () => new Promise(resolve => { finish = resolve; });
  const preview = speech.previewVoice('Merhaba', TR, 1);
  await flush();
  const interrupt = t.mock.fn();
  t.after(speech.onComparisonInterrupt(interrupt));
  pauseAndroid();
  resumeAndroid();
  finish({});
  assert.equal(await preview, false);
  assert.equal(interrupt.mock.callCount(), 1);
  assert.equal(speech.nativeAudioBusy(), false);
});

test('Android holds only an explicit speech permission request until resume', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; resumeAndroid(); });
  let grant;
  const pending = () => new Promise(resolve => { grant = () => resolve({ speechRecognition: 'granted' }); });
  handlers.SpeechRecognition = { requestPermissions: pending, start: () => ({ matches: ['merhaba'] }) };
  for (const reason of ['checking', 'background', 'timeout', 'resume']) {
    handlers.SpeechRecognition.checkPermissions = reason === 'checking' ? pending : () => ({ speechRecognition: 'prompt' });
    const starts = countCalls('SpeechRecognition', 'start');
    const session = speech.listen({ lang: 'tr-TR' });
    await flush();
    pauseAndroid();
    grant();
    await flush();
    assert.equal(countCalls('SpeechRecognition', 'start'), starts);
    assert.equal((await speech.listen({ lang: 'tr-TR' }).result).error, 'aborted');
    if (reason === 'background') stopAndroid();
    if (reason === 'timeout') mock.timers.tick(2000);
    resumeAndroid();
    assert.equal((await session.result).ok, reason === 'resume', reason);
    assert.equal(countCalls('SpeechRecognition', 'start'), starts + Number(reason === 'resume'));
  }
});

test('Android pauses a recording grant, releases live tracks and discards a late background grant', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    Object.defineProperty(globalThis, 'navigator', original);
    delete globalThis.MediaRecorder;
    resumeAndroid();
  });
  let starts = 0;
  let grant;
  const getUserMedia = () => new Promise(resolve => { grant = track => resolve({ getTracks: () => [track] }); });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia } } });
  globalThis.MediaRecorder = class {
    start() { starts++; this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Blob(['partial']) });
      this.onstop();
    }
  };
  const track = { enabled: true, stop: t.mock.fn() };
  const pending = speech.startRecording();
  pauseAndroid();
  grant(track);
  await flush();
  assert.equal(starts, 0);
  assert.equal(track.enabled, false);
  resumeAndroid();
  const clip = await pending;
  assert.equal(track.enabled, true);
  pauseAndroid();
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(await clip.stopped, null);
  assert.equal(await speech.startRecording(), null);
  resumeAndroid();

  const delayed = speech.startRecording();
  pauseAndroid();
  stopAndroid();
  resumeAndroid();
  const late = { enabled: true, stop: t.mock.fn() };
  grant(late);
  assert.equal(await delayed, null);
  await flush();
  assert.equal(late.stop.mock.callCount(), 1);
  assert.equal(starts, 1);
});

test('a background interruption aborts a native session even if the recogniser never replies', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; });
  handlers.SpeechRecognition = {
    checkPermissions: () => ({ speechRecognition: 'granted' }),
    start: () => new Promise(() => {}),
    stop: () => ({}),
  };
  const stops = countCalls('SpeechRecognition', 'stop');
  const session = speech.listen({ lang: 'tr-TR' });
  await flush();
  listeners['App.appStateChange']({ isActive: false });
  assert.deepEqual(await session.result, { ok: false, error: 'aborted' });
  mock.timers.tick(20000);
  await flush();
  assert.equal(countCalls('SpeechRecognition', 'stop'), stops + 1);
  // Requests queued before the activity resumes must not open a mic or speak.
  const starts = countCalls('SpeechRecognition', 'start');
  assert.equal((await speech.listen({ lang: 'tr-TR' }).result).error, 'aborted');
  assert.equal(countCalls('SpeechRecognition', 'start'), starts);
  assert.equal(await speech.speak('Merhaba', { lang: 'tr-TR' }), false);
  listeners['App.appStateChange']({ isActive: true });
  const next = speech.listen({ lang: 'tr-TR', timeout: 3000 });
  await flush();
  mock.timers.tick(3000);
  mock.timers.tick(2000);
  assert.deepEqual(await next.result, { ok: false, error: 'no-speech' });
  assert.equal(countCalls('SpeechRecognition', 'stop'), stops + 2);
});

test('a late native start is stopped again unless the learner began another attempt', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; });
  handlers.SpeechRecognition = {
    checkPermissions: () => ({ speechRecognition: 'granted' }),
    start: () => new Promise(() => {}),
    stop: () => ({}),
  };
  const stops = () => countCalls('SpeechRecognition', 'stop');
  const before = stops();
  const started = () => listeners['SpeechRecognition.listeningState']({ status: 'started' });
  const attempt = speech.listen({ lang: 'tr-TR' });
  await flush();
  listeners['App.appStateChange']({ isActive: false });
  assert.equal((await attempt.result).error, 'aborted');
  started();
  assert.equal(stops(), before + 2, 'the engine started after the first stop');
  listeners['App.appStateChange']({ isActive: true });
  const next = speech.listen({ lang: 'tr-TR' });
  await flush();
  started();
  assert.equal(stops(), before + 2, 'a new active session must be left alone');
  listeners['App.appStateChange']({ isActive: false });
  await next.result;
  listeners['App.appStateChange']({ isActive: true });
});

test('Egyptian practice prefers the requested locale and retries only a confirmed missing dialect', async t => {
  const { default: ar } = await import('../js/languages/ar/index.js');
  const word = ar.words.find(w => w.dialect === 'Egyptian');
  const previous = handlers.SpeechRecognition;
  platform = 'ios';
  t.after(() => { handlers.SpeechRecognition = previous; platform = 'android'; });
  let languages = ['ar_SA'];
  const starts = [];
  handlers.SpeechRecognition = {
    getSupportedLanguages: () => ({ languages }),
    requestPermissions: () => ({ speechRecognition: 'granted' }),
    start: ({ language }) => { starts.push(language); return { matches: [word.tr] }; },
  };
  assert.ok((await speech.listenFor(ar, word).result).ok);
  assert.deepEqual(starts, ['ar-SA']);
  languages = ['ar_SA', 'ar_EG'];
  assert.ok((await speech.listenFor(ar, word).result).ok);
  assert.deepEqual(starts, ['ar-SA', 'ar-EG']);
  const queries = () => countCalls('SpeechRecognition', 'getSupportedLanguages');
  const before = queries();
  handlers.SpeechRecognition.requestPermissions = () => ({ speechRecognition: 'denied' });
  assert.equal((await speech.listenFor(ar, word).result).error, 'not-allowed');
  languages = null;
  assert.equal((await speech.listenFor(ar, word).result).error, 'locale-unavailable');
  assert.equal(queries(), before + 2);
  assert.deepEqual(starts, ['ar-SA', 'ar-EG']);
});

test('a recogniser error after the recording deadline cannot start another attempt', async t => {
  const previous = handlers.SpeechRecognition;
  t.after(() => { handlers.SpeechRecognition = previous; });
  const starts = [];
  let reject;
  handlers.SpeechRecognition = {
    checkPermissions: () => ({ speechRecognition: 'granted' }),
    start: ({ language }) => {
      starts.push(language);
      return new Promise((_, fail) => { reject = fail; });
    },
    stop: () => reject(new Error('Language not supported')),
  };
  const ar = { speechLang: 'ar-SA', speech: () => ({ lang: 'ar-EG' }) };
  const session = speech.listenFor(ar, {}, { maxMs: 12000 });
  await flush();
  mock.timers.tick(12000);
  await flush();
  assert.deepEqual(starts, ['ar-EG']);
  assert.equal((await session.result).ok, false);
});
