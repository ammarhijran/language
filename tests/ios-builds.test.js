// The iPhone builds stand in one list, at the top of docs/IOS-BETA.md, with the next free number under it.
// On 29 December 2026 builds 9 and 10 were in TestFlight, and three sentences in other documents still called 8 or 9 the next one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const list = read('docs/IOS-BETA.md');
const builds = [...list.matchAll(/^\| (\d+) \| `([0-9a-f]{8})` \| (\d+\.\d+\.\d+) \| `(upload|upload-store)` \|/gm)]
  .map(([, number, commit, version, way]) => ({ number: Number(number), commit, version, way }));
const size = (version) => version.split('.').reduce((n, part) => n * 1000 + Number(part), 0);

test('the list of iPhone builds has every number once, and the next one follows the last', () => {
  assert.ok(builds.length >= 10, `${builds.length} rows can be read`);
  assert.deepEqual(builds.map((b) => b.number), builds.map((_, i) => i + 1));
  const next = [...list.matchAll(/The next free number is (\d+)/g)].map((m) => Number(m[1]));
  assert.deepEqual(next, [builds.length + 1], 'named once, one above the last build');
  assert.equal(new Set(builds.map((b) => b.commit)).size, builds.length, 'each build has a commit of its own');
});

test('the versions in it only rise, up to the one in package.json', () => {
  const sizes = builds.map((b) => size(b.version));
  assert.deepEqual(sizes, sizes.toSorted((a, b) => a - b));
  assert.ok(sizes.at(-1) <= size(JSON.parse(read('package.json')).version), 'no build is newer than the app');
});

test('no other document names the next build', () => {
  for (const name of ['README.md', 'STORE.md', 'CLAUDE.md', 'CHANGELOG.md', 'docs/mobile-parity.md', 'store/listing.md']) {
    const said = read(name).match(/\b\d+ is next\b|next free (?:build|number)[^.\n]{0,20}\d+|build \d+ or later|as well as build \d+|has builds 1 to \d+/);
    assert.equal(said, null, `${name}: "${said?.[0]}" belongs in docs/IOS-BETA.md`);
  }
});
