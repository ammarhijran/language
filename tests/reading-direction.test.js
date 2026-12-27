// A learner who reads Arabic gets every screen right to left, in the Arabic face, with arrows that
// point the way they read. One place decides each of these, so a new screen cannot forget it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const css = read('css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('arrows are mirrored by the stylesheet on a right-to-left screen', async () => {
  globalThis.document ??= { createElement: () => ({ setAttribute() {}, className: '', innerHTML: '' }) };
  const { icon } = await import('../js/ui.js');
  for (const name of ['arrow', 'back']) assert.equal(icon(name).className, 'icon flips', name);
  for (const name of ['check', 'volume', 'play', 'repeat', 'search']) assert.equal(icon(name).className, 'icon', name);
  assert.match(css, /\[dir="rtl"\] \.icon\.flips > svg \{ transform: scaleX\(-1\); \}/);
  // An island that reads left to right inside it (a transliteration, a number row) keeps its arrows.
  assert.match(css, /\[dir="rtl"\] \[dir="ltr"\] \.icon\.flips > svg \{ transform: none; \}/);
  // The folding groups of Settings turn the same arrow to point down and up: it is not mirrored there.
  assert.match(css, /\[dir="rtl"\] \.set-group > summary \.icon\.flips > svg \{ transform: none; \}/);
});

