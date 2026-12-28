// The owner's rule: plain hyphens, no em or en dashes. The four languages' own
// text keeps the dashes that are correct there (dialogue in Ukrainian, Arabic
// and Turkish: "tr" fields, the first line of an "ex" pair, the Arabic
// readings keyed by those sentences). Code that has to recognise such a dash
// writes it as an escape (\u2014, \u2013).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const DASH = /[\u2013\u2014]/;
const TEXT = /\.(js|cjs|mjs|css|html|md|json|webmanifest|txt|svg|xml)$/;
const SKIP = new Set(['node_modules', 'www', 'dist', 'android', 'ios', '.git', '.claude', 'shots']);
// Not yet: these wait for the owner's own word (CLAUDE.md, CI and git config).
const LATER = new Set(['CLAUDE.md', '.github', '.gitignore']);
const COURSE = /^js\/languages\/(tr|uk|ar)\/(more|texts|readings|grammar)\.js$/;
// Example sentences for a pair of languages: each line is a course sentence, then its translation.
// The sentence is the course's own text and keeps its dashes; the translation follows the rule.
const EXAMPLES = /^js\/languages\/examples\/[a-z]{2}-[a-z]{2}\.js$/;

function* files(dir = '') {
  for (const name of readdirSync(new URL(dir || '.', ROOT))) {
    if (SKIP.has(name) || LATER.has(name)) continue;
    const rel = dir + name;
    const st = statSync(new URL(rel, ROOT));
    if (st.isDirectory()) yield* files(`${rel}/`);
    else if (TEXT.test(name)) yield rel;
  }
}

test('no em or en dashes outside the four languages’ own text', () => {
  const found = [];
  for (const f of files()) {
    const lines = readFileSync(new URL(f, ROOT), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!DASH.test(line)) return;
      if (EXAMPLES.test(f) && !DASH.test(line.replace(/^\s*"(?:[^"\\]|\\.)*":/, ''))) return;
      if (COURSE.test(f)) {
        const prev = (lines[i - 1] || '').trim();
        const target = /^\s*"tr"\s*:/.test(line) || f.endsWith('/readings.js') || /^"ex"\s*:\s*\[$/.test(prev)
          || /[؀-ۿЀ-ӿ]/.test(line);
        if (target) return;
      }
      found.push(`${f}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(found, [], 'use a hyphen, a comma, a colon or parentheses');
});
