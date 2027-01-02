// Sessions in focus mode and the answer sheet, without a browser: a tiny fake
// DOM stands in for the page. Checks that the app's bars are hidden while a
// session runs and come back after it (finish, ✕, leaving the screen), that
// every exercise puts its main action and, once answered, the verdict, the
// answer and Continue in the docked sheet, that Continue takes the focus and
// Enter continues, that XP is scored with the answer (once), that an answer counts
// for its word once, also when the round is left before Continue, and that a wrong
// answer buzzes where the device can. Also checks css/session.css.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// ---------- Fake browser (set up before the app modules load) ----------

class FakeNode {}
class FakeText extends FakeNode {
  constructor(text) { super(); this.data = text; this.parentNode = null; }
  get textContent() { return this.data; }
}
class FakeEl extends FakeNode {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.listeners = {};
    this.className = '';
    this.dataset = {};
    this.value = '';
    this.readOnly = false;
    const style = {};
    this.style = { setProperty: (k, v) => { style[k] = v; }, removeProperty: (k) => { delete style[k]; }, get: (k) => style[k] };
  }
  get classList() {
    const list = () => this.className.split(/\s+/).filter(Boolean);
    return {
      add: (...cs) => { for (const c of cs) if (!list().includes(c)) this.className = [...list(), c].join(' '); },
      remove: (...cs) => { this.className = list().filter((x) => !cs.includes(x)).join(' '); },
      contains: (c) => list().includes(c),
      toggle: (c, on = !list().includes(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; },
    };
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; }
  get hidden() { return 'hidden' in this.attrs; }
  set hidden(v) { this.toggleAttribute('hidden', v); }
  get disabled() { return 'disabled' in this.attrs; }
  set disabled(v) { this.toggleAttribute('disabled', v); }
  set innerHTML(v) { this.html = v; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatch(type, extra = {}) {
    const e = { type, target: this, currentTarget: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    (this.listeners[type] || []).forEach((fn) => fn(e));
    return e;
  }
  click() { return this.dispatch('click'); }
  adopt(n) { n = typeof n === 'string' ? new FakeText(n) : n; n.parentNode?.children && n.parentNode !== this && n.remove?.(); n.parentNode = this; return n; }
  append(...nodes) { for (const n of nodes) this.children.push(this.adopt(n)); }
  prepend(...nodes) { this.children.unshift(...nodes.map((n) => this.adopt(n))); }
  replaceChildren(...nodes) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this.append(...nodes); }
  remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter((c) => c !== this); this.parentNode = null; } }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get isConnected() { return body.contains(this); }
  querySelector(selector) {
    if (/^\.[\w-]+$/.test(selector)) return this.find(cls(selector.slice(1)));
    throw new Error('Unexpected selector ' + selector);
  }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(String(t)); }
  focus() { document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = document.body; }
  /** Depth-first search (test helper). */
  find(pred) {
    for (const c of this.children) {
      if (!(c instanceof FakeEl)) continue;
      if (pred(c)) return c;
      const hit = c.find(pred);
      if (hit) return hit;
    }
    return null;
  }
  findAll(pred, out = []) {
    for (const c of this.children) {
      if (!(c instanceof FakeEl)) continue;
      if (pred(c)) out.push(c);
      c.findAll(pred, out);
    }
    return out;
  }
}

const docListeners = [];
const body = new FakeEl('body');
globalThis.Node = FakeNode;
globalThis.document = {
  body,
  activeElement: body,
  querySelectorAll(selector) {
    assert.equal(selector, '[role="dialog"][aria-modal="true"]:not(.leaving)');
    return body.findAll(el => el.getAttribute('role') === 'dialog' && el.getAttribute('aria-modal') === 'true' && !el.classList.contains('leaving'));
  },
  createElement: (tag) => new FakeEl(tag),
  addEventListener: (type, fn, capture = false) => docListeners.push({ type, fn, capture: !!capture }),
  removeEventListener: (type, fn, capture = false) => {
    const i = docListeners.findIndex((l) => l.type === type && l.fn === fn && l.capture === !!capture);
    if (i >= 0) docListeners.splice(i, 1);
  },
};
globalThis.window = globalThis;
globalThis.scrollTo = () => {};
const buzzes = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', vibrate: (p) => { buzzes.push(p); return true; } } });
globalThis.SpeechRecognition = class {
  start() { setTimeout(() => this.onresult?.({ results: [[{ transcript: globalThis.heard ?? '', confidence: 0.9 }]] }), 1); }
  stop() {}
  abort() {}
};

/** A key pressed with focus on `target` (capture listeners first, as in a browser). */
function press(key, target = document.activeElement, flags = {}) {
  let stopped = false;
  const e = { key, target, defaultPrevented: false, ...flags, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; } };
  for (const l of [...docListeners].sort((a, b) => b.capture - a.capture)) {
    if (l.type !== 'keydown') continue;
    if (stopped && !l.capture) break;
    l.fn(e);
  }
  return e;
}

const { languages } = await import('./all-languages.js');
const { runSession, FOCUS_CLASS } = await import('../js/session.js');
const { askFirst, ASK_STILL_MS, bottomSheet } = await import('../js/components.js');
const { useLabels } = await import('../js/labels.js');
const { loadMoreLabels } = await import('../js/moreLabels.js');
const { EXERCISES, buzzWrong } = await import('../js/exercises.js');
const { GOOD, HARD, AGAIN, DAY } = await import('../js/srs.js');
const { scoreWord } = await import('../js/compare.js');
const { phraseSentence } = await import('../js/sentences.js');
const { tr, ja, ar } = languages;

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const cls = (c) => (e) => e.classList.contains(c);
const byText = (el, text) => el.find((e) => e.tagName === 'BUTTON' && e.textContent.includes(text));
const sheetOf = (el) => el.find(cls('answer-sheet'));