test('no screen picks another icon for Arabic', () => {
  const files = [
    ...readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...readdirSync(new URL('../js/views/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/views/${f}`),
  ];
  for (const file of files) assert.doesNotMatch(read(file), /[?] '(back|arrow)' : '(back|arrow)'/, file); // however it is asked: setup said "rtl ?", and its arrows were turned twice
});

test('the screen and everything drawn over it carry the learner’s language and direction', async () => {
  const { speakerAttrs, useLabels } = await import('../js/labels.js');
  assert.deepEqual(speakerAttrs('ar'), { lang: 'ar', dir: 'rtl' });
  for (const from of ['en', 'tr', 'uk', 'ja']) assert.deepEqual(speakerAttrs(from), { lang: from, dir: 'ltr' });
  useLabels('ar');
  assert.deepEqual(speakerAttrs(), { lang: 'ar', dir: 'rtl' });
  useLabels('en');
  assert.match(read('js/app.js'), /h\('main', \{ id: 'view', tabindex: '-1', \.\.\.speakerAttrs\(lang\.from\) \}\)/);
  assert.match(read('js/app.js'), /Object\.assign\(document\.getElementById\('toast'\) \|\| \{\}, speakerAttrs\(lang\.from\)\)/);
  assert.match(read('js/panel.js'), /class: 'panel', \.\.\.speakerAttrs\(\)/);
  assert.match(read('js/components.js'), /class: `sheet \$\{className\}`, \.\.\.speakerAttrs\(\)/);
  assert.match(read('js/celebrate.js'), /class: 'celebrate', \.\.\.speakerAttrs\(\)/);
  // A phrase shown large had only the language: "How are you?" stood there as "?How are you", its arrows pointed inwards.
  assert.match(read('js/components.js'), /class: 'show-mode', \.\.\.speakerAttrs\(lang\.from\)/);
});

test('a letter’s name in Latin letters says so in the letter quiz: as the question, as an answer and in the result', () => {
  // The question did not: "hamza" claimed to be Japanese. A screen shows one letter of 29, so a walk seldom meets it.
  const quiz = read('js/views/letterquiz.js');
  assert.match(quiz, /as-label'\}`, \.\.\.\(read \|\| chosen\.native \? \{ lang: lang\.code \} : IN_ENGLISH\) \}/, 'the question');
  assert.match(quiz, /letter-option'\}`, \.\.\.\(read && !chosen\.native \? IN_ENGLISH : \{\}\) \}/, 'an answer');
  assert.match(quiz, /h\('span', IN_ENGLISH, x\.label\)/, 'the result');
  // The sun letters: "ʿayn" and "ash-sh…" in the answers, after an answer and in the result.
  const sun = read('js/views/sunquiz.js');
  assert.match(sun, /h\('b', IN_ENGLISH, said\[kind\]\)/);
  for (const name of ['q.name', 'x.name']) assert.ok(sun.includes(`h('span', IN_ENGLISH, ${name})`), name);
  // я ю є: an Arabic reader saw the marks around “ya” on the wrong sides.
  assert.match(read('js/views/iotated.js'), /h\('b', IN_ENGLISH, isTwo \? /);
});

test('answers that say how a word is read are not translated: the script, the stressed syllable, the tricky letters', () => {
  const exercises = read('js/exercises.js');
  assert.match(exercises, /class: 'option-label', dir: 'auto', translate: asRead \? 'no' : null \}/);
  const kinds = exercises.split(/\nexport function /).filter((part) => /tx\('(How is this read\?|Which syllable is stressed\?)'\)/.test(part));
  assert.deepEqual(kinds.map((part) => part.slice(0, part.indexOf('('))), ['script', 'stress', 'letters']);
  for (const part of kinds) assert.match(part, /asRead: true/, part.slice(0, 20));
});

test('whatever is laid over the page brings its own direction', () => {
  // Outside #view nothing is inherited. boot.js speaks before any language is known, native.js only copies text.
  const files = [
    ...readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...readdirSync(new URL('../js/views/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/views/${f}`),
  ];
  const over = files.filter((file) => !/boot|native/.test(file)).map((file) => [file, read(file)]).filter(([, text]) => text.includes('document.body.append('));
  assert.deepEqual(over.map(([file]) => file).sort(), ['js/celebrate.js', 'js/components.js', 'js/panel.js']);
  for (const [file, text] of over) {
    const windows = text.split('document.body.append(').length - 1;
    const directed = (text.match(/class: [^,\n]+, \.\.\.speakerAttrs\(/g) || []).length;
    assert.ok(directed >= windows, `${file}: ${windows} windows, ${directed} with a direction`);
  }
});

test('a percentage is written the way each language writes it', async () => {
  const { percent, useLabels } = await import('../js/labels.js');
  const written = {};
  for (const from of ['en', 'tr', 'uk', 'ja', 'ar']) { useLabels(from); written[from] = percent(80); }
  useLabels('en');
  assert.deepEqual(written, { en: '80%', tr: '%80', uk: '80%', ja: '80%', ar: '80%' });
  // Nobody else puts the sign after a number, except where it is a length in a style.
  for (const file of [...readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`), ...readdirSync(new URL('../js/views/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/views/${f}`)]) {
    for (const line of read(file).split('\n')) if (/\}%`/.test(line) && !line.includes('export const percent')) assert.match(line, /style/, `${file}: ${line.trim().slice(0, 120)}`);
  }
});

test('the large view of a phrase steps the way its reader reads', () => {
  const show = read('js/components.js').split('export function showMode')[1].split('\nexport ')[0];
  assert.match(show, /const ahead = speakerAttrs\(lang\.from\)\.dir === 'rtl' \? -1 : 1/);
  assert.match(show, /'ArrowRight' \? ahead : -ahead/);
  assert.match(show, /dx < 0 \? ahead : -ahead/);
});

test('the text of a course keeps its own direction on an Arabic screen', async () => {
  // "Hoş geldiniz, kaç kişisiniz?" stood there with its halves swapped and its question mark in front.
  assert.match(css, /\[dir="rtl"\] :is\(\[lang="en"\], \[lang="tr"\], \[lang="uk"\], \[lang="ja"\]\) \{ direction: ltr; unicode-bidi: isolate; \}/);
  const { IN_ENGLISH, countOf, useLabels } = await import('../js/labels.js');
  assert.deepEqual({ ...IN_ENGLISH }, { lang: 'en', dir: 'ltr' });
  // Every part that is still English carries it: lessons, notes, the texts' translations and questions.
  for (const file of ['js/views/grammar.js', 'js/views/read.js', 'js/views/word.js', 'js/views/pronounce.js', 'js/exercises.js']) assert.match(read(file), /IN_ENGLISH/, file);
  // No view picks the direction by hand and forgets the left-to-right courses.
  for (const file of [...readdirSync(new URL('../js/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`), ...readdirSync(new URL('../js/views/', import.meta.url)).map((f) => `js/views/${f}`)]) {
    assert.doesNotMatch(read(file), /dir === 'rtl' \? 'rtl' : null/, file);
  }
  // The slashes and the stress mark of "/ˈna.sɯl/" have no direction of their own: the mark went to the end.
  assert.match(css, /\.ipa, \.respell \{ direction: ltr; unicode-bidi: isolate; \}/);
  const { xpGain } = await import('../js/labels.js');
  useLabels('ar');
  assert.equal(xpGain(15), '\u2066+15 XP\u2069');
  assert.equal(countOf(3, 12), '\u20663 / 12\u2069', 'a count reads from left to right inside an Arabic line');
  useLabels('tr');
  assert.equal(countOf(3, 12), '3 / 12');
  useLabels('en');
});

test('both bars, the wide window’s menu and the close buttons follow the reader’s side', () => {
  const nav = read('css/nav.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const reader = read('css/read.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(read('js/app.js'), /h\('nav', \{ class: 'tabbar', dir, /);
  assert.match(read('js/app.js'), /h\('header', \{ class: 'topbar', dir \}/);
  // In a wide window the menu stood on the left, over the screen, which leaves its room on the right in Arabic.
  assert.match(nav, /inset-inline-start: calc\(\(100% - var\(--shell-width\)\) \/ 2 \+ var\(--sp-4\)\)/);
  assert.match(reader, /\.sheet-close \{ position: absolute; top: \.5rem; inset-inline-end: \.5rem; \}/);
  for (const [name, sheet] of Object.entries({ nav, reader, css })) {
    for (const rule of sheet.match(/[^{}]*\{[^{}]*text-align: (left|right)[^{}]*\}/g) || []) {
      assert.match(rule, /lang|dir=|:lang/, `${name}: a fixed side belongs to a language, use start or end: ${rule.trim().slice(0, 90)}`);
    }
  }
});

test('a word of another language inside Arabic or Japanese text keeps the app’s own face', () => {
  // Left to inherit, Cyrillic came out full-width in the Japanese face: "Привіт!" on Home, "Українська" cut in two.
  assert.match(css, /:root :is\(:lang\(ar\), :lang\(ja\)\) :is\(\[lang="en"\], \[lang="tr"\], \[lang="uk"\]\) \{ font-family: var\(--font\); \}/);
});
