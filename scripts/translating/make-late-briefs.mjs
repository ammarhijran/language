// The four briefs of the last read: notes/verbuzo/briefs/read-late-<code>.md
//   node make-late-briefs.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const notes = process.env.VERBUZO_NOTES || join(homedir(), 'Library/Developer/AppWork/notes/verbuzo');
const show = '~/Library/Developer/AppWork/notes/verbuzo';
const names = { tr: 'Turkish', uk: 'Ukrainian', ja: 'Japanese', ar: 'Arabic' };
const extra = {
  tr: 'Compound spellings follow TDK (sozluk.gov.tr). "sen" for a casual course word, "siz" for a polite one.',
  uk: '"ти" for a casual course word, "ви" for a polite one. Where the course word does not say whether a man or a woman speaks, both forms stand with a slash: "втомився / втомилася".',
  ja: 'Plain Japanese for a casual course word, です・ます for a polite one. A question ends in ？ in this column.',
  ar: 'Digits are 0 to 9. For an adjective about the speaker or the listener both forms stand with a slash ("آسف / آسفة"), unless the course word itself is said by a man or by a woman only. Vowel marks: most rows carry only the shadda and tanween; do not report a row for its vowel marks alone.',
};
for (const [code, name] of Object.entries(names)) {
  const late = JSON.parse(readFileSync(join(notes, `late-${code}.json`), 'utf8')).length;
  const fixes = JSON.parse(readFileSync(join(notes, `fixes2-${code}.json`), 'utf8')).length;
  mkdirSync(join(notes, `work/read-late-${code}`), { recursive: true });
  writeFileSync(join(notes, `briefs/read-late-${code}.md`), [
    `# The last read: ${name} (${code})`,
    '',
    `You are a careful native ${name} teacher and editor. You were not told what anyone thinks of these translations: read them cold.`,
    '',
    `1. Read \`${show}/briefs/read2-common.md\` first: it says what the app is, what the tables are and how a finding is written. Your job is Job C and Job D of it, with the two files below instead of the ones it names.`,
    `2. **First file: \`${show}/late-${code}.json\` (${late} rows \`{ kind, en, now, where }\`), as Job C.** Nobody has read these. "topic" is the name of a topic on the Learn screen (the English name and its course are in \`en\`): the names must read as one set, same grammar and style, short enough for a tile, and none may name another language's thing. "label" is a text of the interface: read it against \`${show}/glossary-now.json\` and \`~/Library/Developer/AppWork/language/js/labels/${code}.js\` for the words already used. "meaning" is the meaning of a course word. "example" is the translation of the course sentence in \`en\`.`,
    `3. **Second file: \`${show}/fixes2-${code}.json\` (${fixes} rows \`{ kind, en, words, only, was, now, why }\`), as Job D.** Each row was changed after a reader's finding, and nobody has read the result. You are not bound by that reader: judge \`now\` against the course word named in \`words\`, above all the form of address and the register. If \`was\` was better, say so.`,
    `4. ${extra[code]}`,
    '5. **How to read, so that no row is skipped:** work in parts of 40 rows. For each part write a file in your work folder with one line per row: the row number, then "ok" or your finding. Only then go to the next part. When both files are done, read the column `now` once more on its own, from top to bottom, as a learner would see it.',
    `6. Write your findings to \`${show}/read-late-${code}.json\`: a list of \`{ "kind", "en", "now", "better", "why", "weight" }\`, with \`now\` exactly as the row has it, and "for": "course: word" where the finding holds for one course word only. weight is "wrong" (it says something else, or the wrong person or register), "odd" (a native would not say it) or "style". No finding for a row that is merely not how you would put it. The last entry is \`{ "summary": { "rows_read": n, "findings": {...}, "patterns": [...] } }\`.`,
    `7. Scratch files only in \`${show}/work/read-late-${code}/\`. Write nothing else, anywhere, and run no script that is not yours. No git commands at all, not even to read. Plain hyphens only, no em dash and no en dash, in everything you write.`,
    '',
    'You report to the Verbuzo agent, not to the owner.',
    '',
  ].join('\n'));
  console.log(`read-late-${code}.md: ${late} and ${fixes} rows`);
}
