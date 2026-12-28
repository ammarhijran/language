// Applies a reader's findings to js/languages/meanings/<code>.js.
//   node apply-meanings.mjs <repo> <tr|uk|ja|ar> [--apply]
// A finding that is about every course word sharing the English sense changes the shared row.
// A finding about some of them sets the meaning for those words alone (export forWord).
// merge/meanings-decisions.json holds the senses decided by hand: { code: { sense: { shared, words: { "course:word": meaning } } } }.
// Writes notes/verbuzo/meanings-changes-<code>.json: every change, for the second reader.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [repo, code] = process.argv.slice(2);
const apply = process.argv.includes('--apply');
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const here = dirname(fileURLToPath(import.meta.url));
const decisionsFile = join(here, 'meanings-decisions.json');
const decisions = (existsSync(decisionsFile) ? JSON.parse(readFileSync(decisionsFile, 'utf8')) : {})[code] || {};
const { senseKey } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const file = join(repo, `js/languages/meanings/${code}.js`);
const mod = await import(pathToFileURL(file).href);
const findings = JSON.parse(readFileSync(join(notes, `read-meanings-${code}.json`), 'utf8')).filter((f) => f.weight && f.en);

// Who uses each sense: from the review file the readers had.
const users = new Map();
for (const line of readFileSync(join(notes, `meanings-${code}.tsv`), 'utf8').split('\n').slice(1)) {
  const [sense, , used] = line.split('\t');
  if (!sense || !used) continue;
  users.set(senseKey(sense), used.split(' | ').map((u) => { const m = u.match(/^(\w\w): (.*) \(([^()]*)\)$/); return m ? { course: m[1], word: m[2], topic: m[3] } : null; }).filter(Boolean));
}
const tidy = (text) => text.normalize('NFC').trim().replace(/[.!?。！？؟…]+$/u, '').trim();

const shared = new Map();   // sense -> new meaning
const forWord = {};         // course -> { word: meaning }
const changes = [];
const aside = [];
const setWord = (course, word, value, f) => {
  (forWord[course] ||= {})[word] = value;
  changes.push({ sense: f.en, course, word, was: mod.meanings[senseKey(f.en)], now: value, why: f.why, weight: f.weight, how: 'for this word alone' });
};
const setShared = (key, value, f, note = '') => {
  shared.set(key, value);
  const u = users.get(key) || [];
  changes.push({ sense: f.en, words: u.map((x) => `${x.course}: ${x.word}`).join(' | '), was: mod.meanings[key], now: value, why: f.why, weight: f.weight, how: `the shared row${note}` });
};

const decided = new Set();
for (const f of findings) {
  const key = senseKey(f.en);
  if (!Object.hasOwn(mod.meanings, key)) { aside.push({ ...f, reason: 'no such sense in the table' }); continue; }
  if (!f.better || f.better === f.now) { aside.push({ ...f, reason: 'no other wording given' }); continue; }
  if (Object.hasOwn(decisions, key)) {
    if (decided.has(key)) continue;
    decided.add(key);
    const d = decisions[key];
    if (d.shared) setShared(key, d.shared, f, ', decided by hand');
    for (const [who, value] of Object.entries(d.words || {})) { const at = who.indexOf(':'); setWord(who.slice(0, at), who.slice(at + 1), value, f); }
    continue;
  }
  if (/;/.test(f.better) && /\(/.test(f.better) && /\b(en|tr|uk|ja|ar): /.test(f.better)) { aside.push({ ...f, reason: 'names several meanings in one text: decide by hand' }); continue; }
  const all = users.get(key) || [];
  const names = (f.for || '').split(/\s*[|;]\s*/).map((n) => tidy(n.replace(/^(tr|uk|ja|ar|en):\s*/, ''))).filter(Boolean);
  const named = all.filter((u) => names.includes(tidy(u.word)));
  if (!names.length || named.length === all.length || all.length <= 1) {
    const current = shared.has(key) ? shared.get(key) : mod.meanings[key];
    if (tidy(current) !== tidy(f.now) && !shared.has(key)) { aside.push({ ...f, reason: `the table says "${current}", not what the reader read` }); continue; }
    if (shared.has(key) && shared.get(key) !== f.better) { aside.push({ ...f, reason: `a second finding on the same row; the first one gave "${shared.get(key)}"` }); continue; }
    setShared(key, f.better, f, all.length > 1 && !names.length ? `, used by ${all.length} course words` : '');
  } else if (!named.length) {
    aside.push({ ...f, reason: `"${f.for}" is none of the ${all.length} words that share this sense` });
  } else {
    for (const u of named) setWord(u.course, u.word, f.better, f);
  }
}

const count = (list, by) => list.reduce((n, x) => { n[x[by]] = (n[x[by]] || 0) + 1; return n; }, {});
console.log(`${code}: ${findings.length} findings; ${changes.length} changes (${JSON.stringify(count(changes, 'weight'))}): ${shared.size} shared rows, ${Object.values(forWord).reduce((n, o) => n + Object.keys(o).length, 0)} meanings for one word; set aside ${aside.length} (${JSON.stringify(count(aside, 'weight'))})`);
for (const a of aside) console.log(`   aside [${a.weight}] ${a.en}: ${a.reason}`.slice(0, 230));

if (apply) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith('export const meanings = {'));
  const end = lines.findIndex((l, i) => i > start && l === '};');
  let done = 0;
  for (let i = start + 1; i < end; i++) {
    const m = lines[i].match(/^  ("(?:[^"\\]|\\.)*"): /);
    if (!m) continue;
    const key = JSON.parse(m[1]);
    if (!shared.has(key)) continue;
    lines[i] = `  ${m[1]}: ${JSON.stringify(shared.get(key))}${lines[i].endsWith(',') ? ',' : ''}`;
    done++;
  }
  if (done !== shared.size) throw new Error(`${done} of ${shared.size} shared rows found in the file`);
  let text = lines.join('\n').replace(/\n\/\/ One English sense can be[\s\S]*$/, '\n');
  if (!text.endsWith('\n')) text += '\n';
  const sorted = Object.fromEntries(Object.keys(forWord).sort().map((c) => [c, forWord[c]]));
  text += `\n// One English sense can be a noun in one course and a cry in another, or polite here and casual there.\n// A meaning listed here is for that course word alone; js/languages/index.js looks here first.\nexport const forWord = ${JSON.stringify(sorted, null, 2)};\n`;
  writeFileSync(file, text);
  writeFileSync(join(notes, `meanings-changes-${code}.json`), JSON.stringify(changes, null, 1));
  writeFileSync(join(notes, `meanings-aside-${code}.json`), JSON.stringify(aside, null, 1));
  console.log(`   written: ${file}, meanings-changes-${code}.json (${changes.length}), meanings-aside-${code}.json (${aside.length})`);
}
