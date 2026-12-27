// The rows changed since the second reading, for the last reader: notes/verbuzo/fixes2-<code>.json
//   node make-fixes2.mjs <repo>
// One row per text as it stands in the repo now: a row changed twice is listed once, with its first and its
// present wording. A row whose present wording is what it was before is left out.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo');
const { senseKey } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const ROUNDS = ['verify-fixes', 'agent-fixes', 'read-meanings2', 'agent-fixes2', 'agent-fixes3', 'agent-fixes4'];
for (const code of ['tr', 'uk', 'ja', 'ar']) {
  const mod = await import(pathToFileURL(join(repo, `js/languages/meanings/${code}.js`)).href);
  const rows = new Map();
  let stale = 0;
  for (const name of ROUNDS) {
    const file = join(notes, `${name}-${code}-applied-meanings-${code}.json`);
    if (!existsSync(file)) continue;
    for (const c of JSON.parse(readFileSync(file, 'utf8'))) {
      const alone = Boolean(c.course);
      const now = alone ? mod.forWord?.[c.course]?.[c.word] : mod.meanings[senseKey(c.sense)];
      const id = alone ? `${c.course}|${c.word}` : senseKey(c.sense);
      const first = rows.get(id);
      if (now === undefined) { stale++; continue; }
      rows.set(id, { kind: 'meaning', en: c.sense, words: c.words || `${c.course}: ${c.word}`, only: alone ? 'for this course word alone' : 'for every word listed', was: first?.was ?? c.was, now, why: c.why });
    }
  }
  const labels = join(notes, `labels-round2-${code}.json`);
  const own = (await import(pathToFileURL(join(repo, `js/labels/${code}.js`)).href)).default;
  if (existsSync(labels)) for (const c of JSON.parse(readFileSync(labels, 'utf8'))) rows.set(`label|${c.en}`, { kind: 'interface', en: c.en, was: c.was, now: own[c.en] ?? c.now, why: c.why });
  const list = [...rows.values()].filter((r) => r.was !== r.now);
  writeFileSync(join(notes, `fixes2-${code}.json`), JSON.stringify(list, null, 1));
  console.log(`${code}: fixes2-${code}.json ${list.length} rows (${list.filter((r) => r.kind === 'meaning').length} meanings, ${list.filter((r) => r.kind === 'interface').length} interface texts); ${stale} no longer in the repo`);
}
