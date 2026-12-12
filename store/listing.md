# Store listing: Verbuzo

Copy each field into App Store Connect / Google Play Console. The character counts are shown against each store's limit.

> The app now teaches four languages, so this text was rewritten from the Turkish-only version. The **app name** is “Verbuzo” (the owner’s choice on 29 November 2026, checked free as .com, .app and .io and with no app, site or service of that name; it replaced “Four Tongues”, which had replaced “Lisan”). The package ID stays `com.ammarmahdi.lisan`. The screenshots and the feature graphic in `store/` show the current design and all four languages (regenerate them with `node scripts/store-screenshots.cjs`).
>
> **Decided:** the store description says the lessons were written and checked with AI help and have not been reviewed by native speakers yet (its last section), as the app does in Settings → About the lessons.

## App name (App Store & Google Play)
_22 / 30 characters_

```
Verbuzo: Speak & Learn
```

## Subtitle (App Store)
_29 / 30 characters_

```
Words, phrases, pronunciation
```

## Short description (Google Play)
_80 / 80 characters_

```
Learn Turkish, Ukrainian, Japanese or Arabic: words, phrases and how to say them
```

## Promotional text (App Store, editable any time)
_161 / 170 characters_

```
Everyday words, phrases and real spoken language in Turkish, Ukrainian, Japanese and Arabic, with pronunciation help for every word. No account required. No ads.
```

## Keywords (App Store, comma-separated, no spaces)
_94 / 100 characters_

```
turkish,ukrainian,japanese,arabic,learn,vocabulary,pronunciation,phrases,flashcards,speak,kana
```

## Full description (App Store & Google Play)
_3032 / 4000 characters_

```
Learn Turkish, Ukrainian, Japanese or Arabic: the words people really use, and how to say them properly.

Verbuzo teaches everyday language one small step at a time, and helps you pronounce every word with confidence.

WORDS AND PHRASES THAT STICK
• 1,180 to 1,480 everyday words and phrases per language in 77 to 87 topics, chosen by how often people use them
• Short lessons with audio, example sentences and usage notes
• Spaced repetition brings each word back right before you'd forget it
• Exercises grow with you: listening, reading, multiple choice, typing, speaking, words in context and building sentences

HOW PEOPLE REALLY TALK
• Polite and everyday forms side by side: what the textbook says, and what people actually say
• Slang and casual speech, clearly labelled
• Arabic: Modern Standard Arabic next to everyday Egyptian
• A phrasebook for 31 situations with favourites and a big-text mode to show your phone to someone
• Trip essentials: the 40 phrases to learn first, as a crash course before you travel

READ, LISTEN AND SPEAK
• 27 graded dialogues, stories and speeches per language with line-by-line audio, translations and tap-a-word meanings
• Proverbs people really use, and classic tongue twisters to train your pronunciation
• Practise speeches by repeating, shadowing and recording yourself; role-play dialogues
• Fill-the-gaps exercises for every text
• Paste your own text or speech and rehearse it with the same tools
• Hands-free listening rounds for walking, cooking or commuting
• Dictation and numbers by ear
• 16 grammar lessons per language, from first sentences to everyday speech, each with a quick quiz

PRONUNCIATION YOU CAN SEE
• Every word split into syllables with the stress marked, IPA and an easy "say it like" guide
• Kana and rōmaji for Japanese; full vowel marks and transliteration for Arabic, and you can hide them when you are ready to read the script
• Say a word and get an instant score that shows which letters to work on
• Alphabet and kana charts, sound guides and ear training
• A sound drill for each language: tricky letters (Turkish), word stress (Ukrainian, Arabic), beats (Japanese)
• Compare your phone's voices and pick the most natural one

MADE TO FIT YOU
• Add your own words and phrases and learn them like the course’s
• Write your own note on any word. It shows up after each answer
• Light and dark themes, your own colour and background, and larger text if you want it
• Ukrainian and Arabic: phrases in the form a woman or a man says
• Daily goal, streaks, weekly challenges and achievements
• An optional daily reminder that tells you what is waiting
• Sync between your devices with a code: no account, no server

PRIVATE BY DESIGN
No ads or tracking. Learn without an account. Progress stays on your device by default. Export a file at any time.

HOW THE LESSONS WERE MADE
The words, phrases, grammar lessons and texts were written and checked with AI assistance, and have not yet been reviewed by native speakers. If you spot a mistake, please tell us.
```

Before shipping a build that enables optional accounts, follow the account sync checklist in [STORE.md](../STORE.md). Update the description and provide separate sign-in, MFA and deletion instructions for reviewers via the store's secure review fields.

## App Review notes (App Store Connect → App Review Information)
_898 / 4000 characters_

```
No sign-in is required for any lessons, practice, backups or sync codes. Choose one of the four languages on the first screen. You can switch later from the top bar.

To try pronunciation scoring: Practice tab → Speak, or open any word and tap the microphone; allow microphone and speech recognition access, and say the word shown. On iPhone, tap the microphone again when finished. Audio uses the device's text-to-speech voice for the chosen language; if none is installed the app explains how to add one (iOS: Settings → Accessibility → Spoken Content → Voices).

The optional daily reminder (the Settings gear at the top → Daily reminder) is a local notification scheduled on the device; notification permission is requested only when the user switches it on.

All learning content ships inside the app and works offline; speech recognition may need a network connection depending on the device.
```

## Other listing fields

| Field | Value |
| --- | --- |
| Category | **Education** (both stores). App Store secondary category: Reference |
| Price | Free, no in-app purchases |
| Age rating | App Store: **4+** · Google Play (IARC questionnaire): **Everyone**: no violence, mature content, gambling, user-generated content, chat or location sharing |
| Contains ads | No |
| Privacy policy URL | `https://ammarhijran.github.io/language/privacy.html` (GitHub Pages is on; see STORE.md) |
| Support URL | `https://github.com/ammarhijran/language` or your own site |
| Copyright (App Store) | `2026 <your name or company>` |
