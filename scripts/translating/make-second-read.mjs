// Writes what the second readers read, per language:
//   notes/verbuzo/labels-<code>.json   every text of js/labels/<code>.js: { en, where, now }
//   notes/verbuzo/fixes-<code>.json    every row changed after the first readers: { kind, en, words, was, now, why }
//   node make-second-read.mjs <repo>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const json = (name) => (existsSync(join(notes, name)) ? JSON.parse(readFileSync(join(notes, name), 'utf8')) : []);
const where = new Map();
for (const row of [...json('keys-1.json'), ...json('keys-2.json')]) where.set(row.key, [row.where, ...(row.code || []).slice(0, 1)].filter(Boolean).join(' | '));
const part3 = existsSync(join(notes, 'part-3.json')) ? JSON.parse(readFileSync(join(notes, 'part-3.json'), 'utf8')) : {};

for (const code of ['tr', 'uk', 'ja', 'ar']) {
  const table = (await import(pathToFileURL(join(repo, `js/labels/${code}.js`)).href)).default;
  const labels = Object.entries(table).map(([en, now]) => ({
    en, now,
    where: where.get(en) || 'added while the screens were wired',
    ...(Object.hasOwn(part3[code] || {}, en) ? { by: 'the Verbuzo agent, not the translator' } : {}),
  }));
  writeFileSync(join(notes, `labels-${code}.json`), JSON.stringify(labels, null, 1));
  const fixes = [
    ...json(`interface-changes-${code}.json`).map((c) => ({ kind: 'interface', en: c.en, was: c.was, now: c.now, why: c.why, at: c.at })),
    ...json(`meanings-changes-${code}.json`).map((c) => ({ kind: 'meaning', en: c.sense, words: c.words || `${c.course}: ${c.word}`, only: c.course ? 'for this course word alone' : 'for every word listed', was: c.was, now: c.now, why: c.why })),
  ];
  writeFileSync(join(notes, `fixes-${code}.json`), JSON.stringify(fixes, null, 1));
  console.log(`${code}: labels-${code}.json ${labels.length} rows (${labels.filter((l) => l.by).length} by the agent); fixes-${code}.json ${fixes.length} rows (${fixes.filter((f) => f.kind === 'interface').length} interface, ${fixes.filter((f) => f.kind === 'meaning').length} meanings)`);
}
