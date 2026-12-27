// Turns the readers' findings on the example sentences into corrections for fill-examples.mjs.
//   node apply-examples.mjs
// Reads notes/verbuzo/examples/findings-<reader>-<course>.json ({ tr, now, better, why, weight }) and
// writes <reader>-<course>-fixes.json ({ "<course sentence>": "<better>" }). A finding with weight
// "source" is about the course sentence itself: it is listed in source-findings.json, not applied.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = join(process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'), 'examples');
const READERS = ['tr', 'uk', 'ja', 'ar'];
const overrides = existsSync(join(dir, 'overrides.json')) ? JSON.parse(readFileSync(join(dir, 'overrides.json'), 'utf8')) : {};
const source = [];
const total = { findings: 0, applied: 0, aside: 0, source: 0 };
for (const from of READERS) {
  for (const course of READERS) {
    if (course === from) continue;
    const pair = `${from}-${course}`;
    if (!existsSync(join(dir, `findings-${pair}.json`))) continue;
    const table = JSON.parse(readFileSync(join(dir, `${pair}.json`), 'utf8'));
    const findings = JSON.parse(readFileSync(join(dir, `findings-${pair}.json`), 'utf8')).filter((f) => f.weight && f.tr);
    const fixes = {};
    const aside = [];
    const by = {};
    for (const f of findings) {
      by[f.weight] = (by[f.weight] || 0) + 1;
      if (f.weight === 'source') { source.push({ pair, ...f }); continue; }
      if (!Object.hasOwn(table, f.tr)) { aside.push([f, 'not a sentence of this file']); continue; }
      if (!f.better || f.better === f.now) { aside.push([f, 'no other wording given']); continue; }
      const current = fixes[f.tr] ?? table[f.tr];
      if (current !== f.now) { aside.push([f, `the file says "${current}"`]); continue; }
      if (/[\u2013\u2014]/.test(f.better)) { aside.push([f, 'the better wording has a dash']); continue; }
      fixes[f.tr] = f.better;
    }
    // The agent's own decisions, one rule for several readers (overrides.json), last.
    for (const [sentence, text] of Object.entries(overrides[pair] || {})) {
      if (!Object.hasOwn(table, sentence)) throw new Error(`${pair}: overrides.json names "${sentence}", which is not in the file`);
      fixes[sentence] = text;
    }
    writeFileSync(join(dir, `${pair}-fixes.json`), JSON.stringify(fixes, null, 1));
    total.findings += findings.length; total.applied += Object.keys(fixes).length; total.aside += aside.length; total.source += by.source || 0;
    console.log(`${pair}: ${findings.length} findings ${JSON.stringify(by)}; ${Object.keys(fixes).length} corrections; set aside ${aside.length}`);
    for (const [f, why] of aside) console.log(`   aside [${f.weight}] ${f.tr.slice(0, 50)}: ${why}`.slice(0, 220));
  }
}
writeFileSync(join(dir, 'source-findings.json'), JSON.stringify(source, null, 1));
console.log(`all pairs: ${JSON.stringify(total)}; course sentences reported as wrong themselves: ${source.length} (source-findings.json)`);
