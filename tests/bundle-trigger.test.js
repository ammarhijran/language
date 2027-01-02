// The Android workflow builds a Play bundle only when a push changes app files.
// Every file or folder scripts/build-web.js copies into the app must count as one,
// or a change to it alone would reach no tester (support.html was missed once).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/android.yml', import.meta.url), 'utf8');
const buildWeb = readFileSync(new URL('../scripts/build-web.js', import.meta.url), 'utf8');

test('every file build-web copies triggers a Play bundle', () => {
  const pattern = workflow.match(/APP='([^']+)'/)?.[1];
  assert.ok(pattern, 'APP pattern found in android.yml');
  const app = new RegExp(pattern);
  const files = [...buildWeb.match(/const FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(files.length > 3, 'FILES list found in build-web.js');
  for (const f of files) {
    const sample = /\.\w+$/.test(f) ? f : `${f}/example.js`;
    assert.ok(app.test(sample), `${sample} should trigger a Play bundle`);
  }
  // What build-web.js itself is made of changes the app just as much: plain-colours.js writes into the stylesheets, and was missed until 2 January 2027.
  const own = ['scripts/build-web.js', ...[...buildWeb.matchAll(/from '\.\/([\w-]+\.m?js)'/g)].map((m) => `scripts/${m[1]}`)];
  assert.ok(own.length > 1, 'the scripts that build-web.js imports are found');
  for (const f of own) assert.ok(app.test(f), `${f} should trigger a Play bundle`);
  assert.ok(!app.test('play/release-notes.txt'), 'release notes alone make no bundle');
  assert.ok(!app.test('CLAUDE.md'), 'notes alone make no bundle');
});
