// Applies a reader's findings on PR 7's own interface tables (labels.js, shelfLabels.js, readingLabels.js
// and the tables inside views) by changing the translated string where the glossary found it.
//   node apply-interface.mjs <repo> <tr|uk|ja|ar> [--apply]
// Writes notes/verbuzo/interface-changes-<code>.json and interface-aside-<code>.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [repo, code] = process.argv.slice(2);
const apply = process.argv.includes('--apply');
const notes = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
// A later round: --round verify-fixes reads verify-fixes-<code>.json against the rows of fixes-<code>.json
// (what the first round changed), and only its findings on the older tables.
const round = process.argv.includes('--round') ? process.argv[process.argv.indexOf('--round') + 1] : null;
const glossary = round
  ? JSON.parse(readFileSync(join(notes, `fixes-${code}.json`), 'utf8')).filter((r) => r.kind === 'interface' && r.at).map((r) => ({ en: r.en, [code]: r.now, at: r.at }))
  : JSON.parse(readFileSync(join(notes, 'glossary.json'), 'utf8'));
const findings = JSON.parse(readFileSync(join(notes, `${round || 'read-interface'}-${code}.json`), 'utf8'))
  .filter((f) => f.weight && f.en && (!round || (f.kind === 'interface' && !f.file)));
const files = new Map();
const lines = (file) => { if (!files.has(file)) files.set(file, readFileSync(join(repo, file), 'utf8').split('\n')); return files.get(file); };
const QUOTES = new Set(["'", '"', '`']);
const SLOT = /\{[A-Za-z0-9]+\}/g;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where `text` stands as a whole string on a line: [start, end, quote], or null. Its slots may be ${...} in the source. */
function locate(line, text) {
  for (let at = line.indexOf(text); at >= 0; at = line.indexOf(text, at + 1)) {
    if (QUOTES.has(line[at - 1]) && line[at + text.length] === line[at - 1]) return { start: at, end: at + text.length, quote: line[at - 1], slots: null };
  }
  const names = text.match(SLOT) || [];
  if (!names.length) return null;
  const pattern = new RegExp('`' + text.split(SLOT).map(esc).join('(\\$\\{[^}]*\\})') + '`');
  const found = pattern.exec(line);
  if (!found) return null;
  return { start: found.index + 1, end: found.index + found[0].length - 1, quote: '`', slots: Object.fromEntries(names.map((n, i) => [n, found[i + 1]])) };
}

const changes = [];
const aside = [];
for (const f of findings) {
  if (!f.better || f.better === f.now) { aside.push({ ...f, reason: 'no other wording given' }); continue; }
  let rows = glossary.filter((r) => r.en === f.en && r[code] === f.now && (!f.at || r.at === f.at));
  if (!rows.length) rows = glossary.filter((r) => r.en === f.en && r[code] === f.now);
  if (!rows.length) rows = glossary.filter((r) => r[code] === f.now && r.en.trim() === f.en.trim());
  if (!rows.length) { aside.push({ ...f, reason: 'no glossary row has this English text with this translation' }); continue; }
  let done = 0;
  for (const row of rows) {
    // "js/labels.js:33", or "js/views/welcome.js:25 goal" for an entry of a table that starts on that line.
    const where = row.at.match(/^(.*?):([0-9]+)(?: (.*))?$/);
    const [file, n, named] = [where[1], Number(where[2]), where[3]];
    const src = lines(file);
    // The files have grown since the glossary was made: look around the line it names, nearest first.
    const order = [...src.keys()].filter((i) => named || Math.abs(i + 1 - n) <= 60).sort((a, b) => Math.abs(a + 1 - n) - Math.abs(b + 1 - n));
    // An entry that is a function is shown as its source: change the source text itself.
    if (f.now.startsWith('ƒ ') && f.better.startsWith('ƒ ')) {
      const [was, to] = [f.now.slice(2), f.better.slice(2)];
      const line = order.find((i) => src[i].includes(was));
      if (line === undefined) { aside.push({ ...f, reason: `the function text is not on one line near ${row.at}` }); continue; }
      src[line] = src[line].replace(was, () => to);
      changes.push({ en: f.en, was: f.now, now: f.better, why: f.why, weight: f.weight, at: `${file}:${line + 1}`, code: true });
      console.log(`   code [${f.weight}] ${file}:${line + 1}  ${was}  =>  ${to}`);
      done++;
      continue;
    }
    const at = order.find((i) => locate(src[i], f.now));
    if (at === undefined) { aside.push({ ...f, reason: `not found as a whole string near ${row.at}` }); continue; }
    const hit = locate(src[at], f.now);
    let better = f.better;
    if (hit.slots) {
      const wanted = better.match(SLOT) || [];
      if (wanted.some((name) => !hit.slots[name])) { aside.push({ ...f, reason: `the better wording has a value the source line lacks, at ${file}:${at + 1}` }); continue; }
      better = better.replace(SLOT, (name) => hit.slots[name]);
    } else if ((f.now.match(SLOT) || []).sort().join() !== (better.match(SLOT) || []).sort().join()) {
      aside.push({ ...f, reason: `the better wording changes the values in the text, at ${file}:${at + 1}` }); continue;
    }
    better = better.replaceAll('\\', '\\\\').replaceAll(hit.quote, `\\${hit.quote}`);
    src[at] = src[at].slice(0, hit.start) + better + src[at].slice(hit.end);
    changes.push({ en: f.en, was: f.now, now: f.better, why: f.why, weight: f.weight, at: `${file}:${at + 1}` });
    done++;
  }
  if (!done && !aside.some((a) => a.en === f.en && a.now === f.now)) aside.push({ ...f, reason: 'nothing changed' });
}

const count = (list) => list.reduce((n, x) => { n[x.weight] = (n[x.weight] || 0) + 1; return n; }, {});
console.log(`${code}: ${findings.length} findings; ${changes.length} strings changed (${JSON.stringify(count(changes))}) in ${new Set(changes.map((c) => c.at.split(':')[0])).size} files; set aside ${aside.length} (${JSON.stringify(count(aside))})`);
for (const a of aside) console.log(`   aside [${a.weight}] ${JSON.stringify(a.en).slice(0, 50)} | ${a.now.slice(0, 40)} => ${a.better.slice(0, 40)} | ${a.reason}`.slice(0, 250));
if (apply) {
  for (const [file, src] of files) writeFileSync(join(repo, file), src.join('\n'));
  writeFileSync(join(notes, `${round ? `${round}-applied-interface` : 'interface-changes'}-${code}.json`), JSON.stringify(changes, null, 1));
  writeFileSync(join(notes, `${round ? `${round}-aside-interface` : 'interface-aside'}-${code}.json`), JSON.stringify(aside, null, 1));
}
