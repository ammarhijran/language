import { test } from 'node:test';
import assert from 'node:assert/strict';

// Only the operations used by the question and its answer sheet.
class Element extends EventTarget {
  children = [];
  className = '';
  classList = {
    add: name => { this.className += ' ' + name; },
    contains: name => this.className.split(/\s+/).includes(name),
  };
  setAttribute(key, value) { this[key] = value; }
  toggleAttribute(key, value) { this[key] = value; }
  get textContent() { return this.children.map(child => child.textContent ?? child).join(''); }
  set textContent(value) { this.children = [value]; }
  append(...children) { this.children.push(...children); }
  prepend(...children) { this.children.unshift(...children); }
  replaceChildren(...children) { this.children = children; }
  click() { this.dispatchEvent(new Event('click')); }
  focus() { document.activeElement = this; }
  querySelector(selector) {
    for (const child of this.children) {
      if (!(child instanceof Element)) continue;
      if (child.classList.contains(selector.slice(1))) return child;
      const match = child.querySelector(selector);
      if (match) return match;
    }
    return null;
  }
}

const english = { name: 'English', lang: 'en-US', localService: true, voiceURI: 'en' };
let voices = [english];
const Capacitor = {
  isNativePlatform: () => true, getPlatform: () => 'ios',
  PluginHeaders: [{ name: 'TextToSpeech' }],
  async nativePromise(plugin, method) {
    if (method === 'getSupportedVoices') return { voices };
    if (method === 'stop') return {};
    throw new Error('Unexpected voice operation');
  },
};
globalThis.window = Object.assign(new EventTarget(), { Capacitor });
globalThis.document = Object.assign(new EventTarget(), { createElement: () => new Element() });
globalThis.Node = Element;
const { listen } = await import('../js/exercises.js');
const { default: tr } = await import('../js/languages/tr/index.js');
const { sayFor } = await import('../js/speech.js');
const { GOOD } = await import('../js/srs.js');
const word = tr.byId('merhaba');
const flush = () => new Promise(resolve => setImmediate(resolve));

function question(say) {
  const cleanups = [], answers = [], results = [];
  const el = listen({
    lang: tr, settings: { autoplay: false }, say,
    onCleanup: fn => cleanups.push(fn), onAnswer: result => answers.push(result),
  }, word, result => results.push(result));
  return { el, answers, results, close: () => cleanups.forEach(fn => fn()) };
}

test('the first Listening card remains answerable when iOS has no course voice', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { el, close, answers, results } = question(entry => sayFor(tr, entry));
  t.after(close);
  const options = el.querySelector('.options').children.slice();
  assert.ok(el.querySelector('.listen-prompt'));
  await flush();
  t.mock.timers.tick(300);
  await flush();
  assert.equal(el.querySelector('.prompt-word')?.textContent, word.tr);
  assert.equal(el.querySelector('.kicker').textContent, 'What does this mean?');
  assert.deepEqual(el.querySelector('.options').children, options);
  assert.deepEqual(answers, []);
  options.find(button => button.querySelector('.option-label').textContent === word.en).click();
  el.querySelector('.continue').click();
  assert.deepEqual(answers, [{ correct: true, rating: GOOD }]);
  assert.deepEqual(results, answers);
});

test('late audio failures cannot replace a replay, an answer or a retired card', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  voices = [english, { ...english, lang: 'tr-TR', voiceURI: 'tr' }];
  document.dispatchEvent(new Event('resume'));
  await flush();
  for (const action of ['replay', 'answer', 'blur', 'leave']) {
    const pending = Promise.withResolvers();
    const { el, close } = question((entry, options) => options?.auto ? pending.promise : Promise.resolve(true));
    t.mock.timers.tick(300);
    if (action === 'replay') el.querySelector('.big-play').click();
    if (action === 'answer') el.querySelector('.option').click();
    if (action === 'blur') window.dispatchEvent(new Event('blur'));
    if (action === 'leave') close();
    pending.resolve(false);
    await flush();
    assert.equal(el.querySelector('.prompt-word'), null, action);
    if (action !== 'leave') close();
  }
});
