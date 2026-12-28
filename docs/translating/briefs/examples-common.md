# Translating Verbuzo's example sentences: what every translator needs

Verbuzo is a language learning app. Each course word comes with an example sentence in the course language.
A learner who reads Turkish, Ukrainian, Japanese or Arabic must see what that sentence means in their own
language. You translate the example sentences of ONE course into ONE reader's language: your own brief
names both. You report to the Verbuzo agent through two files. You do not talk to the owner.

## What you get

`~/Library/Developer/AppWork/notes/verbuzo/examples/in-<reader>-<course>.json`: rows
`{ tr, en, word, meaning, topic, register }`.

- `tr`: the sentence in the course language. THIS is what you translate.
- `en`: its English translation. A help only: English does not show whether "you" is polite or familiar,
  or who is speaking. The course sentence does.
- `word`: the course word that the sentence illustrates. `meaning`: the meaning of that word as the learner
  sees it in the app, in your language.
- `topic`: the topic the word belongs to. `register`, when present: polite, casual, slang, formal.

## How to translate

1. Say what the course sentence says, the way a native speaker of your language would say it in that
   situation. Not word for word, and not from the English.
2. Keep the form of address of the course sentence: Turkish sen or siz, Ukrainian ти or ви, Japanese plain
   form or です・ます, Arabic to a man, to a woman or to several people. A polite sentence stays polite, a
   casual one casual, slang stays colloquial but not vulgar.
3. Use the given `meaning` of the word in your sentence where it fits, in the form your grammar needs, so
   that the learner recognises the word. If the sentence needs another word, use the natural one.
4. When your language must show who is speaking or who is spoken to and the course sentence does not decide
   it, Ukrainian and Arabic write both forms with a slash, as the app does elsewhere
   ("Я втомився / втомилася."). Do not pick one silently. When the course sentence decides it (Arabic أَنْتِ,
   a feminine ending), follow it.
5. Names of people stay the names they are, written in your script the usual way. Places take your
   language's own name. Money, units and times stay as they are. Digits are 0-9.
6. A question stays a question, an exclamation an exclamation. One sentence in, one sentence out: no notes,
   no alternatives in brackets, no explanations.
7. Write your language as it is written: Ukrainian «» and the apostrophe ’; Japanese 。、「」 and no spaces
   between words; Arabic ؟ and ، and no vowel marks (a shadda or a tanween only where people usually write
   it); Turkish as usual. NO em dash and NO en dash anywhere: use a comma, a colon, or a plain hyphen with
   a space on each side.
8. If a course sentence looks wrong to you (a typo, an odd sentence, an English translation that says
   something else), translate what the course sentence most plausibly means and list it in your notes.

## What you write

1. `~/Library/Developer/AppWork/notes/verbuzo/examples/<reader>-<course>.json`: ONE JSON object. Every `tr`
   text, copied exactly, is a key; your translation is its value. All sentences of your file, none left out:

       { "Merhaba, nasılsın?": "Привіт, як справи?", "…": "…" }

2. `~/Library/Developer/AppWork/notes/verbuzo/examples/<reader>-<course>-notes.md`, short: what you were
   unsure about (with the sentence), course sentences that look wrong, and choices you made for the whole
   file (how you wrote names, how you handled a register).

Scratch files go only in the work folder your brief names. Write nowhere else: not in the shared scratchpad,
not in another helper's folder.

## Before you finish

Run `node ~/Library/Developer/AppWork/verbuzo-tools/check-examples.mjs <reader> <course>` and fix every line
that starts with "fix:". Read the "look:" lines: each marks a place where a mistake is likely (a question on
one side only, numbers that differ, Latin letters left in, the same translation for two sentences). Correct
what is wrong and leave what is right.

Rules: no builds, no tests, no simulators, no git, no installs, and run no script that is not yours or named
here. Your last message names your two files and gives the checker's last line. Nothing else.
