// Writes js/labels/<code>.js from the translators' files (notes/verbuzo/<code>-1.json, -2.json, ...).
//   node fill-labels.mjs <repo> [fixes.json]
// Only texts the app asks for go in (scripts/label-keys.mjs), in the order the app lists them.
// fixes.json, when given: { "<code>": { "<English text>": "<better translation>" } }, applied last.
// Arabic: an arrow between two names points from the first to the second in right-to-left text.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [repo, fixesFile] = process.argv.slice(2);
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const { report } = await import(pathToFileURL(join(repo, 'scripts/label-keys.mjs')).href);
const asked = (await report()).map((r) => r.key);
const fixes = fixesFile ? JSON.parse(readFileSync(fixesFile, 'utf8')) : {};
const NAMES = { tr: 'Turkish', uk: 'Ukrainian', ja: 'Japanese', ar: 'Arabic' };
const quote = (text) => `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n')}'`;
const arabic = /[\u0600-\u06FF]/;
// The nearest letter on each side of an arrow decides: next to Arabic it runs right to left.
const turnArrows = (text) => text.replace(/→/g, (arrow, at) => {
  const before = [...text.slice(0, at)].reverse().find((ch) => /\p{L}/u.test(ch)) || '';
  const after = [...text.slice(at + 1)].find((ch) => /\p{L}/u.test(ch)) || '';
  return arabic.test(before) || arabic.test(after) ? '←' : arrow;
});

for (const code of Object.keys(NAMES)) {
  const table = {};
  for (let batch = 1; existsSync(join(notes, `${code}-${batch}.json`)); batch++) {
    Object.assign(table, JSON.parse(readFileSync(join(notes, `${code}-${batch}.json`), 'utf8')));
  }
  Object.assign(table, fixes[code] || {});
  let turned = 0;
  const lines = [];
  for (const key of asked) {
    if (!Object.hasOwn(table, key)) continue;
    let value = table[key];
    if (code === 'ar') { const was = value; value = turnArrows(value); if (was !== value) turned++; }
    lines.push(`  ${quote(key)}: ${quote(value)},`);
  }
  const unused = Object.keys(table).filter((key) => !asked.includes(key));
  writeFileSync(join(repo, `js/labels/${code}.js`), [
    `// ${NAMES[code]}: the interface texts that js/moreLabels.js looks up. The key is the English text.`,
    '// tests/more-labels.test.js checks that every text the app shows is here, with its placeholders.',
    'export default {',
    ...lines,
    '};',
    '',
  ].join('\n'));
  console.log(`${code}: ${lines.length} texts written, ${asked.length - lines.length} of the app's texts still without one, ${unused.length} translated texts the app no longer asks for${turned ? `, ${turned} arrows turned` : ''}`);
  if (unused.length) console.log(`   no longer asked: ${unused.slice(0, 12).map((k) => JSON.stringify(k.slice(0, 50))).join(' ')}`);
}
