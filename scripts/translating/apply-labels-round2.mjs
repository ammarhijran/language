// Turns the second readers' findings on the new interface texts into corrections for fill-labels.mjs.
//   node apply-labels-round2.mjs <repo>
// Reads notes/verbuzo/read-labels-<code>.json and the translators' files. Writes notes/verbuzo/labels-fixes.json
// ({ code: { "<English text>": "<better>" } }), labels-round2-<code>.json (what changed) and prints what was set aside.
// A finding on a text that the language file does not hold (a new screen fell back to an older table whose
// word has another sense) gets a row of its own in the language file; four such texts have a key of their own.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const { translationOf } = await import(pathToFileURL(join(repo, 'js/moreLabels.js')).href);
const { useLabels } = await import(pathToFileURL(join(repo, 'js/labels.js')).href);
const { report } = await import(pathToFileURL(join(repo, 'scripts/label-keys.mjs')).href);
const asked = new Set((await report()).map((r) => r.key));
const OWN_KEY = {
  Reading: 'Reading ## how a word is read, a column of the word list',
  Mine: 'Mine ## my own recording, beside the voice’s',
  Saved: 'Saved ## a short message after saving',
  Show: 'Show ## show the passphrase',
};
const fixes = {};
for (const code of ['tr', 'uk', 'ja', 'ar']) {
  const table = {};
  for (let batch = 1; existsSync(join(notes, `${code}-${batch}.json`)); batch++) Object.assign(table, JSON.parse(readFileSync(join(notes, `${code}-${batch}.json`), 'utf8')));
  // The label readers first; then the rows of the language file that a fix reader found left behind by a
  // change in the older tables (marked with "file"), where the label reader has not changed them already.
  const left = existsSync(join(notes, `verify-fixes-${code}.json`))
    ? JSON.parse(readFileSync(join(notes, `verify-fixes-${code}.json`), 'utf8')).filter((f) => f.weight && f.en && String(f.file || '').startsWith('labels-'))
    : [];
  const findings = [...JSON.parse(readFileSync(join(notes, `read-labels-${code}.json`), 'utf8')).filter((f) => f.weight && f.en), ...left];
  fixes[code] = {};
  const changes = [];
  const aside = [];
  useLabels(code);
  for (const f of findings) {
    if (!f.better || f.better === f.now) { aside.push([f, 'no other wording given']); continue; }
    const key = OWN_KEY[f.en] || f.en;
    if (OWN_KEY[f.en]) { fixes[code][key] = f.better; changes.push({ en: key, was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'a text of its own, no longer the older table’s word' }); continue; }
    if (!asked.has(key)) { aside.push([f, 'the app no longer asks for this text']); continue; }
    if (Object.hasOwn(table, key)) {
      const current = fixes[code][key] ?? table[key];
      if (current === f.better) continue;
      if (current !== f.now) { aside.push([f, `the file says "${current}"`]); continue; }
      fixes[code][key] = f.better;
      changes.push({ en: key, was: f.now, now: f.better, why: f.why, weight: f.weight });
    } else if (translationOf(key, code, {}) === f.now) {
      fixes[code][key] = f.better;
      changes.push({ en: key, was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'a row of its own in the language file; the older table keeps its word for its own screens' });
    } else aside.push([f, 'not the text the app shows']);
  }
  useLabels('en');
  writeFileSync(join(notes, `labels-round2-${code}.json`), JSON.stringify(changes, null, 1));
  const count = (list) => list.reduce((n, x) => { const w = (x.weight || x[0].weight); n[w] = (n[w] || 0) + 1; return n; }, {});
  console.log(`${code}: ${findings.length} findings; ${changes.length} corrections (${JSON.stringify(count(changes))}); set aside ${aside.length}`);
  for (const [f, why] of aside) console.log(`   aside [${f.weight}] ${JSON.stringify(f.en).slice(0, 60)}: ${why}`);
}
writeFileSync(join(notes, 'labels-fixes.json'), JSON.stringify(fixes, null, 1));
