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
  for (const file of files) assert.doesNotMatch(read(file), /'ar' \? '(back|arrow)' : '(back|arrow)'/, file);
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
});

test('a word of another language inside Arabic or Japanese text keeps the app’s own face', () => {
  // Left to inherit, Cyrillic came out full-width in the Japanese face: "Привіт!" on Home, "Українська" cut in two.
  assert.match(css, /:root :is\(:lang\(ar\), :lang\(ja\)\) :is\(\[lang="en"\], \[lang="tr"\], \[lang="uk"\]\) \{ font-family: var\(--font\); \}/);
});
