# Second reading of Verbuzo's translations: what every reader needs

Verbuzo is a language learning app. Its next version shows the interface and every word's meaning in the
learner's own language (Turkish, Ukrainian, Japanese or Arabic). You read ONE language (your own brief names
it) the way a careful native teacher reads a textbook before it is printed, and you write down what is wrong.
You change nothing in the app. You report to the Verbuzo agent through one file. You do not talk to the owner.

There are two kinds of reading job. Your own brief says which one is yours.

## Job C: the new interface texts (a first, cold reading)

Read `~/Library/Developer/AppWork/notes/verbuzo/labels-<code>.json`: rows `{ en, now, where }`. `en` is the
English text, `now` its translation, `where` says which screen it is on and often shows the line of code
(the code is under `~/Library/Developer/AppWork/language/js/`: read it when a text is unclear). Some rows have
`by`: those few were translated by the agent and not by the translator, read them with extra care.
In `en`, anything after " ## " is a note for you about which of two meanings is meant; it is never shown.
`{0}`, `{1}` are values the app puts in (a number, a word, a language name).
These texts were written by one translator and nobody has checked them. Read every row.

The older interface texts are in `~/Library/Developer/AppWork/notes/verbuzo/glossary-now.json`
(rows `{ en, tr, uk, ja, ar, at }`). They are settled: do not review them, but use them. The same thing must
have the same name in both files (Review, Practice, the phrasebook, a streak, a lesson, My words).

Report a row when:
- the meaning is wrong, or something is added or left out;
- it is not how a native speaker would say it in an app (stiff, translated word for word, wrong register);
- a term differs from the glossary's word for the same thing, or two different things share one word where
  a learner would mix them up;
- the form of address changes (the app speaks to one person, informally: Turkish "sen", Ukrainian "ти",
  Japanese です・ます for sentences and plain forms for buttons, Arabic masculine singular);
- a placeholder is missing, doubled, or sits where the sentence breaks for some values (a number that needs
  another form of the noun, a language name that needs a case ending);
- a text that explains a rule of a language (Turkish vowel harmony, Ukrainian я ю є, Japanese は and へ,
  Arabic sun and moon letters) says something untrue or unclear about that language;
- punctuation or spelling is wrong, or an em dash or en dash appears; Arabic: an arrow between two Arabic
  names must be ← and digits must be 0-9;
- it is far longer than the English and sits on a button, a tab or a title.

## Job D: the rows that were changed after the first reading (a check of each change)

Read `~/Library/Developer/AppWork/notes/verbuzo/fixes-<code>.json`: rows
`{ kind, en, words, only, was, now, why, at }`. A first reader found a fault in `was` and proposed `now`
with the reason `why`; `now` is in the app. `kind` is "interface" (a button, hint or message; `at` is its
file and line) or "meaning" (the meaning shown for course words: `en` is the English sense, `words` lists the
course words that show it as "course: word", and `only` says whether `now` serves all of them or one word).
Read every row and judge `now` on its own, as a learner will see it. You are not bound by the first reader.

Report a row when:
- `now` is wrong, or wrong for one of the words listed (say which);
- `now` is worse than `was`;
- `now` is right but clumsy, or breaks with the rows around it (capital letter, full stop, a note in
  brackets written differently from the others, form of address);
- for a meaning: gender, number, politeness or part of speech does not fit the course word; you may open
  `~/Library/Developer/AppWork/notes/verbuzo/meanings-<code>.tsv` to see the rows around it as they were.

## What you write (one file, nothing else anywhere)

`~/Library/Developer/AppWork/notes/verbuzo/<the file your brief names>`: a JSON list. One entry per finding:

    { "en": the English text or sense, exactly as in the file you read,
      "now": the translation as it is,
      "better": what it should be (a full replacement, ready to paste),
      "why": one plain sentence,
      "weight": "wrong" (a learner is misled) | "odd" (understandable, not natural) | "style" (consistency) }

For Job D add `"kind"` and, when the fix depends on the word, `"for": "course: word"`.
Do not list rows that are fine. Do not rewrite for taste: if two native teachers would both accept it, leave it.
At the end add ONE entry `{ "summary": ... }` with: how many rows you read, how many findings of each weight,
and the three patterns you saw most often.

Rules: plain hyphens only, no em dash or en dash in anything you write. Scratch files go only in the work
folder your brief names: nowhere else, not in the shared scratchpad, not in another helper's folder, and run
no script that is not yours. No builds, no tests, no simulators, no git, no installs. Your last message
names the file and gives the counts. Nothing else.
