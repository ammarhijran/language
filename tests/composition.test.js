import test from 'node:test';
import assert from 'node:assert/strict';
import { bindKeys, searchEvents } from '../js/ui.js';

function field() {
  const changes = [];
  let submissions = 0;
  let blurs = 0;
  const target = { value: '', blur() { blurs++; } };
  const events = searchEvents(value => changes.push(value), () => submissions++);
  return {
    changes,
    input(value, isComposing = false) {
      target.value = value;
      events.oninput({ target, isComposing });
    },
    start() { events.oncompositionstart(); },
    end(value) {
      target.value = value;
      events.oncompositionend({ target });
    },
    key(key, flags) { events.onkeydown({ key, target, ...flags }); },
    submitted(times) {
      assert.equal(submissions, times);
      assert.equal(blurs, times);
    },
  };
}

test('confirmation before compositionend keeps draft input out of search and preserves focus', () => {
  const search = field();
  search.start();
  search.input('にほ', true);
  search.input('にほんご');
  search.key('Enter');
  search.input('日本語', true);
  assert.deepEqual(search.changes, []);
  search.submitted(0);
  search.end('日本語');
  assert.deepEqual(search.changes, ['日本語']);
  search.key('Enter');
  search.submitted(1);
});

test('WebKit Enter 229 after compositionend cannot submit or dismiss either search field', () => {
  const search = field();
  const phrases = field();
  search.start();
  phrases.input('merhaba');
  phrases.key('Enter');
  phrases.submitted(1);
  search.end('日本語');
  search.key('Enter', { isComposing: false, keyCode: 229 });
  search.input('日本語');
  search.submitted(0);
  search.key('Enter');
  search.submitted(1);
});

test('unpaired composing input, prevented Enter and navigation keys do not submit', () => {
  const search = field();
  search.input('にほ', true);
  search.key('Enter', { isComposing: true });
  assert.deepEqual(search.changes, []);
  search.input('こんにちは');
  search.key('Tab');
  search.key('Escape');
  search.key('Enter', { defaultPrevented: true });
  search.submitted(0);
  assert.deepEqual(search.changes, ['こんにちは']);
  search.key('Enter');
  search.submitted(1);
});

test('composition keys reach the keyboard without triggering exercise shortcuts', () => {
  const original = globalThis.document;
  globalThis.document = new EventTarget();
  let pressed = 0;
  const remove = bindKeys({ Enter: () => pressed++, Escape: () => pressed++, 1: () => pressed++ });
  const press = (key, flags) => document.dispatchEvent(
    Object.assign(new Event('keydown', { cancelable: true }), { key, ...flags }),
  );
  try {
    assert.ok(press('Enter', { keyCode: 229 }));
    assert.ok(press('Escape', { isComposing: true }));
    assert.ok(press('1', { isComposing: true }));
    assert.equal(pressed, 0);
    assert.equal(press('Enter'), false);
    assert.equal(pressed, 1);
  } finally {
    remove();
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
});
