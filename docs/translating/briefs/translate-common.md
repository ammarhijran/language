# Translating Verbuzo's interface: what every translator needs

Verbuzo is a language learning app (iPhone, Android, web). Until now its whole interface was English.
The next version lets a person whose language is Turkish, Ukrainian, Japanese or Arabic learn any of the
other languages, so every button, hint and message must read naturally in the learner's own language.
You translate one batch of interface texts into ONE language (your own brief names it). You report to the
Verbuzo agent through the files below. You do not talk to the owner.

## What you get (read only, change nothing in these folders)

- The texts to translate: `~/Library/Developer/AppWork/notes/verbuzo/keys-1.json`. A list of
  `{ "key": English text, "where": the screen or what it is, "code": the line of code that shows it }`.
- What is already translated, for the same terms and the same tone:
  `~/Library/Developer/AppWork/notes/verbuzo/glossary.json`, rows `{ en, tr, uk, ja, ar, at }`. Read your
  column of ALL of it before you start. A word that is already there (Home, Learn, Practice, Phrasebook, Me,
  Settings, Progress, Review, My words, streak, badge, sync code, backup ...) keeps that translation.
- The app's code, if a text is unclear: `~/Library/Developer/AppWork/language/js/` (the `code` line tells you
  the file). Read it, do not edit it. Do not run builds, tests or simulators.

## What you write (exactly two files, nothing else anywhere)

1. `~/Library/Developer/AppWork/notes/verbuzo/<code>-1.json`: one JSON object, `{ "English key": "translation", ... }`,
   with EVERY key of keys-1.json, spelled exactly as given (same spaces, same quotes “ ” ’, same emoji).
   UTF-8, no comments. Check at the end that it parses and that no key is missing or extra.
2. `~/Library/Developer/AppWork/notes/verbuzo/<code>-1-notes.md`: the texts you were unsure about, each with the
   key, what you chose and why, and any term of the existing glossary that you think is wrong (do not change it
   yourself: say so here).

## Rules

1. `{0}`, `{1}`, `{2}` are filled in by the app. Keep every one, exactly once each. You may move them. Never
   translate or drop them. What goes in is in the `code` line: a number, a word of the course, a date, or a name.
2. A number goes in as digits. Write the sentence so it is right for 1, 2, 5 and 21 without a plural ending
   that would be wrong: prefer a count after a colon or in brackets, as the glossary does
   ("Повторити слова ({0})", "راجع الكلمات ({0})", "{0}語を復習"). Where English has two keys for one and many
   ("{0} day left" / "{0} days left") give both a form that is safe for any number.
3. A language name goes in as the plain name from the glossary (Türkçe, Турецька, トルコ語, التركية). Write the
   sentence so the name needs no case ending or article ("Мова: {0}", "{0} dersi" would need thought: check it
   reads right with every one of the five names).
4. Keep what a key starts and ends with when it is part of a layout: a leading " - " (the text continues a bold
   lead on the same line), a trailing ":" (a value follows), a leading emoji, "…", "✓", "·". A key that starts
   with a small letter continues a line ("goal met", "of {0}", "on the device with the progress you want to
   copy."): translate it so it reads right after the lead that the `code` line shows.
5. Plain hyphens only. No em dash and no en dash anywhere. Japanese uses its own full-width punctuation
   (。、：「」) and "-" where a dash is unavoidable.
6. Names stay as they are: Verbuzo, XP, AirDrop, Nearby Share, iCloud Drive, Google Drive, Chrome, Edge, Safari,
   Android, LISAN1. Course examples inside a key stay too (っ, ん, きゃ, しゅ, ちょ, "not").
7. A path such as "Settings → Sync between devices" uses the glossary's names for those screens, with the same arrow.
8. Tone: friendly and plain, speaking to one person, the way the glossary already does.
   - Turkish: "sen" (Kelimeyi yaz, Hedefini belirle).
   - Ukrainian: "ти" for everything. The glossary mixes ти and ви: follow ти, and list each ви line you notice in
     your notes file.
   - Japanese: です・ます for sentences, the plain form or a noun for buttons and titles, 〜しよう for encouragement.
   - Arabic: Modern Standard Arabic, addressed to one person in the masculine singular as the glossary does,
     without vowel marks except a shadda where the glossary writes one. Western digits come from the app.
9. Short where the place is small. Tab and button labels: as short as the glossary's. Badge names sit under a
   medal in a narrow column: aim for 20 characters or fewer (12 in Japanese), playful but clear. Level titles: one or two words.
10. Translate the meaning, not the words. A message about something that went wrong must say what to do next,
    as the English does. Do not add information and do not leave any out. If the English is ambiguous, read the
    code line, decide, and note it in your notes file.
11. The same English key always gets one translation. Different keys that share a term ("sync code",
    "passphrase", "daily goal", "streak", "badge", "challenge", "quest", "round", "session") use one word for it.

## When you are done

Your last message is for the Verbuzo agent: the two file paths, how many keys you translated, and the three
texts you are least sure of. Nothing else.
