// Checks a translator's file against the list of texts.
//   node check-translation.mjs <tr|uk|ja|ar> <batch number>
// Reads ~/Library/Developer/AppWork/notes/verbuzo/keys-<batch>.json and <code>-<batch>.json.
// Exit 1 and one line per problem when something must be fixed; warnings do not fail it.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [code, batch] = process.argv.slice(2);
const dir = (process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo'));
const keys = JSON.parse(readFileSync(join(dir, `keys-${batch}.json`), 'utf8'));
let table;
try { table = JSON.parse(readFileSync(join(dir, `${code}-${batch}.json`), 'utf8')); }
catch (e) { console.log(`cannot read ${code}-${batch}.json as JSON: ${e.message}`); process.exit(1); }
const OWN = { uk: /[\u0400-\u04ff]/, ja: /[\u3040-\u30ff\u4e00-\u9fff]/, ar: /[\u0600-\u06ff]/, tr: /[A-Za-zçğıöşüÇĞİÖŞÜ]/ }[code];
const slots = (s) => (s.match(/\{\d+\}/g) || []).sort().join(' ');
const lead = (s) => (s.match(/^(\p{Extended_Pictographic}\uFE0F?|★|✓|·)/u) || [''])[0];
const problems = [];
const warnings = [];
const wanted = new Set(keys.map((k) => k.key));
for (const { key, where } of keys) {
  if (!Object.hasOwn(table, key)) { problems.push(`missing: ${JSON.stringify(key)}`); continue; }
  const t = table[key];
  if (typeof t !== 'string' || !t.trim()) { problems.push(`empty: ${JSON.stringify(key)}`); continue; }
  if (slots(t) !== slots(key)) problems.push(`placeholders differ (${slots(key) || 'none'} / ${slots(t) || 'none'}): ${JSON.stringify(key)}`);
  if (/[\u2013\u2014]/.test(t)) problems.push(`has an em or en dash: ${JSON.stringify(key)}`);
  if (/[A-Za-z\u0400-\u04ff\u0600-\u06ff\u3040-\u30ff\u4e00-\u9fff]/.test(key.replace(/\{\d+\}/g, '')) && /[A-Za-z]{3,}/.test(key) && !OWN.test(t)) problems.push(`not in ${code}: ${JSON.stringify(key)} -> ${JSON.stringify(t)}`);
  if (lead(key) && lead(t) !== lead(key)) problems.push(`the leading sign ${lead(key)} is gone: ${JSON.stringify(key)}`);
  if (/^ - /.test(key) && !/^\s?[-:：、,]/.test(t) && !/^ /.test(t)) warnings.push(`starts with " - " in English (it continues a bold lead): ${JSON.stringify(t)}`);
  if (/:$/.test(key) && !/[:：]$/.test(t)) warnings.push(`English ends with ":" (a value follows): ${JSON.stringify(key)} -> ${JSON.stringify(t)}`);
  if (t === key && /[a-z]{4,}/.test(key)) warnings.push(`same as the English: ${JSON.stringify(key)}`);
  if (/^the name of a badge|title of a level/.test(where) && [...t].length > (code === 'ja' ? 14 : 24)) warnings.push(`long for its place (${[...t].length} characters): ${JSON.stringify(key)} -> ${JSON.stringify(t)}`);
  if (/\s$/.test(t) !== /\s$/.test(key) || /^\s/.test(t) !== /^\s/.test(key)) warnings.push(`space at the start or end differs: ${JSON.stringify(key)}`);
}
for (const key of Object.keys(table)) if (!wanted.has(key)) problems.push(`not asked for (check the spelling of the key): ${JSON.stringify(key)}`);
for (const w of warnings) console.log(`look: ${w}`);
for (const p of problems) console.log(`FIX: ${p}`);
console.log(`${keys.length} texts, ${problems.length} to fix, ${warnings.length} to look at.`);
process.exit(problems.length ? 1 : 0);
