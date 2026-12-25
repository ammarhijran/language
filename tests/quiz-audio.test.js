import { test } from 'node:test';
import assert from 'node:assert/strict';

// Deliver even disabled taps so we exercise the guard inside each answer handler.
class Element extends EventTarget {
  children = [];
  className = '';
  classList = { add: name => { this.className += ' ' + name; } };
  setAttribute(key, value) { this[key] = value; }
  toggleAttribute(key, value) { this[key] = value; }
  get textContent() { return this.children.map(child => child.textContent ?? child).join(''); }
  set textContent(value) { this.children = [value]; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  click() { this.dispatchEvent(new Event('click')); }
  focus() { document.activeElement = this; }
  find(match) {
    if (match(this)) return this;
    for (const child of this.children) {
      const result = child instanceof Element && child.find(match);
      if (result) return result;
    }
  }
  byClass(name) { return this.find(el => el.className.split(/\s+/).includes(name)); }
  byText(text) { return this.find(el => el.textContent === text); }
}
const Capacitor = {
  isNativePlatform: () => true, getPlatform: () => 'ios',
  PluginHeaders: [{ name: 'TextToSpeech' }],
  async nativePromise(plugin, method) {
    if (method === 'getSupportedVoices') {
      return { voices: [{ name: 'English', lang: 'en-US', localService: true, voiceURI: 'en' }] };
    }
    throw new Error('Unexpected voice operation');
  },
};
globalThis.Node = Element;
globalThis.window = Object.assign(new EventTarget(), { Capacitor, scrollTo() {} });
globalThis.document = Object.assign(new EventTarget(), { createElement: () => new Element() });
const { default: pronounce } = await import('../js/views/pronounce.js');
const { default: tr } = await import('../js/languages/tr/index.js');
const { sayFor } = await import('../js/speech.js');
const letters = {
  code: 'uk', letterName: letter => letter.label,
  alphabet: [...'АБВГДЕЖЗИК'].map((upper, i) => ({ upper, label: String(i), ex: [upper + 'а', 'example'] })),
};
const flush = () => new Promise(resolve => setImmediate(resolve));
const key = key => document.dispatchEvent(Object.assign(new Event('keydown'), { key }));

function quiz(t, lang, say, random = 0) {
  t.mock.method(Math, 'random', () => random);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const cleanup = [], activity = [], results = [];
  const close = () => cleanup.splice(0).forEach(fn => fn());
  t.after(close);
  const ctx = {
    lang, say, settings: { autoplay: false }, onCleanup: fn => cleanup.push(fn),
    speech: { cancelSpeech: t.mock.fn() },
    store: {
      getCards: () => ({}), logActivity: (_, data) => activity.push(data),
      logSkill: (_, skill, ok) => results.push({ skill, ok }),
    },
    game: { earQuiz: data => results.push(data) },
  };
  const view = lang === tr ? pronounce(ctx, 'ear') : pronounce(ctx, 'alphabet', 'quiz');
  if (lang === tr) view.byText('Quiz me (10 rounds)').click();
  return { view, close, activity, results, cancel: ctx.speech.cancelSpeech };
}

function tryLocked(view) {
  const options = view.byClass('options').children;
  assert.ok(options.every(button => button.disabled));
  options[0].click();
  key('2');
  key('Enter');
  assert.equal(view.byClass('feedback').textContent, '');
  assert.equal(view.byClass('options').children, options);
}

test('Ear training scores only completed playback, including a replay that overtakes autoplay', async t => {
  const first = Promise.withResolvers(), second = Promise.withResolvers();
  const requests = [first.promise, second.promise];
  const { view, activity, results } = quiz(t, tr, () => requests.shift() ?? Promise.resolve(true));
  tryLocked(view);
  t.mock.timers.tick(300);
  key('r');
  first.resolve(true);
  await flush();
  tryLocked(view);
  second.resolve(false);
  await flush();
  tryLocked(view);
  assert.ok(view.byText('Back to the pairs'));
  view.byClass('listen-prompt').find(el => el.className === 'btn small' && el.textContent === 'Slowly').click();
  await flush();
  for (let i = 0; i < 10; i++) {
    if (i) {
      tryLocked(view);
      t.mock.timers.tick(300);
      await flush();
    }
    const option = view.byClass('option');
    assert.equal(option.disabled, false);
    key('1');
    option.click();
    key('Enter');
  }
  assert.deepEqual(activity, [{ practiced: 10 }]);
  assert.deepEqual(results, [{ lang: 'tr', correct: 10, total: 10 }]);
});

test('Ear training can exit unscored when iOS has no course voice for an early manual replay', async t => {
  const say = t.mock.fn(target => sayFor(tr, target));
  const { view, activity, results } = quiz(t, tr, say);
  view.byClass('big-play').click();
  await flush();
  t.mock.timers.tick(300);
  assert.equal(say.mock.callCount(), 1);
  tryLocked(view);
  view.byText('Back to the pairs').click();
  key('r');
  assert.equal(say.mock.callCount(), 1);
  assert.ok(view.byText('Quiz me (10 rounds)'));
  assert.deepEqual([activity, results], [[], []]);
});

test('Alphabet holds taps and shortcuts until a successful replay and relocks on the next word', async t => {
  const replay = Promise.withResolvers();
  const { view, activity, results } = quiz(t, letters, (_, options) =>
    options?.auto ? Promise.reject(new Error('no voice')) : replay.promise);
  tryLocked(view);
  await flush();
  assert.ok(view.byText('Skip this letter'));
  tryLocked(view);
  view.find(el => el.id === 'letter-hear').click();
  tryLocked(view);
  replay.resolve(true);
  await flush();
  const option = view.byClass('option');
  assert.equal(option.disabled, false);
  option.click();
  key('2');
  key('Enter');
  await flush();
  tryLocked(view);
  assert.deepEqual(activity, [{ practiced: 1 }]);
  assert.equal(results.length, 1);
});

test('A round with no working voice still ends: each silent letter can be skipped unscored', async t => {
  const { view, activity, results } = quiz(t, letters, () => Promise.resolve(false));
  for (let i = 0; i < 10; i++) {
    await flush();
    tryLocked(view);
    const skip = view.byText('Skip this letter');
    skip.click();
    skip.click(); // a double tap skips one letter, not two
  }
  assert.ok(view.byText('Round done'));
  assert.ok(view.byText('0/0'));
  assert.ok(view.byText('No letter was scored.'));
  assert.deepEqual([activity, results], [[], []]);
});

test('Interrupted, timed out or retired words cannot unlock a question with a late success', async t => {
  const requests = [];
  const { view, close, cancel, results } = quiz(t, letters, () => {
    const pending = Promise.withResolvers();
    requests.push(pending);
    return pending.promise;
  });
  const play = view.find(el => el.id === 'letter-hear');
  window.dispatchEvent(new Event('blur'));
  requests[0].resolve(true);
  await flush();
  tryLocked(view);
  play.click();
  t.mock.timers.tick(12_000);
  assert.equal(cancel.mock.callCount(), 1);
  requests[1].resolve(true);
  await flush();
  tryLocked(view);
  assert.ok(view.byText('Skip this letter'));
  play.click();
  close();
  requests[2].resolve(true);
  await flush();
  tryLocked(view);
  assert.deepEqual(results, []);
});

test('Visual Alphabet questions remain answerable without audio', t => {
  const say = t.mock.fn();
  const { activity, results } = quiz(t, letters, say, 0.5);
  key('1');
  assert.deepEqual(activity, [{ practiced: 1 }]);
  assert.equal(results.length, 1);
  assert.equal(say.mock.callCount(), 0);
});