function fakeCtx(lang, { gameOn = true } = {}) {
  const cleanups = [];
  const ctx = {
    lang,
    said: [],
    answers: [],
    xp: 0,
    settings: { gameOn, autoplay: false },
    speech: { cancelSpeech() {} },
    say(text) { this.said.push(text); return Promise.resolve(); },
    onCleanup(fn) { cleanups.push(fn); },
    toast() {},
    inSession: false,
    game: {
      totalXp: () => ctx.xp,
      answer: (a) => { ctx.answers.push(a); ctx.xp += a.rating === AGAIN ? 2 : 10; },
      sessionEnd() {},
      spoke() {},
    },
    /** The screen goes away (what app.js render() does with its cleanups). */
    leave() { cleanups.splice(0).forEach((fn) => fn()); },
  };
  return ctx;
}

/** Exercise context: cleanups collected per card, as session.js does. */
function exCtx(lang) {
  const c = fakeCtx(lang);
  c.verdicts = [];
  c.onAnswer = (r) => c.verdicts.push(r);
  return c;
}

const words = (lang, n = 3) => lang.words.filter((w) => w.cat === lang.categories[0].id).slice(0, n);

/** The option of a choice card that is right (or wrong): by its meaning, or its word for 'produce'. */
function option(el, word, right, lang = tr) {
  const label = (o) => o.find((e) => e.getAttribute('lang') === lang.code)?.textContent ?? o.find(cls('option-label')).textContent;
  return el.findAll(cls('option')).find((o) => [word.en, word.tr].includes(label(o)) === right);
}

// ---------- What an answer counts for ----------

test('no screen adds several answers to the day in one go: each counts when it is given', () => {
  // Ear training, the questions after a text or a lesson and a practised text did so up to 1.1.2, at the end of the round:
  // whoever left before it had nothing of it. The lessons' questions were found only by looking at every place like this.
  const views = new URL('../js/views/', import.meta.url);
  const calls = readdirSync(views).filter((f) => f.endsWith('.js')).concat('../components.js')
    .flatMap((f) => [...readFileSync(new URL(f, views), 'utf8').matchAll(/logActivity\((.*)\);/g)].map(([, given]) => `${f}: ${given}`));
  assert.ok(calls.length >= 7, `only ${calls.length} places found`); // countedRound(), the lessons, the reviews, the recorder
  for (const call of calls) assert.match(call, /\{ (practiced|learned|reviews): 1(,| \})/, call);
});

// ---------- The windows for rewards ----------

test('a small quiz holds the windows for rewards back until its score, or until it is left', async () => {
  // Up to 1.1.2 "Daily goal reached!" lay over the answer that had reached it.
  const quizzes = [['harmony', tr], ['iotated', languages.uk], ['particles', ja], ['sunquiz', ar], ['letterquiz', languages.uk], ['numbers', tr, '100']];
  for (const [name, lang, ...args] of quizzes) {
    const { default: draw } = await import(`../js/views/${name}.js`);
    const open = () => {
      const ctx = Object.assign(fakeCtx(lang), { counted: 0, shown: 0, rerender() {}, previous: () => null });
      ctx.store = { logActivity(code, given) { assert.equal(code, lang.code); assert.deepEqual(given, { practiced: 1 }); assert.equal(ctx.inRound, true, `${name}: counted with the windows held back`); ctx.counted++; }, logSkill() {} };
      ctx.speech.canSpeak = () => false;
      ctx.flushRewards = () => { if (!ctx.inRound) ctx.shown++; };
      const view = draw(ctx, ...args);
      const give = () => {
        if (name === 'numbers') { view.find(cls('answer-input')).value = '5'; view.find((e) => e.tagName === 'FORM').dispatch('submit'); } else view.find(cls('option')).click();
      };
      const goOn = () => (name === 'numbers' ? view.find((e) => e.tagName === 'FORM').dispatch('submit') : view.find(cls('feedback')).find(cls('primary')).click());
      return { ctx, view, give, goOn };
    };

    const whole = open();
    assert.ok(!whole.ctx.inRound, `${name}: nothing is held back before the first answer`);
    for (let n = 1; !whole.view.find(cls('summary')); n++) {
      assert.ok(n <= 12, `${name}: no end`);
      whole.give();
      assert.equal(whole.ctx.counted, n, `${name}: each answer counts when it is given`);
      assert.equal(whole.ctx.shown, 0, `${name}: no window over answer ${n}`);
      whole.goOn();
    }
    assert.equal(whole.ctx.inRound, false, `${name}: over`);
    assert.equal(whole.ctx.shown, 1, `${name}: the windows come with the score`);
    whole.ctx.leave();

    const left = open();
    left.give();
    left.ctx.leave();
    assert.deepEqual([left.ctx.counted, left.ctx.inRound, left.ctx.shown], [1, false, 1], `${name}: left after one answer`);
  }
});

