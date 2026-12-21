// In a resizable iPad window the system's controls cover the window's top-left
// corner. Every page top that can start there must pad by --window-controls-left
// (set by the iOS view controller, 0 elsewhere); a lesson's ✕ under them opened
// the window buttons instead of closing the lesson.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = ['css/styles.css', 'css/nav.css', 'css/session.css']
  .map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
const rule = (selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `${selector} has a rule`);
  return css.slice(at, css.indexOf('}', at));
};

test('every top-left header pads for the window controls', () => {
  for (const selector of ['.topbar', 'body.in-session .session-head', '.welcome-top', '.panel-head', '.show-top']) {
    assert.match(rule(selector), /var\(--window-controls-left, 0px\)/, `${selector} must use --window-controls-left`);
  }
});

test('a narrow session keeps the progress bar visible beside combo and XP', () => {
  // A 320px window with a 69px inset used to squeeze the meter to zero width.
  assert.match(rule('body.in-session .session-head'), /flex-wrap:\s*wrap;/);
  assert.match(rule('body.in-session .session-meter'), /min-width:\s*var\(--tap\)/);
  assert.match(rule('body.in-session .session-count'), /white-space:\s*nowrap;/);
});

test('the iOS view controller reports the controls to the page', () => {
  const swift = readFileSync(new URL('../ios/App/App/SceneDelegate.swift', import.meta.url), 'utf8');
  assert.match(swift, /cornerAdaptation: \.horizontal/);
  assert.match(swift, /--window-controls-left/);
  // iPhone and full screen report the rounded corners too: only a resizable iPad window counts.
  assert.match(swift, /userInterfaceIdiom == \.pad/);
  assert.match(swift, /#available\(iOS 26\.0, \*\), inResizableWindow/);
});

// Review finding (December 2026): a narrow iPad window with the controls'
// inset and xl text squeezed the lesson meter to nothing. The head's own
// width decides how compact it is, and the meter keeps a minimum.
test('the lesson meter keeps its width when the head is padded for the controls', () => {
  assert.match(rule('.session-head'), /container: session-head \/ inline-size/);
  assert.match(rule('.session-head'), /flex-wrap: wrap/);
  assert.match(rule('.session-meter'), /min-width: 40px/);
  assert.match(css, /@container session-head \(max-width: 368px\) \{\s*\.session-head \.xp-unit \{ display: none; \}/);
});
