// What no reader has seen yet, per language, for one last small read:
//   notes/verbuzo/late-<code>.json   [{ kind, en, now, where }]
//   node make-late-read.mjs <repo>
// kind "topic": the name of a topic on the Learn screen. kind "label": an interface text the Verbuzo agent
// wrote itself or that was added after the second readers had their files. kind "meaning": the two forms a
// woman says that have a meaning of their own.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const { loadLanguage, senseKey, meta } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const english = new Map();
for (const course of Object.keys(meta)) for (const c of (await loadLanguage(course)).categories) if (!english.has(c.id)) english.set(c.id, `${c.name} (${course === 'en' ? 'English' : course} course${c.group ? `, ${c.group}` : ''})`);
const part3 = JSON.parse(readFileSync(join(notes, 'part-3.json'), 'utf8'));

for (const code of ['tr', 'uk', 'ja', 'ar']) {
  const mod = await import(pathToFileURL(join(repo, `js/languages/meanings/${code}.js`)).href);
  const labels = (await import(pathToFileURL(join(repo, `js/labels/${code}.js`)).href)).default;
  const seen = new Set(existsSync(join(notes, `labels-${code}.json`)) ? JSON.parse(readFileSync(join(notes, `labels-${code}.json`), 'utf8')).map((r) => r.en) : []);
  const rows = [];
  for (const [id, now] of Object.entries(mod.topicNames)) rows.push({ kind: 'topic', en: english.get(id) || id, now, where: 'the name of a topic, on Learn and wherever a topic is named' });
  for (const [en, now] of Object.entries(labels)) {
    if (seen.has(en) && !Object.hasOwn(part3[code] || {}, en)) continue;
    rows.push({ kind: 'label', en, now, where: Object.hasOwn(part3[code] || {}, en) ? 'written by the agent, not by a translator' : 'added after the second reading' });
  }
  for (const sense of ['sorry (said by a woman)', 'I want (said by a woman)']) {
    const key = senseKey(sense);
    if (Object.hasOwn(mod.meanings, key)) rows.push({ kind: 'meaning', en: sense, now: mod.meanings[key], where: 'the meaning of the Arabic form a woman says, beside the form a man says' });
  }
  writeFileSync(join(notes, `late-${code}.json`), JSON.stringify(rows, null, 1));
  const count = (k) => rows.filter((r) => r.kind === k).length;
  console.log(`${code}: late-${code}.json ${rows.length} rows (${count('topic')} topic names, ${count('label')} interface texts, ${count('meaning')} meanings)`);
}
