// Exercise the exact script installed before the Capacitor bridge in the
// opt-in simulator run. Its clock is page-relative, never a readiness signal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const scene = readFileSync(new URL('../ios/App/App/SceneDelegate.swift', import.meta.url), 'utf8');
const [, source] = scene.match(/private static let earlyDocumentScript = """([\s\S]*?)"""/);
const probe = new Script(source);

function sample(performance) {
  const messages = [];
  const verbuzoWelcome = { postMessage: value => messages.push(structuredClone(value)) };
  probe.runInNewContext({ window: { webkit: { messageHandlers: { verbuzoWelcome } } }, performance });
  assert.equal(messages.length, 1);
  return messages[0];
}

test('early WebKit observation sends only a bounded duration and a fixed label', () => {
  for (const value of [0, 14.99, 8001.25, 60_000]) {
    assert.deepEqual(sample({ now: () => value }), ['early-document', Math.floor(value)]);
  }
});

test('a missing or invalid page clock preserves the observation without leaking data', () => {
  for (const value of [-1, 60_000.1, Infinity, NaN, true, null, '1234', {}, ['ignored']]) {
    assert.equal(sample({ now: () => value }), 'early-document');
  }
  assert.equal(sample(undefined), 'early-document');
  assert.equal(sample({ now() { throw new Error('unavailable'); } }), 'early-document');
  assert.doesNotThrow(() => probe.runInNewContext({ window: {} }), 'the host can remove the handler');
});
