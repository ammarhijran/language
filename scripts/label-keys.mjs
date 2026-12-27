// The English texts the app passes to tx() (js/moreLabels.js). Each one must have a translation
// in all four language files under js/labels/, unless one of the older tables already holds it.
// tests/more-labels.test.js uses these lists, so a new text cannot ship in English only.
//
//   node scripts/label-keys.mjs           the texts that lack a translation, for each language
//   node scripts/label-keys.mjs --all     every text, with where it is used
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (file) => import(pathToFileURL(join(root, file)).href);
const sources = () => [
  ...readdirSync(join(root, 'js')).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
  ...readdirSync(join(root, 'js/views')).filter((f) => f.endsWith('.js')).map((f) => `js/views/${f}`),
];
const BACKSLASH = String.fromCharCode(92);

/** A quoted string that starts at src[i]: { end, value }, with value null when it has a ${...} part. */
function readString(src, i) {
  const quote = src[i];
  let value = '';
  let dynamic = false;
  let j = i + 1;
  while (j < src.length && src[j] !== quote) {
    if (src[j] === BACKSLASH) {
      const next = src[j + 1];
      value += next === 'n' ? '\n' : next === 't' ? '\t' : next;
      j += 2;
    } else if (quote === '`' && src[j] === '$' && src[j + 1] === '{') {
      dynamic = true;
      let depth = 1;
      j += 2;
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    } else value += src[j++];
  }
  return { end: j + 1, value: dynamic ? null : value };
}

/** The string literals in the first argument of every tx( call: Map(text → ['js/file.js:line', ...]). */
export function keysInCode() {
  const found = new Map();
  for (const file of sources()) {
    if (file === 'js/moreLabels.js') continue;
    const src = readFileSync(join(root, file), 'utf8');
    for (const call of src.matchAll(/(?<![\w$.])tx\(/g)) {
      let i = call.index + call[0].length;
      let depth = 0;
      while (i < src.length) {
        const ch = src[i];
        if (ch === "'" || ch === '"' || ch === '`') {
          const { end, value } = readString(src, i);
          // A string that is compared with something (kind === 'sent') chooses a text: it is not one.
          const compared = /[=!]==?\s*$/.test(src.slice(Math.max(0, i - 6), i)) || /^\s*[=!]==?/.test(src.slice(end, end + 6));
          if (depth === 0 && value !== null && !compared) {
            const line = src.slice(0, i).split('\n').length;
            found.set(value, [...(found.get(value) || []), `${file}:${line}`]);
          }
          i = end;
        } else if ('([{'.includes(ch)) { depth++; i++; }
        else if (')]}'.includes(ch)) { if (depth === 0) break; depth--; i++; }
        else if (ch === ',' && depth === 0) break;
        else i++;
      }
    }
  }
  return found;
}

/** Texts that live in data and go through tx() where they are shown: Map(text → what it is). */
export async function keysInData() {
  const found = new Map();
  const add = (text, what) => { if (typeof text === 'string' && text && !found.has(text)) found.set(text, what); };
  const game = await load('js/game.js');
  for (const a of game.ACHIEVEMENTS) { add(a.title, 'the name of a badge'); add(a.desc, 'what a badge is earned for'); add(a.group, 'a group of badges'); }
  for (const c of game.CHALLENGES) add(c.title, 'a weekly challenge');
  for (const q of game.QUESTS) add(q.text, 'a daily quest');
  for (let level = 1; level <= 60; level++) add(game.titleFor(level), 'the title of a level');
  // The recogniser's messages differ between the apps and the website: read both from the source.
  const speech = readFileSync(join(root, 'js/speech.js'), 'utf8');
  const errors = speech.slice(speech.indexOf('export const RECOGNITION_ERRORS = {'));
  const block = errors.slice(0, errors.indexOf('\n};'));
  for (let i = block.indexOf('{'); i < block.length; i++) {
    if (block[i] !== "'") continue;
    const { end, value } = readString(block, i);
    if (/ /.test(value) || value === 'Stopped.') add(value, 'why speech recognition did not work');
    i = end - 1;
  }
  for (const tier of Object.values((await load('js/speech.js')).VOICE_TIERS)) add(tier, 'the quality of a voice, after its name');
  const { languages } = await load('tests/all-languages.js');
  for (const pack of Object.values(languages)) {
    for (const line of [...pack.praise, pack.scoreTitles.excellent, pack.scoreTitles.close]) add(Array.isArray(line) ? line[1] : line, 'praise after a right answer');
    add(pack.almostHint, 'under a typed answer that was nearly right');
  }
  for (const form of ['Egyptian', 'formal', 'polite', 'neutral', 'casual', 'slang']) add(`the ${form} form`, 'completes "... is ___." under a typed answer');
  add('another way to say it', 'completes "... is ___." under a typed answer');
  const { moveHint } = await load('js/views/sync.js');
  add(moveHint('ios'), 'Sync, the second step, in the iPhone app');
  add(moveHint('android'), 'Sync, the second step');
  return found;
}

/** Every text with where it is used, and the languages that still lack it. */
export async function report() {
  const { translationOf, MORE_LANGUAGES } = await load('js/moreLabels.js');
  const { useLabels } = await load('js/labels.js');
  const tables = {};
  for (const from of MORE_LANGUAGES) tables[from] = (await load(`js/labels/${from}.js`).catch(() => ({ default: {} }))).default;
  const rows = [];
  const all = new Map([...(await keysInData()), ...[...keysInCode()].map(([key, where]) => [key, where.join(' ')])]);
  for (const [key, where] of all) {
    const missing = MORE_LANGUAGES.filter((from) => { useLabels(from); return translationOf(key, from, tables[from]) === key; });
    rows.push({ key, where, missing });
  }
  useLabels('en');
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = await report();
  const all = process.argv.includes('--all');
  for (const row of rows) if (all || row.missing.length) console.log(`${JSON.stringify(row.key)}  [${row.missing.join(' ') || 'translated'}]  ${row.where}`);
  console.log(`\n${rows.length} texts; ${rows.filter((r) => r.missing.length).length} lack a translation in at least one language.`);
}
