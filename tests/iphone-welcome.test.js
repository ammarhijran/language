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
  probe.runInNewContext({ document: { addEventListener() {} }, window: { webkit: { messageHandlers: { verbuzoWelcome } } }, performance });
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
  assert.doesNotThrow(() => probe.runInNewContext({ document: { addEventListener() {} }, window: {} }), 'the host can remove the handler');
});

function response(start, end, now = 7450.25, getEntries = () => [{
  responseStart: start, responseEnd: end, name: 'private path', serverTiming: ['private detail'],
}]) {
  const messages = [];
  let loaded;
  const document = { addEventListener(name, listener, options) {
    assert.equal(name, 'DOMContentLoaded');
    assert.equal(options.once, true);
    loaded = listener;
  } };
  const verbuzoWelcome = { postMessage: value => messages.push(structuredClone(value)) };
  const performance = {
    now: () => loaded ? now : 7400.8,
    getEntriesByType: kind => kind === 'navigation' && loaded ? getEntries() : [],
  };
  probe.runInNewContext({ window: { webkit: { messageHandlers: { verbuzoWelcome } } }, document, performance });
  assert.deepEqual(messages.shift(), ['early-document', 7400]);
  assert.equal(messages.length, 0);
  loaded();
  return messages;
}

test('late WebKit navigation entries send bounded elapsed times from the original document', () => {
  assert.deepEqual(response(15.25, 16.9), [['web-response', 7400, 15, 16, 7450]]);
  assert.deepEqual(response(1, 1), [['web-response', 7400, 1, 1, 7450]]);
  assert.deepEqual(response(0, 7440.8), [['web-response', 7400, 0, 7440, 7450]]);
  assert.deepEqual(response(undefined, 60000, 60000), [['web-response', 7400, 0, 60000, 60000]]);
  assert.deepEqual(response(10, 0), [['web-response', 7400, 10, 0, 7450]]);
  assert.deepEqual(response(10, undefined), [['web-response', 7400, 10, 0, 7450]]);
  for (const bad of [-1, Infinity, NaN, true, null, '22', {}, [2], 60001]) {
    assert.deepEqual(response(bad, 0), []);
    assert.deepEqual(response(1, bad), []);
    assert.deepEqual(response(1, 2, bad), []);
  }
  for (const values of [[0, 0], [0.2, 0.4], [12.2, 12.1], [1, 7450.9], [1, 2, 7399], [1, 2, 60000.5]]) {
    assert.deepEqual(response(...values), []);
  }
});

test('unavailable navigation timing retains the page clock without exposing entry data', () => {
  for (const getEntries of [
    () => [], () => null, () => { throw new Error('private'); },
    () => [{ get responseStart() { throw new Error('unavailable'); } }],
    () => [{ responseStart: 3, get responseEnd() { throw new Error('unavailable'); } }],
  ]) assert.deepEqual(response(1, 1, 7500, getEntries), []);
});
