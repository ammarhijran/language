// Writes the texts that still need a translation and were not in an earlier batch.
//   node make-keys2.mjs <repo> <out.json> <earlier.json> [...]
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const [repo, outFile, ...earlier] = process.argv.slice(2);
const done = new Set(earlier.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).map((r) => r.key)));
const { report } = await import(pathToFileURL(join(repo, 'scripts/label-keys.mjs')).href);
const SCREEN = {
  'js/boot.js': 'starting the app, and the bar that offers an update', 'js/native.js': 'saving a file', 'js/reminders.js': 'the text of the daily reminder (a notification)',
  'js/store.js': 'what can go wrong when saving, importing or erasing progress', 'js/wordlist.js': 'the columns of the exported word list (a spreadsheet file)',
  'js/reader.js': 'Read & Listen', 'js/views/handsfree.js': 'Practice: hands-free listening', 'js/views/help.js': 'Me: Tips, a guide to every feature',
  'js/views/home.js': 'Home', 'js/views/iotated.js': 'the quiz on Ukrainian я, ю, є', 'js/views/known.js': 'Already learned: ticking words you know',
  'js/views/language.js': 'Languages', 'js/views/letterquiz.js': 'the letter quiz', 'js/views/mywords.js': 'My words: adding your own vocabulary',
  'js/views/numbers.js': 'Practice: Numbers by ear', 'js/views/particles.js': 'the quiz on Japanese は and へ', 'js/views/placement.js': 'the placement check',
  'js/views/practice.js': 'Practice', 'js/views/progress.js': 'Me: Progress', 'js/views/pronounce.js': 'Practice: Speak (speaking drill, ear training, alphabet, sounds)',
  'js/views/read.js': 'Read & Listen', 'js/views/review.js': 'Review', 'js/views/search.js': 'Search', 'js/views/settings.js': 'Settings',
  'js/views/sunquiz.js': 'the quiz on Arabic sun and moon letters', 'js/views/word.js': 'the page of one word',
  'js/views/harmony.js': 'the quiz on Turkish vowel harmony (-lar or -ler, mı mi mu mü, -da -de -ta -te)', 'js/components.js': 'parts shared by many screens',
  'js/views/journey.js': 'Me: Journey (level, badges)', 'js/panel.js': 'the side panel', 'js/views/learn.js': 'Learn', 'js/views/me.js': 'Me',
  'js/views/topic.js': 'the page of one topic', 'js/views/welcome.js': 'the first-run setup',
};
const rows = (await report()).filter((r) => r.missing.length && !done.has(r.key));
const out = rows.map((r) => {
  const places = r.where.split(' ').filter((w) => /^js\/.*:\d+$/.test(w));
  const code = places.slice(0, 2).map((p) => {
    const [file, line] = p.split(':');
    return readFileSync(join(repo, file), 'utf8').split('\n')[line - 1].trim().slice(0, 260);
  });
  return { key: r.key, where: places.length ? [...new Set(places.map((p) => SCREEN[p.split(':')[0]] || p.split(':')[0]))].join('; ') : r.where, ...(code.length ? { code } : {}) };
});
writeFileSync(outFile, JSON.stringify(out, null, 1));
console.log(`${out.length} texts to translate, ${out.reduce((n, r) => n + r.key.split(/\s+/).length, 0)} English words`);
const odd = out.filter((r) => /^[a-z ]/.test(r.key) || r.key.includes('\n'));
console.log(`${odd.length} start with a small letter or hold a line break:`);
for (const r of odd) console.log(`  ${JSON.stringify(r.key).slice(0, 120)}  |  ${r.where.slice(0, 50)}`);
