// Checks a translator's file of example sentences against what was asked.
//   node check-examples.mjs <reader> <course>
// Reads notes/verbuzo/examples/in-<reader>-<course>.json and <reader>-<course>.json ({ "<course sentence>": "<translation>" }).
// Exit 1 and one line per problem when something must be fixed; "look:" lines do not fail it.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [from, course] = process.argv.slice(2);
const dir = join(process.env.VERBUZO_NOTES || (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo')), 'examples');
const asked = JSON.parse(readFileSync(join(dir, `in-${from}-${course}.json`), 'utf8'));
const file = join(dir, `${from}-${course}.json`);
if (!existsSync(file)) { console.log(`fix: ${file} does not exist`); process.exit(1); }
let table;
try { table = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.log(`fix: not valid JSON: ${e.message}`); process.exit(1); }
if (Array.isArray(table) || typeof table !== 'object') { console.log('fix: the file must be one object: { "<course sentence>": "<translation>" }'); process.exit(1); }

const SCRIPT = { tr: /\p{Script=Latin}/u, uk: /\p{Script=Cyrillic}/u, ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ar: /\p{Script=Arabic}/u };
const FOREIGN = { tr: /[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, uk: /[\p{Script=Arabic}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ja: /[\p{Script=Cyrillic}\p{Script=Arabic}]/u, ar: /[\p{Script=Cyrillic}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u };
const question = /[?？؟]\s*["”»」』)]*$/u;
const fix = [];
const look = [];
const keys = new Set(asked.map((r) => r.tr));
for (const key of Object.keys(table)) if (!keys.has(key)) fix.push(`not a sentence that was asked for (copy the "tr" text exactly): ${key}`);
const seen = new Map();
for (const row of asked) {
  const t = table[row.tr];
  const where = `"${row.tr}"`;
  if (typeof t !== 'string' || !t.trim()) { fix.push(`no translation: ${where}`); continue; }
  if (t !== t.trim() || /\s{2,}|\n/.test(t)) fix.push(`spaces at an end, doubled, or a line break: ${where}`);
  if (/[\u2013\u2014\u2015]/.test(t)) fix.push(`a dash (use a plain hyphen with spaces, or a comma): ${where} => ${t}`);
  if (!SCRIPT[from].test(t)) fix.push(`not written in the reader's language: ${where} => ${t}`);
  if (FOREIGN[from].test(t)) fix.push(`letters of another script inside: ${where} => ${t}`);
  if (from === 'ar' && /[\u0660-\u0669\u06F0-\u06F9]/.test(t)) fix.push(`Arabic-Indic digits (write 0-9): ${where} => ${t}`);
  if (from !== 'tr' && /[A-Za-z]{4,}/.test(t) && !/[A-Za-z]{4,}/.test(row.tr)) look.push(`Latin letters: ${where} => ${t}`);
  if (question.test(row.tr) !== question.test(t) && !(from === 'ja' && /か[。？]?$/.test(t))) look.push(`a question on one side only: ${where} => ${t}`);
  const digits = (s) => (s.match(/[0-9]+/g) || []).sort().join(' ');
  if (digits(row.tr) && digits(row.tr) !== digits(t)) look.push(`the numbers differ: ${where} => ${t}`);
  const ratio = [...t].length / Math.max(1, [...(row.en || row.tr)].length);
  if (ratio > 3 || ratio < 0.25) look.push(`much ${ratio > 3 ? 'longer' : 'shorter'} than the English "${row.en}": ${where} => ${t}`);
  if (seen.has(t) && seen.get(t) !== row.tr) look.push(`the same translation for two sentences: "${seen.get(t)}" and ${where} => ${t}`);
  seen.set(t, row.tr);
}
for (const line of fix) console.log(`fix: ${line}`);
for (const line of look.slice(0, 60)) console.log(`look: ${line}`);
if (look.length > 60) console.log(`look: and ${look.length - 60} more`);
console.log(`${asked.length} sentences, ${fix.length} to fix, ${look.length} to look at.`);
process.exit(fix.length ? 1 : 0);
