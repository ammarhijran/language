// Every meaning a reader sees, one line per course word and second form, for searching.
//   node scan-rows.mjs <repo> <reader> > out/rows-<reader>.tsv
// Columns: course, word, form (entry, second, woman), register, English gloss, meaning shown.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [repo, reader] = process.argv.slice(2);
const { loadCourse } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
for (const course of ['tr', 'uk', 'ja', 'ar', 'en']) {
  if (course === reader) continue;
  const pack = await loadCourse(course, reader);
  for (const w of pack.words) {
    console.log([course, w.tr, 'entry', w.reg || '', course === 'en' ? w.tr : w.gloss, w.en].join('\t'));
    if (w.pair) console.log([course, w.pair.tr, 'second', w.pair.reg || '', w.pair.gloss || w.gloss || '', w.pair.en].join('\t'));
    if (course === 'en' && w.example) console.log([course, w.example.tr, 'example', '', w.example.tr, w.example.en].join('\t'));
  }
}
