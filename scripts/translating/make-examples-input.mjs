// Writes what the translators of the example sentences get, one file for each pair of languages:
//   notes/verbuzo/examples/in-<reader>-<course>.json   [{ tr, en, word, meaning, topic, register }]
//   node make-examples-input.mjs <repo>
// tr: the course's own sentence (the thing to translate). en: its English translation (a help).
// word: the course word the sentence illustrates; meaning: that word's meaning as the reader sees it.
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const out = join(process.env.VERBUZO_NOTES || (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo')), 'examples');
mkdirSync(out, { recursive: true });
const { loadCourse, loadLanguage } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const READERS = ['tr', 'uk', 'ja', 'ar'];
const REGISTER = { f: 'formal or polite', formal: 'formal or polite', p: 'polite', polite: 'polite', n: 'neutral', neutral: 'neutral', c: 'casual', casual: 'casual', s: 'slang', slang: 'slang' };

for (const from of READERS) {
  for (const course of READERS) {
    if (course === from) continue;
    const base = await loadLanguage(course);
    const pack = await loadCourse(course, from);
    const english = new Map(base.words.filter((w) => w.ex).map((w) => [w.id, w.ex[1]]));
    const topics = new Map(pack.categories.map((c) => [c.id, c.name]));
    const rows = new Map();
    for (const w of pack.words) {
      if (!w.ex || rows.has(w.ex[0])) continue;
      rows.set(w.ex[0], {
        tr: w.ex[0],
        en: english.get(w.id) || '',
        word: w.tr,
        meaning: w.en,
        topic: topics.get(w.cat) || w.cat,
        ...(w.reg ? { register: REGISTER[w.reg] || String(w.reg) } : {}),
      });
    }
    const list = [...rows.values()];
    writeFileSync(join(out, `in-${from}-${course}.json`), JSON.stringify(list, null, 1));
    console.log(`${from} reads ${course}: ${list.length} sentences, ${list.filter((r) => r.register).length} with a register, ${list.filter((r) => !r.en).length} without English`);
  }
}