test('every screen that counts answers holds the windows back: with countedRound(), or in a lesson', () => {
  const views = new URL('../js/views/', import.meta.url);
  // A lesson, a review and a practice round run in runSession(), which does it by itself. A recorded speech is counted when it is over.
  const known = { 'learn.js': 2, 'practice.js': 2, 'review.js': 1, 'read.js': 1 };
  for (const file of readdirSync(views).filter((f) => f.endsWith('.js'))) {
    const src = readFileSync(new URL(file, views), 'utf8');
    assert.equal([...src.matchAll(/\blogActivity\(/g)].length, known[file] || 0, `${file}: count with countedRound(ctx).answered(), so that no window comes over the answer`);
    assert.equal([...src.matchAll(/\bflushRewards\b/g)].length, file === 'read.js' ? 1 : 0, `${file}: end a round with countedRound(ctx).over()`);
    const rounds = [...src.matchAll(/= countedRound\(ctx\)/g)].length, ends = [...src.matchAll(/counted\.over\(\)/g)].length;
    if (rounds && file !== 'read.js') assert.ok(ends >= rounds, `${file}: a round without an end`);
  }
});

// ---------- Focus mode ----------

test('a session hides the app’s bars while it runs and brings them back on its summary', async () => {
  body.className = '';
  const ctx = fakeCtx(tr);
  const [w] = words(tr, 1);
  const root = runSession(ctx, {
    items: [{ word: w, type: 'meaning' }],
    onResult: () => null,
    onFinish: () => h('div', 'summary'),
  });
  assert.ok(body.classList.contains(FOCUS_CLASS), 'body.in-session while the session runs');
  assert.ok(ctx.inSession);
  option(root, w, true).click();
  sheetOf(root).find(cls('continue')).click();
  assert.ok(root.find(cls('summary')), 'summary shown');
  assert.ok(!body.classList.contains(FOCUS_CLASS), 'bars back on the summary');
  ctx.leave();
  assert.ok(!body.classList.contains(FOCUS_CLASS));
});

test('leaving mid-session (✕, back button, any link) ends focus mode', () => {
  body.className = 'bare';
  const ctx = fakeCtx(ja);
  runSession(ctx, { items: words(ja, 2).map((word) => ({ word, type: 'produce' })), onResult: () => null, onFinish: () => h('div', 'summary') });
  assert.ok(body.classList.contains(FOCUS_CLASS));
  ctx.leave(); // app.js runs the screen's cleanups on every route change
  assert.ok(!body.classList.contains(FOCUS_CLASS));
  assert.ok(body.classList.contains('bare'), 'other body classes are left alone');
  assert.equal(ctx.inSession, false);
  body.className = '';
});

test('the ✕ leaves at once, unless the session asks first and answers would be lost', () => {
  const plain = fakeCtx(tr);
  const r1 = runSession(plain, { items: words(tr, 2).map((word) => ({ word, type: 'meaning' })), onResult: () => null, onFinish: () => h('div', 's') });
  const exit1 = r1.find(cls('session-exit'));
  option(r1, words(tr, 2)[0], true).click();
  r1.find(cls('continue')).click();
  assert.equal(exit1.click().defaultPrevented, false, 'no question without confirmExit');
  plain.leave();

  const ctx = fakeCtx(tr);
  const ws = words(tr, 2);
  const root = runSession(ctx, {
    items: ws.map((word) => ({ word, type: 'meaning' })),
    onResult: () => null,
    onFinish: () => h('div', 's'),
    confirmExit: 'Leave? Your answers so far won’t be saved.',
  });
  const exit = root.find(cls('session-exit'));
  assert.equal(exit.click().defaultPrevented, false, 'nothing answered yet: just leave');
  option(root, ws[0], true).click();
  root.find(cls('continue')).click();
  assert.equal(exit.click().defaultPrevented, true, 'something would be lost: ask');
  body.append(root);
  const dialog = root.find((e) => e.getAttribute('role') === 'dialog');
  assert.ok(dialog);
  assert.equal(document.activeElement, byText(dialog, 'Keep going'));
  // Modal: the card’s shortcuts (1-4 answer) don’t reach the card underneath.
  press('1', document.activeElement);
  press('1', document.activeElement, { defaultPrevented: true });
  assert.equal(sheetOf(root), null, 'the second card is still unanswered');
  for (const flags of [{ isComposing: true }, { keyCode: 229 }]) {
    assert.equal(press('Escape', document.activeElement, flags).defaultPrevented, false);
    assert.ok(dialog.isConnected, 'cancelling a composition leaves the confirmation open');
  }
  press('Escape', document.activeElement, { repeat: true });
  assert.ok(dialog.isConnected, 'holding Escape cannot dismiss the confirmation');
  press('Tab');
  assert.equal(document.activeElement.textContent, 'Leave');
  assert.ok(press('Enter', document.activeElement, { repeat: true }).defaultPrevented,
    'a held Enter must not activate the Leave link');
  press('Escape');
  assert.ok(!root.find((e) => e.getAttribute('role') === 'dialog'), 'Escape keeps going');
  root.remove();
  ctx.leave();
});

/** What is waiting for a promise runs, without any time going by. */
const promises = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

test('a question before something is deleted has both its buttons in the reader’s language', async (t) => {
  // The question box of the two apps (window.confirm) says OK and Cancel in English under a Turkish or an Arabic question.
  for (const folder of ['../js/', '../js/views/']) {
    for (const file of readdirSync(new URL(folder, import.meta.url)).filter((f) => f.endsWith('.js'))) {
      const code = readFileSync(new URL(folder + file, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      assert.doesNotMatch(code, /(?<![\w.])(?:window\.)?(?:confirm|prompt)\(/, file);
    }
  }
  const box = () => body.find((e) => e.getAttribute('role') === 'dialog');
  const button = (id) => box().find((e) => e.getAttribute('id') === id);
  const opener = new FakeEl('button');
  body.append(opener);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calm = async () => { await promises(); t.mock.timers.tick(ASK_STILL_MS); };
  try {
    for (const [from, cancel] of [['tr', 'Vazgeç'], ['uk', 'Скасувати'], ['ja', 'キャンセル'], ['ar', 'إلغاء'], ['en', 'Cancel']]) {
      useLabels(from);
      await loadMoreLabels(from);
      const ctx = fakeCtx(tr);
      const ask = () => { opener.focus(); return askFirst(ctx, 'question', 'yes', { danger: true }); };
      let said = ask();
      assert.equal(button('ask-no').textContent, cancel, from);
      assert.equal(box().getAttribute('dir'), from === 'ar' ? 'rtl' : 'ltr');
      assert.equal(document.activeElement, button('ask-no'), 'Enter by habit deletes nothing');
      await calm();
      press('Tab');
      assert.equal(document.activeElement, button('ask-yes'));
      button('ask-yes').click();
      assert.equal(await said, true);
      assert.equal(box(), null);
      assert.equal(document.activeElement, opener, 'the focus goes back');
      for (const no of [() => button('ask-no').click(), () => press('Escape'), () => box().click(), () => ctx.leave()]) {
        said = ask();
        await calm();
        no();
        assert.equal(await said, false);
        assert.equal(box(), null);
      }
    }
  } finally {
    opener.remove();
    useLabels('en');
    await loadMoreLabels('en');
  }
});

test('the second tap of a double tap does not answer the question that the first one opened', async (t) => {
  // "Erase all data" can stand right where its question puts the button that says yes, and there is no way back.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ctx = fakeCtx(tr);
  const box = () => body.find((e) => e.getAttribute('role') === 'dialog');
  const button = (id) => box().find((e) => e.getAttribute('id') === id);
  let said;
  const ask = async () => { said = 'nothing yet'; askFirst(ctx, 'question', 'yes', { danger: true }).then((x) => { said = x; }); await promises(); };
  await ask();
  button('ask-yes').click();
  box().click(); // beside the card
  await promises();
  assert.equal(said, 'nothing yet');
  assert.ok(button('ask-yes').disabled, 'and the button looks like it');
  t.mock.timers.tick(ASK_STILL_MS - 1);
  box().dispatch('pointerdown'); // someone who taps on and on
  t.mock.timers.tick(ASK_STILL_MS - 1);
  assert.ok(button('ask-yes').disabled);
  t.mock.timers.tick(1);
  assert.ok(!button('ask-yes').disabled);
  box().dispatch('pointerdown'); // the touch that says yes
  button('ask-yes').click();
  await promises();
  assert.equal(said, true);
  for (const no of [() => button('ask-no').click(), () => press('Escape')]) {
    await ask();
    no();
    await promises();
    assert.equal(said, false, 'the way out is open from the start');
  }
  // The wait begins when the card has come to rest.
  let rest;
  FakeEl.prototype.getAnimations = () => [{ finished: new Promise((resolve) => { rest = resolve; }) }];
  try {
    await ask();
    t.mock.timers.tick(10 * ASK_STILL_MS);
    assert.ok(button('ask-yes').disabled, 'the card is still sliding up');
    rest();
    await promises();
    t.mock.timers.tick(ASK_STILL_MS);
    assert.ok(!button('ask-yes').disabled);
  } finally {
    delete FakeEl.prototype.getAnimations;
    ctx.leave();
  }
  await promises();
  assert.equal(said, false);
  assert.equal(box(), null);
});

test('one Escape dismisses only the upper sheet and a held key cannot close the lower one', () => {
  const ctx = fakeCtx(tr);
  const open = label => {
    const button = new FakeEl('button');
    button.className = 'sheet-focus';
    bottomSheet(ctx, { label, build: () => button });
    return button;
  };
  const lower = open('Word details');
  const upper = open('Pronunciation');
  try {
    press('Escape');
    assert.ok(!upper.isConnected);
    assert.ok(lower.isConnected, 'the lower sheet must stay open');
    assert.equal(document.activeElement, lower);
    press('Escape', lower, { repeat: true });
    press('Escape', lower, { defaultPrevented: true });
    assert.ok(lower.isConnected);
    press('Escape');
    assert.ok(!lower.isConnected);
  } finally {
    ctx.leave();
  }
});

test('the XP chip waits for the first XP; XP and combo come with the answer, scored once', () => {
  const ctx = fakeCtx(tr);
  const ws = words(tr, 2);
  const results = [];
  const root = runSession(ctx, { items: ws.map((word) => ({ word, type: 'meaning' })), onResult: (item, r) => { results.push(r); return null; }, onFinish: () => h('div', 's') });
  const chip = root.find(cls('session-xp'));
  assert.equal(chip.dataset.xp, '0', 'chip starts at 0 (hidden by css until XP arrives)');
  option(root, ws[0], false).click();
  assert.equal(ctx.answers.length, 1, 'scored as soon as the answer is shown');
  assert.equal(ctx.answers[0].rating, AGAIN);
  assert.equal(results.length, 0, 'a wrong tap can still be a slip: what it means for the word waits');
  root.find(cls('continue')).click();
  assert.equal(ctx.answers.length, 1, 'not scored again on Continue');
  assert.equal(results[0].rating, AGAIN);
  ctx.leave();
});

// ---------- An answer counts once ----------
// Until 1.1.1 the points of an answer were there as soon as it was shown, but its review only came with
// Continue: whoever left in between, or whose phone ended the app, was asked the word again.

/** A round of one card, and what it said about its word. */
function oneCard(type, word = words(tr, 1)[0], again = null) {
  const ctx = fakeCtx(tr);
  const got = [];
  const root = runSession(ctx, { items: [{ word, type }], onResult: (item, r) => { got.push(r); return got.length === 1 ? again : null; }, onFinish: () => h('div', 'summary') });
  const next = () => root.find(cls('continue')).click();
  return { ctx, got, root, word, next };
}

/** Answers the card on the screen, right or wrong. */
const give = {
  meaning: (root, word, right) => option(root, word, right).click(),
  type: (root, word, right) => {
    root.find((e) => e.tagName === 'INPUT').value = right ? word.tr : 'qqqq';
    root.find((e) => e.tagName === 'FORM').dispatch('submit');
  },
  build: (root, word, right) => {
    const order = phraseSentence(tr, word).tiles || phraseSentence(tr, word).tokens;
    for (const text of right ? order : order.toReversed()) root.find(cls('build-bank')).findAll(cls('tile')).find((t) => !t.disabled && t.children.at(-1).textContent === text).click();
    byText(root, 'Check').click();
  },
};

test('a round left before Continue counts the answer on the screen as it was shown, once', () => {
  const phrase = tr.words.find((w) => w.tr.split(' ').length >= 3 && phraseSentence(tr, w));
  for (const [type, word] of [['meaning'], ['type'], ['build', phrase]]) {
    for (const right of [true, false]) {
      const say = `${type}, ${right ? 'right' : 'wrong'}`;
      const shown = [{ correct: right, rating: right ? GOOD : AGAIN }];
      for (const goOn of [false, true]) {
        const { ctx, got, root, next, ...card } = oneCard(type, word);
        assert.deepEqual(got, [], `${say}: no answer yet`);
        give[type](root, card.word, right);
        const slip = root.find(cls('slip-btn'));
        assert.equal(!!slip, type === 'meaning' && !right, `${say}: only a wrong tap can be a slip`);
        assert.deepEqual(got, slip ? [] : shown, `${say}: saved with the verdict, unless it can still change`);
        if (goOn) { next(); assert.ok(root.find(cls('summary'))); }
        ctx.leave();
        assert.deepEqual(got, shown, `${say}: ${goOn ? 'after Continue' : 'left'}`);
        assert.equal(ctx.answers.length, 1, `${say}: the points as well`);
      }
    }
  }
  const { ctx, got } = oneCard('meaning');
  ctx.leave();
  assert.deepEqual([got, ctx.answers], [[], []], 'a question without an answer counts for nothing');
});

test('a slip is still a slip, and leaving after it adds nothing', () => {
  const { ctx, got, root, word } = oneCard('meaning');
  give.meaning(root, word, false);
  root.find(cls('slip-btn')).click();
  ctx.leave();
  assert.deepEqual(got, [{ correct: true, rating: HARD, slip: true }]);
  assert.equal(ctx.answers.length, 1);
});

test('a wrong answer that is saved at once is still asked again in the round', () => {
  const [word] = words(tr, 1);
  const { ctx, got, root, next } = oneCard('type', word, { word, type: 'meaning' });
  give.type(root, word, false);
  assert.equal(got.length, 1);
  assert.ok(!root.find(cls('option')), 'not before Continue');
  next();
  give.meaning(root, word, true);
  next();
  ctx.leave();
  assert.deepEqual(got.map((r) => r.rating), [AGAIN, GOOD]);
});

test('a word said well counts when the round is left; "Not yet - try again" is no answer', async () => {
  const [word] = words(tr, 1);
  const almost = [...word.tr].map((_, i, all) => all.with(i, 'x').join('')).concat([...word.tr].map((_, i, all) => all.with(i, 'x').with((i + 3) % all.length, 'x').join('')))
    .find((heard) => { const { score } = scoreWord(tr, word, [{ transcript: heard }]); return score >= 0.7 && score < 0.85; });
  assert.ok(almost, 'something that is almost the word');
  for (const [tries, end, wanted] of [
    [['qqq zzz'], 'leave', []],
    [[almost], 'leave', [HARD]],
    [['qqq zzz', word.tr], 'leave', [GOOD]],
    [[word.tr, 'qqq zzz'], 'leave', [GOOD]], // the best try counts, as on Continue
    [[almost, word.tr], 'continue', [GOOD]],
    [['qqq zzz'], 'continue', [AGAIN]],
  ]) {
    const { ctx, got, root, next } = oneCard('speak', word);
    for (const heard of tries) {
      globalThis.heard = heard;
      root.find(cls('mic-btn')).click();
      await wait(20);
    }
    assert.deepEqual([got, ctx.answers], [[], []], 'the learner may say it again');
    if (end === 'continue') next();
    ctx.leave();
    assert.deepEqual(got.map((r) => r.rating), wanted, `${tries.join(', ')}: ${end}`);
    assert.deepEqual(ctx.answers.map((a) => a.rating), wanted, 'the points as well');
  }
});

/** The review screen itself with what the app saves, and one word that is due. */
async function reviewing(check) {
  const { default: review } = await import('../js/views/review.js');
  const store = await import('../js/store.js');
  const [w] = words(tr, 1);
  const screen = () => {
    const ctx = Object.assign(fakeCtx(tr), { store });
    Object.assign(ctx.settings, { sessionSize: 25, dailyGoal: 20 });
    return { ctx, root: review(ctx) };
  };
  globalThis.dispatchEvent = () => true;
  try {
    await check({ store, w, screen });
  } finally {
    store.deleteCard('tr', w.id);
    delete globalThis.dispatchEvent;
  }
}

test('Review, left with the answer on the screen: a right word has its next date, a wrong one is due again', async () => {
  await reviewing(({ store, w, screen }) => {
    for (const right of [true, false]) {
      const now = Date.now();
      const card = { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: now - 1000, added: now - 2 * DAY, last: now - DAY };
      store.setCard('tr', w.id, card);
      const day = store.getDay('tr');
      const { ctx, root } = screen();
      option(root, w, right).click();
      ctx.leave();
      const saved = store.getCard('tr', w.id);
      const after = store.getDay('tr');
      assert.deepEqual([after.reviews - day.reviews, after.correct - day.correct], [1, right ? 1 : 0], 'one review more');
      assert.deepEqual([saved.reps, saved.lapses, saved.due > Date.now()], right ? [2, 0, true] : [0, 1, false]);
      const again = screen();
      assert.equal(!!again.root.find(cls('option')), !right, right ? 'nothing is left to review' : 'the word is asked again');
      again.ctx.leave();
      assert.deepEqual(store.getCard('tr', w.id), saved, 'a question without an answer changes nothing');
    }
  });
});

test('Review: an answer counts for the day on which it was given, also when Continue comes after midnight', async (t) => {
  const evening = new Date(2031, 4, 6, 23, 59, 50).getTime();
  t.mock.timers.enable({ apis: ['Date'], now: evening });
  await reviewing(({ store, w, screen }) => {
    // What each day gains, not how much it holds: on the real 6 May 2031 the tests before this one have counted there too.
    const reviews = () => [new Date(2031, 4, 6), new Date(2031, 4, 7)].map((d) => store.getDay('tr', d).reviews);
    const before = reviews();
    store.setCard('tr', w.id, { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: evening - 1000, added: evening - 2 * DAY, last: evening - DAY });
    const { ctx, root } = screen();
    option(root, w, true).click();
    t.mock.timers.setTime(evening + 20_000);
    root.find(cls('continue')).click();
    assert.match(root.textContent, /Review complete/);
    ctx.leave();
    assert.deepEqual(reviews().map((n, i) => n - before[i]), [1, 0]);
    assert.equal(store.getCard('tr', w.id).last, evening);
  });
});

// ---------- The answer sheet, per exercise ----------

test('choice: the answer opens a sheet with the verdict, the answer and Continue, which takes the focus', async () => {
  for (const type of ['meaning', 'produce', 'listen']) {
    for (const right of [true, false]) {
      const ctx = exCtx(tr);
      const [w] = words(tr, 1);
      let done = null;
      const el = EXERCISES[type](ctx, w, (r) => { done = r; });
      assert.equal(sheetOf(el), null, `${type}: no sheet before answering`);
      const opt = option(el, w, right);
      opt.click();
      const sheet = sheetOf(el);
      assert.ok(sheet.classList.contains(right ? 'good' : 'bad'), `${type}: tinted ${right ? 'good' : 'bad'}`);
      assert.ok(sheet.find(cls('verdict')), 'verdict with its icon');
      assert.ok(sheet.textContent.includes(w.tr) && sheet.textContent.includes(w.en), 'the right answer');
      const cont = sheet.find(cls('continue'));
      assert.equal(document.activeElement, cont, 'focus moves to Continue');
      assert.ok(opt.classList.contains('picked'));
      assert.ok(opt.find(cls('mark')), 'the chosen option gets ✓ / ✕');
      assert.deepEqual(ctx.verdicts, [{ correct: right, rating: right ? GOOD : AGAIN }]);
      // Screen readers hear right / wrong from the card's live region.
      await wait(200);
      const live = el.find((e) => e.getAttribute('aria-live') === 'polite' && e.classList.contains('session-sr'));
      assert.match(live.textContent, right ? /^Right!/ : /^Not quite/);
      assert.ok(live.textContent.includes(w.en));
      press('Enter', body);
      assert.deepEqual(done, { correct: right, rating: right ? GOOD : AGAIN }, 'Enter continues');
      ctx.leave?.();
    }
  }
});

test('a wrong answer buzzes briefly where the device can; a right one doesn’t; no Vibration API is fine', () => {
  buzzes.length = 0;
  const ctx = exCtx(tr);
  const [w] = words(tr, 1);
  const el = EXERCISES.meaning(ctx, w, () => {});
  option(el, w, true).click();
  assert.equal(buzzes.length, 0);
  const ctx2 = exCtx(tr);
  const el2 = EXERCISES.meaning(ctx2, w, () => {});
  option(el2, w, false).click();
  ctx2.leave();
  assert.equal(buzzes.length, 1);
  assert.ok(buzzes[0] <= 50, 'very short');
  const nav = globalThis.navigator;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node' } });
  assert.doesNotThrow(() => buzzWrong());
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', vibrate() { throw new Error('blocked'); } } });
  assert.doesNotThrow(() => buzzWrong());
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav });
  ctx.leave?.();
});

test('type: Check stays under the field; the verdict and Continue come up in the sheet', () => {
  for (const right of [true, false]) {
    const ctx = exCtx(tr);
    const [w] = words(tr, 1);
    let done = null;
    const el = EXERCISES.type(ctx, w, (r) => { done = r; });
    const form = el.find((e) => e.tagName === 'FORM');
    const input = el.find((e) => e.tagName === 'INPUT');
    assert.ok(byText(form, 'Check'), 'Check is in the form, next to the field');
    input.value = right ? w.tr : 'qqqq';
    form.dispatch('submit');
    const sheet = sheetOf(el);
    assert.ok(sheet.classList.contains(right ? 'good' : 'bad'));
    assert.ok(byText(form, 'Check').hidden, 'Check makes way for Continue');
    assert.ok(input.readOnly && input.classList.contains(right ? 'right' : 'wrong'));
    assert.equal(document.activeElement, sheet.find(cls('continue')), 'focus leaves the field (the keyboard closes)');
    assert.equal(ctx.verdicts.length, 1);
    press('Enter', body);
    assert.equal(done.correct, right);
    ctx.leave?.();
  }
});

test('build: Skip and Check sit on the bar, which becomes the answer sheet', () => {
  const ctx = exCtx(tr);
  const phrase = tr.words.find((w) => w.tr.split(' ').length >= 3 && phraseSentence(tr, w));
  let done = null;
  const el = EXERCISES.build(ctx, phrase, (r) => { done = r; });
  const bar = sheetOf(el);
  assert.ok(bar.classList.contains('neutral'));
  assert.ok(byText(bar, 'Check') && byText(bar, 'Skip'));
  byText(bar, 'Check').click();
  assert.match(bar.textContent, /Use all the words first/, 'the hint shows on the bar, above Check');
  const bank = el.find(cls('build-bank'));
  for (const t of bank.findAll(cls('tile'))) t.click();
  byText(bar, 'Check').click();
  assert.equal(sheetOf(el), bar, 'the same bar');
  assert.ok(bar.classList.contains('good') || bar.classList.contains('bad'));
  assert.ok(bar.find(cls('continue')));
  assert.equal(document.activeElement, bar.find(cls('continue')));
  press('Enter', body);
  assert.ok(done && 'correct' in done);
  ctx.leave?.();
});

test('build by ear: the meaning stays hidden until the answer (when the device can speak the language)', () => {
  const ctx = exCtx(tr);
  const phrase = tr.words.find((w) => w.tr.split(' ').length >= 3 && phraseSentence(tr, w));
  const el = EXERCISES.build(ctx, phrase, () => {}, { byEar: true });
  const meaning = el.find(cls('build-en'));
  const byEar = el.classList.contains('by-ear');
  assert.equal(meaning.hidden, byEar, 'hidden exactly when the round is by ear');
  assert.match(el.find(cls('kicker')).textContent, byEar ? /Build what you hear/ : /Put the words in order/);
  const bar = sheetOf(el);
  for (const t of el.find(cls('build-bank')).findAll(cls('tile'))) t.click();
  byText(bar, 'Check').click();
  assert.ok(bar.textContent.includes(phrase.en), 'the answer sheet gives the meaning');
  ctx.leave?.();
  // the plain builder always shows it
  const plain = EXERCISES.build(exCtx(tr), phrase, () => {});
  assert.equal(plain.find(cls('build-en')).hidden, false);
});

test('flashcard: Show answer on the bar, then the rating row in it', () => {
  const ctx = exCtx(ja);
  const [w] = words(ja, 1);
  let done = null;
  const el = EXERCISES.flashcard(ctx, w, (r) => { done = r; });
  const bar = sheetOf(el);
  byText(bar, 'Show answer').click();
  const row = bar.find(cls('rating-row'));
  assert.ok(row, 'ratings in the bar');
  assert.equal(document.activeElement, row, 'the labelled rating group takes the focus');
  assert.equal(row.getAttribute('aria-label'), 'How well did you remember it?');
  byText(row, 'Good').click();
  assert.deepEqual(done, { correct: true, rating: GOOD });
});

test('intro: Already learned and Next word on the bar; Enter goes on', () => {
  const ctx = exCtx(ar);
  const [w] = words(ar, 1);
  let done = null;
  const el = EXERCISES.intro(ctx, w, (r) => { done = r; }, { index: 4, total: 5 });
  const bar = sheetOf(el);
  assert.ok(byText(bar, 'Already learned'));
  assert.ok(byText(bar, 'Start quick check'));
  press('Enter', body);
  assert.deepEqual(done, { intro: true });
  ctx.leave?.();
});

test('speak: the best score tints the sheet and enables Continue', async () => {
  document.activeElement = document.body; // what a browser does when the last card's button went away
  const ctx = exCtx(tr);
  const [w] = words(tr, 1);
  let done = null;
  const el = EXERCISES.speak(ctx, w, (r) => { done = r; });
  const bar = sheetOf(el);
  const cont = bar.find(cls('continue'));
  assert.ok(cont.disabled, 'Continue waits for an attempt');
  globalThis.heard = w.tr;
  el.find(cls('mic-btn')).click();
  await wait(20);
  assert.ok(bar.classList.contains('good'), bar.className);
  assert.match(bar.find(cls('verdict')).textContent, /Well said!.*100%/);
  assert.ok(!cont.disabled);
  assert.equal(document.activeElement, cont, 'said well: the focus moves to Continue');
  cont.click();
  assert.deepEqual(done, { correct: true, rating: GOOD });
  ctx.leave();
});

test('speak: not said well, the focus stays on the mic to try again; Enter goes on', async () => {
  const ctx = exCtx(tr);
  const cleanups = [];
  ctx.onCleanup = (fn) => cleanups.push(fn);
  const [w] = words(tr, 1);
  let done = null;
  const el = EXERCISES.speak(ctx, w, (r) => { done = r; });
  const mic = el.find(cls('mic-btn'));
  press('Enter', document.body);
  assert.equal(done, null, 'Enter waits for an attempt');
  globalThis.heard = 'qqq zzz';
  mic.focus();
  mic.click();
  await wait(20);
  assert.ok(sheetOf(el).classList.contains('bad'));
  assert.equal(document.activeElement, mic, 'the mic keeps the focus');
  press('Enter', document.body);
  assert.deepEqual(done, { correct: false, rating: AGAIN });
  cleanups.forEach((f) => f());
  document.activeElement = document.body;
});

// ---------- css/session.css ----------

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(new URL('../css/session.css', import.meta.url), 'utf8'));
const base = strip(readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8'));

test('focus mode hides the top bar and tab bar, and the head stays at the top below the notch', () => {
  assert.match(css, /body\.in-session \.topbar,\s*body\.in-session \.tabbar[^{]*\{\s*display:\s*none/);
  assert.match(css, /body\.in-session \.session-head\s*\{[^}]*position:\s*sticky;\s*top:\s*0[^}]*env\(safe-area-inset-top\)/);
  assert.match(css, /\.session-xp\[data-xp="0"\]\s*\{\s*display:\s*none/);
});

test('the sheet is fixed to the bottom on phones, clear of the home indicator, with the session padded by its height', () => {
  assert.match(css, /\.answer-sheet\s*\{[^}]*position:\s*fixed;[^}]*bottom:\s*0[^}]*env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.session\s*\{\s*padding-bottom:\s*calc\(var\(--sheet-h/);
  // A long answer scrolls inside the sheet: on a small phone the head and a
  // strip of the card (the options answered) stay in view above it.
  assert.match(css, /\.answer-sheet\s*\{[^}]*max-height:\s*clamp\(50dvh,\s*100dvh - 15rem,\s*78dvh\)/);
  assert.match(css, /\.answer-sheet \.sheet-body\s*\{[^}]*overflow-y:\s*auto/);
});

/** Selectors of a rule, split on the commas that aren't inside :is(…). */
const selectors = (text) => {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  return out.concat(cur.trim()).filter(Boolean);
};
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sels: selectors(m[1].trim()), body: m[2] }));

test('every animation in sessions stops for reduced motion', () => {
  const at = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.ok(at > 0, 'has a reduced-motion block');
  const block = css.slice(at);
  const stopRule = rules.find((r) => block.includes(r.body) && /animation:\s*none/.test(r.body));
  const stopped = stopRule.sels.map((s) => s.split(' ').pop());
  const animated = rules.filter((r) => /(^|;)\s*animation(-name)?\s*:/.test(r.body) && !/none/.test(r.body))
    .flatMap((r) => r.sels).filter((s) => !/^(from|to|\d)/.test(s));
  assert.ok(animated.length >= 6);
  for (const sel of animated) {
    const target = sel.replace(/:is\([^)]*\)/g, '').split(' ').pop();
    assert.ok(stopped.some((c) => new RegExp(`\\${c}(?![\\w-])`).test(target)), `${sel} stops for reduced motion`);
  }
  assert.match(block, /\.session-meter \.meter-fill\s*\{\s*transition:\s*none/);
});

// Colour maths (sRGB), as in styles.test.js.
const tokens = (src, re) => Object.fromEntries([...src.match(re)[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const LIGHT = tokens(base, /^:root\s*\{([^}]*)\}/m);
const DARK = { ...LIGHT, ...tokens(readFileSync(new URL('../css/dark.css', import.meta.url), 'utf8'), /^:root\s*\{([^}]*)\}/m) };
const hex = (s) => [0, 2, 4].map((i) => parseInt(s.slice(1).slice(i, i + 2), 16));
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c) => { const [r, g, b] = hex(c); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const decl = (sel, prop) => {
  let val = null;
  for (const r of rules) {
    if (!r.sels.includes(sel)) continue;
    const d = r.body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`));
    if (d) val = d[1].trim();
  }
  return val;
};
const tok = (v, T) => { const m = v.match(/^var\((--[\w-]+)\)$/); return m ? tok(T[m[1]], T) : v; };

// [text or icon, its background, minimum ratio]: text 4.5:1, icons (graphics) 3:1.
const PAIRS = [
  ['.answer-sheet.good .continue', '.answer-sheet.good .continue', 4.5],
  ['.answer-sheet:is(.bad, .warn) .continue', '.answer-sheet:is(.bad, .warn) .continue', 4.5],
  ['.answer-sheet.good .verdict', '.answer-sheet.good', 4.5],
  ['.answer-sheet.bad .verdict', '.answer-sheet.bad', 4.5],
  ['.answer-sheet.warn .verdict', '.answer-sheet.warn', 4.5],
  ['.answer-sheet .verdict > .icon', '.answer-sheet.good .verdict > .icon', 3],
  ['.answer-sheet .verdict > .icon', '.answer-sheet.bad .verdict > .icon', 3],
  ['.answer-sheet .verdict > .icon', '.answer-sheet.warn .verdict > .icon', 3],
  ['.option .mark', '.option .mark.yes', 3],
  ['.option .mark', '.option .mark.no', 3],
];

for (const [theme, T] of [['light', LIGHT], ['dark', DARK]]) {
  test(`Continue, verdicts, their icons and the option marks are readable in the ${theme} theme`, () => {
    for (const [fgSel, bgSel, min] of PAIRS) {
      const fg = decl(fgSel, 'color');
      const bg = decl(bgSel, 'background');
      assert.ok(fg && bg, `${fgSel} / ${bgSel} declared`);
      const r = ratio(tok(fg, T), tok(bg, T));
      assert.ok(r >= min, `${fgSel} on ${bgSel} (${theme}): ${r.toFixed(2)}:1 < ${min}:1`);
    }
  });
}

// ---------- helpers ----------

function h(tag, text) {
  const el = document.createElement(tag);
  el.className = text;
  return el;
}
