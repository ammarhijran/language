// Applies a later round of findings to js/languages/meanings/<code>.js as it is now (shared rows and
// the meanings set for one course word).
//   node apply-meanings2.mjs <repo> <tr|uk|ja|ar> <findings.json in the notes folder> [--apply]
// A finding: { en (the English sense), now, better, why, weight, for? ("course: word", several with | or ;), kind? }.
// Only kind "meaning" is taken when a finding has a kind. Writes <findings>-applied.json and -aside.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [repo, code, name] = process.argv.slice(2);
const apply = process.argv.includes('--apply');
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const { senseKey } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const file = join(repo, `js/languages/meanings/${code}.js`);
const mod = await import(`${pathToFileURL(file).href}?now=${Date.now()}`);
const forWord = JSON.parse(JSON.stringify(mod.forWord || {}));
const findings = JSON.parse(readFileSync(join(notes, name), 'utf8')).filter((f) => f.weight && f.en && (!f.kind || f.kind === 'meaning'));

// Who shows each sense: every entry and every second form of every other course, read from the courses
// themselves (the review files left out second forms that share a sense with an entry).
const { loadLanguage, meta } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const users = new Map();
for (const course of Object.keys(meta)) {
  if (course === code) continue;
  const pack = await loadLanguage(course);
  for (const w of pack.words) {
    for (const entry of [w, w.pair]) {
      const gloss = entry && (course === 'en' ? entry.tr : entry.en);
      if (!gloss) continue;
      const key = senseKey(gloss);
      if (!users.has(key)) users.set(key, []);
      if (!users.get(key).some((u) => u.course === course && u.word === entry.tr)) users.get(key).push({ course, word: entry.tr });
    }
  }
}
const tidy = (text) => String(text).normalize('NFC').trim().replace(/[.!?。！？؟…]+$/u, '').trim();
const shared = new Map();
const changes = [];
const aside = [];
const valueFor = (key, u) => forWord[u.course]?.[u.word] ?? (shared.has(key) ? shared.get(key) : mod.meanings[key]);

for (const f of findings) {
  const key = senseKey(f.en);
  if (!Object.hasOwn(mod.meanings, key)) { aside.push({ ...f, reason: 'no such sense in the table' }); continue; }
  if (!f.better || f.better === f.now) { aside.push({ ...f, reason: 'no other wording given' }); continue; }
  const all = users.get(key) || [];
  const names = String(f.for || '').split(/\s*[|;]\s*/).map((n) => tidy(n.replace(/^(tr|uk|ja|ar|en):\s*/, '').replace(/\s*\((second form|entry)[^)]*\)$/, ''))).filter(Boolean);
  // A reader may add what the form is after the word: "tr: haklısınız (polite form on the card of haklısın)".
  const bare = names.map((n) => tidy(n.replace(/ [(][^()]*[)]$/, '')));
  let named = all.filter((u) => names.includes(tidy(u.word)) || bare.includes(tidy(u.word)));
  // A word named that does not share the sense is not guessed at: the finding is set aside.
  // Without a word named, the finding is about whoever shows the text the reader read.
  if (!names.length) named = all.filter((u) => tidy(valueFor(key, u)) === tidy(f.now));
  // A sense that no entry and no second form shows (the form a woman says, in feminine.js) has only its row.
  if (!all.length && tidy(mod.meanings[key]) === tidy(f.now)) {
    shared.set(key, f.better);
    changes.push({ sense: f.en, words: String(f.for || 'a form outside the entries'), was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'the shared row' });
    continue;
  }
  if (!named.length) { aside.push({ ...f, reason: names.length ? `"${f.for}" is none of the ${all.length} words that share this sense` : `no course word shows "${f.now}" for this sense now` }); continue; }
  const stale = named.filter((u) => tidy(valueFor(key, u)) !== tidy(f.now) && valueFor(key, u) !== f.better);
  if (stale.length) { aside.push({ ...f, reason: `${stale[0].course}: ${stale[0].word} shows "${valueFor(key, stale[0])}" now, not what the reader read` }); continue; }
  const others = all.filter((u) => !named.includes(u));
  const sharedUsers = all.filter((u) => forWord[u.course]?.[u.word] === undefined);
  if (!others.length && named.every((u) => forWord[u.course]?.[u.word] === undefined)) {
    shared.set(key, f.better);
    changes.push({ sense: f.en, words: all.map((u) => `${u.course}: ${u.word}`).join(' | '), was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'the shared row' });
  } else if (named.length === sharedUsers.length && named.every((u) => sharedUsers.includes(u)) && named.length > 1) {
    // Every word that still shows the shared row is named: change the row, the single-word meanings stay.
    shared.set(key, f.better);
    changes.push({ sense: f.en, words: named.map((u) => `${u.course}: ${u.word}`).join(' | '), was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'the shared row' });
  } else {
    for (const u of named) {
      (forWord[u.course] ||= {})[u.word] = f.better;
      changes.push({ sense: f.en, course: u.course, word: u.word, was: f.now, now: f.better, why: f.why, weight: f.weight, how: 'for this word alone' });
    }
  }
}

const count = (list) => list.reduce((n, x) => { n[x.weight] = (n[x.weight] || 0) + 1; return n; }, {});
console.log(`${code}, ${name}: ${findings.length} findings; ${changes.length} changes (${JSON.stringify(count(changes))}): ${shared.size} shared rows, ${changes.filter((c) => c.course).length} for one word; set aside ${aside.length} (${JSON.stringify(count(aside))})`);
for (const a of aside) console.log(`   aside [${a.weight}] ${JSON.stringify(a.en).slice(0, 50)} ${a.for ? `(${String(a.for).slice(0, 40)})` : ''}: ${a.reason}`.slice(0, 240));

if (apply) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith('export const meanings = {'));
  const end = lines.findIndex((l, i) => i > start && l === '};');
  let done = 0;
  for (let i = start + 1; i < end; i++) {
    const m = lines[i].match(/^  ("(?:[^"\\]|\\.)*"): /);
    if (!m || !shared.has(JSON.parse(m[1]))) continue;
    lines[i] = `  ${m[1]}: ${JSON.stringify(shared.get(JSON.parse(m[1])))}${lines[i].endsWith(',') ? ',' : ''}`;
    done++;
  }
  if (done !== shared.size) throw new Error(`${done} of ${shared.size} shared rows found in the file`);
  const text = lines.join('\n');
  const at = text.indexOf('export const forWord = ');
  if (at < 0) throw new Error('the file has no forWord');
  const sorted = Object.fromEntries(Object.keys(forWord).sort().map((c) => [c, forWord[c]]));
  writeFileSync(file, `${text.slice(0, at)}export const forWord = ${JSON.stringify(sorted, null, 2)};\n`);
  const base = name.replace(/\.json$/, '');
  writeFileSync(join(notes, `${base}-applied-meanings-${code}.json`), JSON.stringify(changes, null, 1));
  writeFileSync(join(notes, `${base}-aside-meanings-${code}.json`), JSON.stringify(aside, null, 1));
}
