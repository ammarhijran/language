// What a reader sees for some course words, and who shares the meaning's row.
//   node look.mjs <repo> <reader> <course> <word or part of it> [more words...]
// Prints: the course word, its English gloss, the meaning shown, its example with translation, and the other
// course words (of every course) whose meaning comes from the same row.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [repo, reader, course, ...asked] = process.argv.slice(2);
const { loadCourse, senseKey } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const packs = {};
for (const c of ['tr', 'uk', 'ja', 'ar', 'en']) if (c !== reader) packs[c] = await loadCourse(c, reader);
const forms = (pack) => pack.words.flatMap((w) => [w, ...(w.pair ? [{ ...w.pair, gloss: w.pair.gloss, id: `${w.id} (second form)` }] : [])]);
for (const want of asked) {
  const hits = forms(packs[course]).filter((w) => w.tr === want);
  const list = hits.length ? hits : forms(packs[course]).filter((w) => w.tr.includes(want)).slice(0, 4);
  if (!list.length) { console.log(`NOT FOUND ${want}`); continue; }
  for (const w of list) {
    const gloss = course === 'en' ? w.tr : w.gloss;
    console.log(`${course}: ${w.tr} | gloss: ${gloss} | shown: ${w.en}${w.example ? ` | ex: ${w.example.tr} => ${w.example.en}` : ''}`);
    if (!gloss) continue;
    const key = senseKey(gloss);
    for (const [c, pack] of Object.entries(packs)) {
      for (const o of forms(pack)) {
        if (c === course && o.tr === w.tr) continue;
        const g = c === 'en' ? o.tr : o.gloss;
        if (g && senseKey(g) === key) console.log(`     shares the row: ${c}: ${o.tr} shown as ${o.en}`);
      }
    }
  }
}
