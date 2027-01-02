# How the app was put into Turkish, Ukrainian, Japanese and Arabic

This folder records how the translations of 27 December 2026 were made and checked, so that the next
text can go the same way. Everything here was done by AI: no native speaker has read these
translations yet, and the store text says so.

## The loop

1. **Find the texts.** `node scripts/label-keys.mjs --all` lists every text the app asks for (`tx()`, `T()`,
   `txn()` in the code, and the texts kept in data: badges, quests, What's new, the names of letter sets,
   what the ear-training pairs mean) and says which lack a translation; without `--all` it lists only those.
2. **Translate.** One translator per language gets the list with, for each text, the screen it is on and
   the line of code (`briefs/translate-common.md`). The translator's file is checked by
   `scripts/translating/check-translation.mjs`: every text present, placeholders kept, no dashes.
3. **Read cold.** A reader who has not seen the translator's reasons reads every row and reports what is
   wrong, odd, or inconsistent (`briefs/read-common.md`, `briefs/read2-common.md`). The reader works on
   another model than the translator where that is possible.
4. **Apply and read again.** Findings are applied by the tools in `scripts/translating/`; a second reader
   reads only the rows that changed. What a finding shows to be a fault of the code or of the course is
   fixed there, with a test.
5. **Guard it.** `tests/translations.test.js` fails when a text has no translation;
   `tests/example-sentences.test.js` when an example of a translated pair has none;
   `tests/first-readers.test.js` and `tests/second-readers.test.js` hold the faults the readers found.

6. **Compare.** After the last round, look at every changed row beside what stood there before the round. Three of
   the ten faults the last readers found were corrections of the round before them.

Example sentences go the same way, one translator and one reader for each pair of languages
(`briefs/examples-common.md`, `briefs/examples-read-common.md`). They are translated from the course's own
sentence, never from its English translation, and are stored by that sentence in
`js/languages/examples/<reader>-<course>.js`.

## What was read, and what it found

Four readers, one for each language, in every round. "Wrong" says something else than the course.

| Round | Rows | Findings | Wrong | Reader |
| --- | --- | --- | --- | --- |
| Meanings of the entries | 11,395 | 809 | 163 | not noted down |
| Older interface texts | 955 for each language | 292 | 28 | not noted down |
| New interface texts | 1,211 for each language | 171 | 13 | Fable |
| Rows changed so far | 1,112 | 174 | 15 | Fable |
| Second forms of an entry | 1,966 | 428 | 116 | Opus, the translators' own model |
| Example sentences, twelve pairs | 11,550 | 200 | 29 | Fable nine pairs, Sonnet three (quick reads) |
| Rows changed since, topic names, late texts | 1,327 | 87 | 10 | Sonnet |

Together 2,161 findings, 374 of them wrong. The example sentences and the second half of the interface were
translated on Opus; the older tables came with pull request 7, from another assistant.

## What was decided on the way

- Arabic screens use the digits 0 to 9. An arrow between two Arabic names is written as a left arrow.
- Ukrainian addresses the learner as ти. Japanese uses です・ます in sentences and plain forms on buttons.
- A meaning is looked up by the English sense of a course word. Where one English sense serves words
  that differ (a noun in one course, a cry in another; polite here, casual there), the meaning is set
  for the one course word (`forWord` in `js/languages/meanings/<reader>.js`).
- One English word with two meanings gets two keys: `'moon ## the kind of Arabic letter, after its name'`.
- Where the course word does not say whether a man or a woman speaks, Ukrainian and Arabic give both forms with a
  slash. The Arabic note for a polite form is `(صيغة الاحترام)`. Ukrainian counts beats in `доль`, not `долей`.
- `هل` does not go with `أم`: a question that offers a choice begins with a hamza, or without a particle.
- Floors keep the number the course word teaches; brother, sister and spouse follow the course's English; the word
  on a form for uyruk, 国籍 and جنسية is citizenship in Ukrainian, while національність is milliyet in Turkish.
- Grammar lessons, the texts of Read & Listen and the notes on sounds, letters and usage stay in English
  for now, and say so in one line where they show. The hint for one letter does not (a word's page, the letter
  quiz, "How is this read?"): the line would be longer than the hint.
- `npm run direction` finds a text that is English by oversight: Latin words on the screen of a reader of Arabic,
  Ukrainian or Japanese that are not marked as English. It cannot see them for Turkish.

## The tools

The scripts in `scripts/translating/` are the ones that were used, kept as they were. Run
`node scripts/translating/apply-meanings2.mjs <repo> <code> <findings.json>` without `--apply` first: it prints what
it would change and what it sets aside. It reads the course words that share a meaning from the courses themselves;
an earlier version guessed, and turned three questions into statements. They read and write
a notes folder outside the repository (set `VERBUZO_NOTES`; by default
`~/Library/Developer/AppWork/notes/verbuzo`), where the translators' and readers' files are. Those working
files are not in the repository: their result is in `js/labels/`, `js/languages/meanings/` and
`js/languages/examples/`, and their counts are in the commit messages of pull request 22.

| Script | What it does |
| --- | --- |
| `check-translation.mjs` | checks a translator's file of interface texts |
| `fill-labels.mjs` | writes `js/labels/<code>.js` from the translators' files and the readers' corrections |
| `apply-interface.mjs`, `apply-labels-round2.mjs` | apply readers' findings to the older tables and to the language files |
| `apply-meanings.mjs`, `apply-meanings2.mjs` | apply readers' findings to the meanings, for a shared row or for one course word |
| `make-examples-input.mjs`, `check-examples.mjs`, `fill-examples.mjs` | the example sentences: what a translator gets, the check of the file, the files of the app |
| `apply-examples.mjs` | turns the readers' findings on the examples into corrections (`overrides.json` holds one's own decisions, applied last) |
| `make-late-read.mjs`, `make-fixes2.mjs`, `make-late-briefs.mjs`, `apply-late.mjs` | the last read: what nobody has seen yet, every changed row with its old and new wording, the briefs, and the findings with the decisions |
| `make-agent-fixes.mjs`, `look.mjs`, `scan-rows.mjs` | a short list of one's own corrections; what a reader sees for a course word and who shares its row; every meaning a reader sees, to search in |
| `left-english.cjs` | walks the screens as a reader of another language, with every translated text masked, and lists what is still in Latin letters |
