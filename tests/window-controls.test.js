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

test('the iOS view controller reports the controls to the page', () => {
  const swift = readFileSync(new URL('../ios/App/App/SceneDelegate.swift', import.meta.url), 'utf8');
  assert.match(swift, /cornerAdaptation: \.horizontal/);
  assert.match(swift, /--window-controls-left/);
  // iPhone and full screen report the rounded corners too: only a resizable iPad window counts.
  assert.match(swift, /userInterfaceIdiom == \.pad/);
  assert.match(swift, /#available\(iOS 26\.0, \*\), inResizableWindow/);
});

// Found on 31 December 2026: on a page shorter than the screen (numbers by ear, a text of one's own) iOS moves the
// page up beyond its end while somebody types, and the violet of the start screen showed through the keyboard.
test('beyond its end the page goes on in its own colour once it stands, not in the start screen’s violet', () => {
  const swift = readFileSync(new URL('../ios/App/App/SceneDelegate.swift', import.meta.url), 'utf8');
  const config = JSON.parse(readFileSync(new URL('../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(config.backgroundColor, '#4C1D95', 'violet while a page loads: at the start, and when the language is changed');
  // Without a colour of its own (nil) WebKit gives the scroll view the page's: right in every theme, light and dark.
  assert.match(swift, /func colourBeyondThePage\(stands: Bool\) \{\s*webView\?\.scrollView\.backgroundColor = stands \? nil : bridge\?\.config\.backgroundColor\s*\}/);
  // Told at the beginning and at the end of every loading.
  assert.match(swift, /observe\(\\\.isLoading[^\n]*\n\s*let stands = !view\.isLoading\s*DispatchQueue\.main\.async \{\s*self\?\.colourBeyondThePage\(stands: stands\)/);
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
