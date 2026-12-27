// Writes js/languages/examples/<reader>-<course>.js from the translators' files
// (notes/verbuzo/examples/<reader>-<course>.json, then <reader>-<course>-fixes.json when a reader's
// findings were applied), and the file a cold reader gets: read-<reader>-<course>.json without the English.
//   node fill-examples.mjs <repo>
// A pair whose translation has not arrived, or does not pass check-examples.mjs, keeps its file as it is.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = process.argv[2];
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(process.env.VERBUZO_NOTES || (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo')), 'examples');
const READERS = ['tr', 'uk', 'ja', 'ar'];
const NAMES = { tr: 'Turkish', uk: 'Ukrainian', ja: 'Japanese', ar: 'Arabic' };
const quote = (text) => JSON.stringify(text);

for (const from of READERS) {
  for (const course of READERS) {
    if (course === from) continue;
    const pair = `${from}-${course}`;
    if (!existsSync(join(dir, `${pair}.json`))) { console.log(`${pair}: no translation yet`); continue; }
    try { execFileSync('node', [join(here, 'check-examples.mjs'), from, course], { stdio: 'pipe' }); } catch (e) {
      console.log(`${pair}: does not pass the check, not written (${String(e.stdout).trim().split('\n').pop()})`);
      continue;
    }
    const asked = JSON.parse(readFileSync(join(dir, `in-${pair}.json`), 'utf8'));
    const table = JSON.parse(readFileSync(join(dir, `${pair}.json`), 'utf8'));
    const fixes = existsSync(join(dir, `${pair}-fixes.json`)) ? JSON.parse(readFileSync(join(dir, `${pair}-fixes.json`), 'utf8')) : {};
    const lines = asked.map((row) => `  ${quote(row.tr)}: ${quote(fixes[row.tr] ?? table[row.tr])},`);
    writeFileSync(join(repo, `js/languages/examples/${pair}.js`), [
      `// Example sentences of the ${NAMES[course]} course for a learner who reads ${NAMES[from]}: the course sentence, then its translation.`,
      '// Looked up by js/languages/index.js. tests/example-sentences.test.js checks every entry.',
      'export const examples = {',
      ...lines,
      '};',
      '',
    ].join('\n'));
    writeFileSync(join(dir, `read-${pair}.json`), JSON.stringify(asked.map((row) => ({
      tr: row.tr, now: fixes[row.tr] ?? table[row.tr], word: row.word, meaning: row.meaning, ...(row.register ? { register: row.register } : {}),
    })), null, 1));
    console.log(`${pair}: ${lines.length} sentences written (${Object.keys(fixes).length} corrected after reading)`);
  }
}
