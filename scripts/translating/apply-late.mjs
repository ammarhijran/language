// The last readers' findings with the agent's decisions, written where each kind of text lives.
//   node apply-late.mjs <repo>
// Reads notes/verbuzo/read-late-<code>.json and the decisions below. Writes late-fixes-<code>.json for
// apply-meanings2.mjs (kind "meaning"), the topic names in js/languages/meanings/<code>.js, the interface texts
// into labels-fixes.json (fill-labels.mjs writes them) and example sentences into examples/overrides.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { join } from 'node:path';

const repo = process.argv[2];
const notes = process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo');
const load = (f) => JSON.parse(readFileSync(join(notes, f), 'utf8'));
const save = (f, x) => writeFileSync(join(notes, f), JSON.stringify(x, null, 1));

// Where the agent decided otherwise than the reader proposed: a text, or null to leave the row as it is.
const DECIDED = {
  tr: {
    'meaning|Don\'t trouble yourself about it.': 'Bunu dert etmeyin.',
  },
  uk: {
    'topic|Getting to Know People': 'Нові знайомства',
    'example|「これ、借りてもいい？」「いいよ。」': '«Можна це в тебе позичити?» - «Так, звичайно».',
    // "доль" is the genitive plural of доля in the dictionaries; "долей" goes from the one text that still has it.
    'interface|{0} beats. っ, ん and the second half of a long vowel each take a beat; きゃ, しゅ, ちょ take one.': null,
    'interface|Say how many beats a word has: small っ, ん and long vowels each take one.': null,
  },
  ja: {
    'label|Continue': null, // the wrong row is gone from js/labels/ja.js; two uses have keys of their own
    'topic|Questions & Little Words': '疑問詞と基本の言葉',
    'topic|Connecting Words': null, // the topic holds already, still, always, often: adverbs, as the name says
  },
  ar: {
    'topic|Around the House': 'في البيت',
    'example|Bebeğiniz kız mı, erkek mi?': 'مولودكم ذكر أم أنثى؟',
    'meaning|What’s bothering you?': 'ممّ تشكو؟ (سؤال الطبيب)',
  },
};
const count = { applied: 0, otherwise: 0, left: 0 };
const fixes = load('labels-fixes.json');
const overrides = load('examples/overrides.json');
const { loadLanguage, meta } = await import(pathToFileURL(join(repo, 'js/languages/index.js')).href);
const topicId = new Map();
for (const course of Object.keys(meta)) for (const c of (await loadLanguage(course)).categories) if (!topicId.has(c.name)) topicId.set(c.name, c.id);
const same = (a, b) => (a || '').normalize('NFC').trim() === (b || '').normalize('NFC').trim();

for (const code of ['tr', 'uk', 'ja', 'ar']) {
  const meanings = [];
  const file = join(repo, `js/languages/meanings/${code}.js`);
  let text = readFileSync(file, 'utf8');
  for (const f of load(`read-late-${code}.json`)) {
    if (!f.weight) continue;
    const name = f.kind === 'topic' ? f.en.replace(/ \([^()]* course[^()]*\)$/, '') : f.en;
    const key = `${f.kind}|${name}`;
    const own = Object.hasOwn(DECIDED[code], key) ? DECIDED[code][key] : undefined;
    if (own === null) { count.left++; console.log(`${code}: left as it is: ${key.slice(0, 80)}`); continue; }
    const better = own ?? f.better;
    if (own) count.otherwise++; else count.applied++;
    if (f.kind === 'topic') {
      const id = topicId.get(name);
      const line = text.split('\n').find((l) => l.startsWith(`  ${JSON.stringify(id)}: `) && text.indexOf(l) > text.indexOf('export const topicNames'));
      if (!id || !line || !same(JSON.parse(line.replace(/^  "[^"]+": /, '').replace(/,$/, '')), f.now)) { console.log(`${code}: NOT FOUND topic ${name} (${id})`); continue; }
      text = text.replace(line, () => `  ${JSON.stringify(id)}: ${JSON.stringify(better)}${line.endsWith(',') ? ',' : ''}`);
    } else if (f.kind === 'label' || f.kind === 'interface') {
      (fixes[code] ||= {})[f.en] = better;
    } else if (f.kind === 'example') {
      const row = `  ${JSON.stringify(f.en)}: `;
      const line = text.split('\n').find((l) => l.startsWith(row));
      if (line) text = text.replace(line, () => `${row}${JSON.stringify(better)}${line.endsWith(',') ? ',' : ''}`);
      else {
        const pair = ['tr', 'uk', 'ja', 'ar'].filter((c) => c !== code).map((c) => `${code}-${c}`)
          .find((p) => load(`examples/in-${p}.json`).some((r) => r.tr === f.en));
        if (!pair) { console.log(`${code}: NOT FOUND example ${f.en}`); continue; }
        (overrides[pair] ||= {})[f.en] = better;
      }
    } else meanings.push({ kind: 'meaning', en: f.en, now: f.now, better, why: f.why, weight: f.weight, ...(f.for ? { for: f.for } : {}) });
  }
  writeFileSync(file, text);
  save(`late-fixes-${code}.json`, meanings);
  console.log(`${code}: ${meanings.length} meanings for apply-meanings2.mjs`);
}
save('labels-fixes.json', fixes);
save('examples/overrides.json', overrides);
console.log(JSON.stringify(count));
