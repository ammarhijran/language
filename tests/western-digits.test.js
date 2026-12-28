// Arabic readers get the digits 123 on every screen, as decided for the whole app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sources = ['js', 'js/views'].flatMap((dir) => readdirSync(new URL(`../${dir}`, import.meta.url))
  .filter((file) => file.endsWith('.js')).map((file) => `${dir}/${file}`));

test('Arabic readers get Western digits on every screen', () => {
  // The welcome steps, the goal sizes in Settings and the days on Me and Practice asked for Egyptian
  // or plain Arabic formatting, which draws ١٢٣ beside the 123 of every other screen.
  for (const path of sources) {
    const src = read(path);
    assert.doesNotMatch(src, /toLocaleString\('ar-EG'\)/, `${path} formats a number as Egyptian Arabic`);
    assert.doesNotMatch(src, /Intl\.RelativeTimeFormat\(from,/, `${path} names a day without asking for Western digits`);
    assert.doesNotMatch(src, /toLocaleDateString\(from[,)]|toLocaleDateString\(from === 'en' \? undefined : from/, `${path} writes a date without asking for Western digits`);
  }
  assert.match(new Date(2026, 11, 27, 12).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' }), /27/);
  assert.match(new Intl.RelativeTimeFormat('ar-u-nu-latn', { numeric: 'always' }).format(3, 'day'), /3/);
});
