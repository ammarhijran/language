import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCourse, meta } from '../js/languages/index.js';
import { languageLabels } from '../js/views/language.js';
import { shelfLabels } from '../js/shelfLabels.js';
import { STUDY_MODES } from '../js/stats.js';
import { welcomeLabels } from '../js/views/welcome.js';
import practice from '../js/views/practice.js';
import me, { agoText } from '../js/views/me.js';
import settings from '../js/views/settings.js';

// Render the three shelves without a browser. Keep the controls so an action
// can be checked by its route or id, independently of the translated label.
class Element extends EventTarget {
  constructor(tag) { super(); this.tag = tag; }
  dataset = {};
  style = { setProperty() {} };
  classList = { toggle() {} };
  children = [];
  setAttribute(key, value) { this[key] = value; }
  toggleAttribute(key, value) { this[key] = value; }
  removeAttribute(key) { delete this[key]; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  get textContent() { return this.children.map(c => c.textContent ?? c).join(''); }
  set textContent(text) { this.children = [text]; }
  querySelector(tag) {
    for (const child of this.children) {
      const hit = child.tag === tag ? child : child.querySelector?.(tag);
      if (hit) return hit;
    }
    return null;
  }
}

function render(view, ctx) {
  const nodes = [];
  globalThis.Node = Element;
  globalThis.document = { createElement(tag) { const el = new Element(tag); nodes.push(el); return el; } };
  globalThis.window = new EventTarget();
  const page = view(ctx);
  assert.equal(page.lang, ctx.lang.from);
  assert.equal(page.dir, ctx.lang.from === 'ar' ? 'rtl' : 'ltr');
  assert.doesNotMatch(page.textContent, /undefined|\{\w+\}/);
  return nodes;
}

test('shelf templates use only the requested language and never reinterpret slot values', () => {
  const t = shelfLabels('uk');
  assert.equal(t('Review {n} words', { n: 4 }), 'Слів для повторення · 4');
  assert.ok(t('Learning {name} · switch to another', { name: 'Settings $& {n}' }).includes('Settings $& {n}'));
  assert.equal(t('__proto__'), '__proto__');
  assert.equal(shelfLabels('unknown')('All'), 'All');
  assert.equal(agoText(null, 0, 'tr'), 'henüz yok');
  assert.equal(agoText(0, 86400000, 'ja'), '昨日');
  for (const from of ['ar', 'ja', 'tr', 'uk']) {
    for (const key of ['Tricky letters', 'Count the beats', 'Hands-free', 'Sync between devices', 'Data and backup',
      'Erase all data', 'Motivation', 'Appearance', 'Daily reminder', 'Audio', 'About the lessons', 'Lessons',
      ...STUDY_MODES.flatMap(m => [m.name, m.hint])]) {
      assert.ok(shelfLabels(from)(key) && shelfLabels(from)(key) !== key, from + ' ' + key);
    }
  }
});

test('Practice, Me and Settings follow the source across all pairs without changing targets or routes', async t => {
  t.after(() => { delete globalThis.Node; delete globalThis.document; delete globalThis.window; });
  for (const from of Object.keys(meta)) {
    for (const code of Object.keys(meta).filter(code => code !== from)) {
      const lang = await loadCourse(code, from);
      const text = shelfLabels(from);
      const prefs = { from, lang: code, dailyGoal: 20, gameOn: false };
      const cards = { [lang.words[0].id]: { due: Date.now() - 1000, reps: 1 } };
      const cleanups = [];
      let path;
      const ctx = {
        lang, settings: prefs, onCleanup: fn => cleanups.push(fn), go: p => { path = p; },
        game: { personalGoal: () => ({}) },
        store: {
          getSettings: () => prefs, speechRate: () => 0.9, getSay: () => ({}), getCards: () => cards,
          getSkills: () => ({}), getFavs: () => [], getDay: () => ({}), streak: () => 0,
          lastBackup: () => null, storageProblem: () => null,
        },
      };
      const drills = render(practice, ctx);
      assert.equal(drills.find(el => el.tag === 'h1').textContent, text('Practice'));
      assert.ok(drills.find(el => el.href === '#/review').textContent.includes(text('Review {n} word', { n: 1 })));
      assert.equal(drills.find(el => el.dataset.mode === 'all')['aria-label'], text('All exercise types'));
      assert.ok(drills.find(el => el.className === 'hint mode-hint').textContent.startsWith(text('A bit of everything')));
      const start = drills.find(el => el.className === 'btn primary wide');
      assert.equal(start.textContent, text('Start'));
      start.dispatchEvent(new Event('click'));
      assert.equal(path, '/practice/mixed/' + lang.categories[0].id);
      cards[lang.words[0].id].due = Date.now() + 9 * 86400000;
      const idle = render(practice, ctx).find(el => el.href === '#/review');
      assert.ok(idle.textContent.startsWith(text('No reviews due')));
      const profile = render(me, ctx);
      assert.ok(profile.find(el => el.href === '#/language').textContent.includes(languageLabels(from).names[code]));
      assert.ok(profile.find(el => el.href === '#/sync').textContent.includes(text('Sync between devices')));
      const panel = render(settings, ctx);
      const header = id => panel.find(el => el.dataset.group === id).querySelector('summary').textContent;
      assert.ok(header('audio').startsWith(text('Audio')));
      assert.ok(header('data').includes(agoText(null, 0, from)));
      assert.ok(header('lessons').includes(welcomeLabels(from).goalName({ value: 20, name: 'Regular' })));
      assert.ok(header('lessons').includes(text('Everything')));
      assert.equal(header('delete'), text('Erase all data'));
      cleanups.forEach(fn => fn());
    }
  }
});
