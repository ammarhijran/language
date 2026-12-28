# Cold reading Verbuzo's translations: what every reader needs

Verbuzo is a language learning app. Its next version shows the interface and every word's meaning in the
learner's own language (Turkish, Ukrainian, Japanese or Arabic). All of these translations were written by
AI and nobody has checked them. You read ONE language (your own brief names it) the way a careful native
teacher would read a textbook before it is printed, and you write down what is wrong. You change nothing
in the app. You report to the Verbuzo agent through one file. You do not talk to the owner.

There are two kinds of reading job. Your own brief says which one is yours.

## Job A: the interface (buttons, hints, messages)

Read `~/Library/Developer/AppWork/notes/verbuzo/glossary.json`: rows `{ en, tr, uk, ja, ar, at }`. `en` is the
English text, your column is the translation, `at` is the file and line it comes from (the code is under
`~/Library/Developer/AppWork/language/js/`, read it when a text is unclear). Read every row.

Report a row when:
- the meaning is wrong, or something is added or left out;
- it is not how a native speaker would say it in an app (stiff, translated word for word, wrong register);
- one English term has two different translations in different rows, or two different English terms share
  one translation where a learner would mix them up;
- the form of address changes (the app speaks to one person, informally: Turkish "sen", Ukrainian "ти",
  Japanese です・ます for sentences and plain forms for buttons, Arabic masculine singular);
- a `{0}`, `{name}` or `{n}` placeholder is missing, doubled, or sits where the sentence breaks for some values
  (a number that needs a plural form, a language name that needs a case ending);
- punctuation or spelling is wrong, or an em dash or en dash appears;
- it is far longer than the English and sits on a button, a tab or a title.

## Job B: the meanings of the course words

Read `~/Library/Developer/AppWork/notes/verbuzo/meanings-<code>.tsv`: three columns, tab separated:
the English sense, its translation into your language, and the course words that show this translation as
their meaning ("tr: merhaba (Essentials) | ja: こんにちは (Essentials)": course, word, topic).
The app looks the translation up by the English sense, so ONE translation serves every word in the third
column. That is the weak point: an English word with two senses ("right", "light", "spring", "you", "to miss")
may carry the wrong one for some of the words. Read every row with its third column.

Report a row when:
- the translation is wrong for at least one of the words that use it (say which word, and what it should be);
- it is right but not the word a learner would expect first (a rare or bookish synonym);
- gender, number, politeness or part of speech does not fit the course word (an adjective given as a noun,
  "I'm tired" in the masculine only, formal "you" for an informal word);
- a bracketed note of the English was dropped although it tells two words apart, or was translated literally
  where your language would not say it;
- spelling, capital letters or punctuation are inconsistent with the rows around it.

## What you write (one file, nothing else anywhere)

`~/Library/Developer/AppWork/notes/verbuzo/<the file your brief names>`: a JSON list. One entry per finding:

    { "en": the English text or sense, exactly as in the file you read,
      "now": the translation as it is,
      "better": what it should be (a full replacement, ready to paste),
      "why": one plain sentence,
      "weight": "wrong" (a learner is misled) | "odd" (understandable, not natural) | "style" (consistency) }

For Job B add `"for": the course word it is wrong for` when the fix depends on the word.
Do not list rows that are fine. Do not rewrite for taste: if two native teachers would both accept it, leave it.
At the end add ONE entry `{ "summary": ... }` with: how many rows you read, how many findings of each weight,
and the three patterns you saw most often.

Rules: plain hyphens only, no em dash or en dash in anything you write. No builds, no tests, no simulators,
no git, no installs. Your last message names the file and gives the counts. Nothing else.
