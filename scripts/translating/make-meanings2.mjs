// The meanings that the first readers' files did not hold: the second form of an entry (the form a
// woman says, the casual or the polite form, Standard beside Egyptian Arabic). Writes, per reader language,
//   notes/verbuzo/meanings2-<code>.tsv   English sense, translation, the course words that show it
//   node make-meanings2.mjs <repo>
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const { loadCourse, loadLanguage, senseKey, meta } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);

for (const from of ['tr', 'uk', 'ja', 'ar']) {
  const read = new Set(readFileSync(join(notes, `meanings-${from}.tsv`), 'utf8').split('\n').slice(1).map((l) => senseKey(l.split('\t')[0] || '')));
  const rows = new Map();
  let shown = 0;
  for (const course of Object.keys(meta)) {
    if (course === from) continue;
    const base = await loadLanguage(course);
    const pack = await loadCourse(course, from);
    const topics = new Map(base.categories.map((c) => [c.id, c.name]));
    for (const w of pack.words) {
      for (const [entry, kind] of [[w, 'entry'], [w.pair, 'second form']]) {
        if (!entry || !entry.en) continue;
        const gloss = course === 'en' ? entry.tr : entry.gloss;
        if (!gloss) continue;
        const key = senseKey(gloss);
        if (read.has(key)) continue;
        shown++;
        const id = `${key}\t${entry.en}`;
        if (!rows.has(id)) rows.set(id, { sense: gloss, now: entry.en, used: [] });
        rows.get(id).used.push(`${course}: ${entry.tr} (${kind === 'entry' ? '' : `${kind} of ${w.tr}, `}${topics.get(w.cat) || w.cat})`);
      }
    }
  }
  const list = [...rows.values()];
  writeFileSync(join(notes, `meanings2-${from}.tsv`), ['English sense\ttranslation\tused by', ...list.map((r) => `${r.sense}\t${r.now}\t${r.used.join(' | ')}`)].join('\n') + '\n');
  console.log(`${from}: ${list.length} meanings that no reader has seen, shown for ${shown} course forms`);
}
