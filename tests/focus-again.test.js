// The focus back on a control after its page was drawn again. An iPhone opens a list that gets the focus, whoever
// gives it, so there the field around the list gets it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { focusAgain } from '../js/ui.js';

/** Just enough of an element: its tag, the box around it, and whether it was given the focus. */
const element = (tag, around = null, field = false) => ({
  tag, field, parentElement: around, attributes: {}, focused: 0,
  matches(selector) { return selector === this.tag; },
  closest(selector) { return selector === '.field' && around?.field ? around : null; },
  hasAttribute(name) { return name in this.attributes; },
  setAttribute(name, value) { this.attributes[name] = value; },
  focus(options) { this.focused++; this.options = options; },
});

test('on an iPhone a list never gets the focus back, but the field or the box around it', () => {
  for (const field of [true, false]) {
    const around = element('section', null, field), list = element('select', around);
    focusAgain(list, 'ios');
    assert.equal(list.focused, 0);
    assert.equal(around.focused, 1);
    assert.equal(around.attributes.tabindex, '-1');
    assert.deepEqual(around.options, { preventScroll: true });
  }
});

test('everything else keeps getting it, and so does a list anywhere else', () => {
  const button = element('button', element('div'));
  focusAgain(button, 'ios');
  assert.equal(button.focused, 1);
  for (const system of ['android', 'mac', 'windows', 'other']) {
    const list = element('select', element('section', null, true));
    focusAgain(list, system);
    assert.equal(list.focused, 1, system);
  }
  focusAgain(null, 'ios');
});

test('nowhere does the app give the focus to a list or to an opener by itself', () => {
  const files = ['js/app.js', 'js/celebrate.js', 'js/components.js', 'js/panel.js', ...readdirSync('js/views').filter((f) => f.endsWith('.js')).map((f) => `js/views/${f}`)];
  for (const file of files) {
    const code = readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /\b(select|\w+Select|same|returnFocus|prevFocus)\??\.focus(\?\.)?\(/, `${file}: use focusAgain()`);
  }
  assert.doesNotMatch(readFileSync('js/components.js', 'utf8'), /opener\??\.focus/, 'js/components.js: a window can close over a list');
  // js/session.js gives it back by itself after "Keep going": right as long as no list stands in an exercise.
  for (const file of ['js/session.js', 'js/exercises.js']) assert.doesNotMatch(readFileSync(file, 'utf8'), /h\('select'/, `${file}: then js/session.js needs focusAgain(), too`);
});
