// Turns a short list of "this course word should show this meaning" into findings for apply-meanings2.mjs.
//   node make-agent-fixes.mjs <repo> <list.json> <name>
// list.json: [{ reader, course, word, better, why, all? }] (all: every course word that shares the sense). Writes notes/verbuzo/<name>-<reader>.json per reader.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [repo, listFile, name] = process.argv.slice(2);
const notes = process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo');
const { loadCourse } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const out = {};
for (const item of JSON.parse(readFileSync(listFile, 'utf8'))) {
  const pack = await loadCourse(item.course, item.reader);
  const entry = pack.words.find((w) => w.tr === item.word) || pack.words.map((w) => w.pair).find((p) => p?.tr === item.word);
  if (!entry) { console.log(`NOT FOUND: ${item.reader} reads ${item.course}: ${item.word}`); continue; }
  const sense = item.course === 'en' ? entry.tr : entry.gloss;
  if (entry.en === item.better) { console.log(`already so: ${item.reader} ${item.word}`); continue; }
  (out[item.reader] ||= []).push({ kind: 'meaning', en: sense, now: entry.en, better: item.better, why: item.why, weight: item.weight || 'odd', ...(item.all ? {} : { for: `${item.course}: ${item.word}` }) });
  console.log(`${item.reader} reads ${item.course}: ${item.word} (${sense}): ${entry.en} => ${item.better}`);
}
for (const [reader, list] of Object.entries(out)) writeFileSync(join(notes, `${name}-${reader}.json`), JSON.stringify(list, null, 1));
