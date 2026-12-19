// Open Practice directly, before the iOS bridge has listed installed voices.
import test from 'node:test';
import assert from 'node:assert/strict';

test('Hands-free can start during lookup and restores saved English options after a download', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controls = [];
  globalThis.Node = class extends EventTarget {
    constructor() { super(); controls.push(this); }
    setAttribute(key, value) { this[key] = value; }
    toggleAttribute(key, on) { this[key] = on; }
    classList = { add() {}, remove() {} };
    append() {}
    replaceChildren() {}
  };
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', createElement: () => new Node() });
  const saved = new Map([['lisan:handsfree', JSON.stringify({ english: true, recall: true, twice: false })]]);
  globalThis.localStorage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const first = Promise.withResolvers();
  const voice = lang => ({ lang, name: lang, voiceURI: lang, localService: true });
  let voices = [voice('tr-TR')];
  const spoken = [];
  const bridge = {
    isNativePlatform: () => true, getPlatform: () => 'ios', PluginHeaders: [{ name: 'TextToSpeech' }],
    async nativePromise(plugin, method, opts) {
      if (method === 'getSupportedVoices') { await first.promise; return { voices }; }
      if (method === 'speak') spoken.push(opts.lang);
      return {};
    },
  };
  globalThis.window = Object.assign(new EventTarget(), { Capacitor: bridge });
  const { default: practice } = await import('../js/views/practice.js');
  const speech = await import('../js/speech.js');
  const cleanups = [];
  let heard = 0;
  practice({
    lang: { code: 'tr', words: Array.from({ length: 4 }, () => ({ tr: 'su', en: 'water' })), fullReading: () => '' },
    store: { logActivity() { heard++; } },
    say: word => speech.speak(word.tr, { lang: 'tr-TR' }),
    onCleanup: fn => cleanups.push(fn),
  }, 'handsfree', 'all');
  t.after(() => cleanups.forEach(fn => fn()));
  const byId = id => controls.find(el => el.id === id);
  const play = controls.find(el => el.className?.includes('hf-play'));
  const toggle = () => play.dispatchEvent(new Event('click'));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const check = enabled => {
    for (const control of [byId('hf-english'), byId('hf-recall')]) {
      assert.equal(control.disabled, !enabled);
      assert.equal(control.checked, enabled);
    }
  };
  check(false);
  assert.match(byId('hf-english-status').textContent, /checking/);
  toggle();
  assert.equal(controls.find(el => el.className === 'hf-step').textContent, 'Listen…');
  first.resolve();
  await flush();
  check(false);
  assert.match(byId('hf-english-status').textContent, /no English voice/);
  assert.deepEqual(spoken, ['tr-TR']);
  t.mock.timers.tick(1500);
  await flush();
  assert.equal(heard, 1, 'no missing English prompt held the round');
  toggle();
  const pause = byId('hf-pause');
  pause.value = '1.6';
  pause.dispatchEvent(new Event('change'));
  const prefs = JSON.parse(saved.get('lisan:handsfree'));
  assert.deepEqual([prefs.english, prefs.recall, prefs.pause], [true, true, 1.6]);

  voices = [...voices, voice('en-GB')];
  document.dispatchEvent(new Event('resume'));
  await flush();
  check(true);
  toggle();
  await flush();
  assert.deepEqual(spoken, ['tr-TR', 'en-GB'], 'the next word starts with the saved recall prompt');
});
