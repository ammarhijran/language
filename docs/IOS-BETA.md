# Verbuzo on TestFlight and the App Store

The iPhone app is `com.ammarmahdi.lisan`. Its version is the one in `package.json`, and Apple takes only a higher one than the last it has approved. 1.1.0 is live since 1 January 2027, 22:26 (UTC+3); 1.1.2 waits for review since 2 January 2027. It holds everything of 1.1.1, which went to no store. Use the existing Verbuzo record. Check the marketing version before attaching any later distribution build to a store version. Use only one upload path per build number. A pushed branch is available to developers. It becomes installable through TestFlight only after Apple processes a signed upload and enables the tester.

The builds so far. This list is the only place that names them all and the next number: add a row after each upload, and other documents point here.

| Build | Commit | Version | Sent with | What it is |
| --- | --- | --- | --- | --- |
| 1 | `0298a41f` | 1.0.0 | `upload` | TestFlight |
| 2 | `44da4a40` | 1.0.0 | `upload` | TestFlight |
| 3 | `b1793815` | 1.0.0 | `upload` | TestFlight |
| 4 | `79f7b8dd` | 1.0.0 | `upload` | TestFlight |
| 5 | `f28f22ac` | 1.0.0 | `upload` | TestFlight |
| 6 | `b711acd6` | 1.0.0 | `upload` | TestFlight |
| 7 | `63fb31c5` | 1.0.0 | `upload-store` | the first App Store build, live since 27 December 2026 |
| 8 | `574ec361` | 1.1.0 | `upload-store` | TestFlight and the App Store, live since 1 January 2027, 22:26 (UTC+3) |
| 9 | `db4d0108` | 1.1.1 | `upload` | TestFlight since 28 December 2026 |
| 10 | `53246505` | 1.1.1 | `upload` | TestFlight since 29 December 2026 |
| 11 | `6bf2d746` | 1.1.2 | `upload-store` | TestFlight since 30 December 2026, 00:08 (UTC+3); goes to no store, build 12 takes its place |
| 12 | `3073869d` | 1.1.2 | `upload-store` | TestFlight since 31 December 2026, 15:51 (UTC+3), and since 2 January 2027, 12:19 (UTC+3) with Apple for the App Store; the first that also starts on iOS 15.0 to 15.3 and can be read up to 16.1 |

**The next free number is 13.** Apple takes no more builds of a version it has approved. A build sent with `upload` cannot be submitted, so whatever goes to the App Store needs a new number and `upload-store`. Builds for internal testing (`upload`) come from `staging` since 2 January 2027, builds for the App Store (`upload-store`) from `main`. Any branch can be built and tested locally without uploading. The existing group uses automatic distribution, so a later upload may reach testers.

## On the Mac

Use a fresh checkout of the intended commit. Confirm it with `git rev-parse HEAD`. Use a current Xcode, the iPhone simulator runtime and Node 22.12+ with npm and CocoaPods. CocoaPods needs a UTF-8 shell: if `pod install` stops with "Unicode Normalization not appropriate for ASCII-8BIT", run `export LANG=en_US.UTF-8` first. The target uses the App workspace. Open Simulator and boot one iPhone. If several are running, set `SIMULATOR_UDID` to the desired booted device from `xcrun simctl list devices booted`.

From the repository root, run `scripts/ios-beta.sh launch`. This installs the prerequisites for the project, builds an unsigned simulator app, checks the bundle, installs and launches it. For a compile check only, run `scripts/ios-beta.sh simulator`. The simulator uses its own local data. Use synthetic records and avoid resetting a personal installation.

Run `npm test` separately and confirm the Swift replay ran. Use `npm run check:mobile` to compare both bundled interfaces. Inspect the app in Simulator to check the native WebView. Both wrappers disable web inspection and native logging.

## Test this build

### The five courses (since 1.1.0)

- Start with a fresh profile and the phone set to Turkish. Expect Turkish instructions and English as the suggested target. Try Arabic and check right-to-left setup. A profile with a saved pair should keep it when the phone language changes.
- Open Sync from the first screen, preview a test code and go back. Setup should still appear after reopening. Repeat and confirm a merge containing review cards. Verify the imported cards after relaunch.
- Choose Japanese under **I speak**, then English under **I want to learn** and continue. Open *water*, check for *水* and mark it learned.
- In **Languages**, change only **I speak** to Arabic. Confirm *ماء* appears, the picker runs right to left and the same English card remains learned after reopening. Swap the languages and check that the Arabic course has separate progress.
- Export a full backup of that test profile. Change the active pair, restore the backup and verify both the selected languages and the card. Older backups without a teaching language should keep the original target and review dates.
- Download an English voice on the phone. Compare *sit* with *seat*, then listen to the English clinic dialogue and take a speaking turn. Try hands-free meanings with the other language’s voice installed. Repeat offline. Some services require a network connection.
- Every control is in the language chosen under **I speak**. Walk Home, a lesson, Practice, Progress, Settings and Sync in Turkish, Ukrainian, Japanese and Arabic: no English button or message should be left, no word cut in two, and Arabic shows the digits 0 to 9.
- Grammar lessons, story translations and the notes on sounds, letters and usage remain in English and say so in one line (not the few words of a hint for one letter). When reporting a wrong or missing text, include the direction, the screen and the text.
- Someone who already uses 1.0.0 sees three new lines under "New in Verbuzo" on Home, and Sync says that both devices need the same version.

### New in 1.1.3

- Choose Ukrainian under **I speak** and the largest text, and open Sync on the narrowest phone: the grey hint in the passphrase field can be read to its end, with the button under the field. Tap the button twice: it stays where it is. In Arabic the button stands on the left of the field.
- Turn dark mode on and off in the phone's Control Centre with Verbuzo open: the clock, the network and the battery at the top can be read both times. After "Erase all data" in a dark theme on a light phone they can be read on the first page, too.
- Answer three questions of ear training and close the round with the cross: Home has counted all three, and the right ones have given their points.
- Reach the daily goal in the middle of a small quiz, such as numbers by ear: "Daily goal reached!" waits for the end of the round and does not cover the answer. Close the round instead, and it comes on the next page.
- Open numbers by ear and touch the field: the keyboard has its own colour down to its lower edge, without the violet of the start screen.
- With the phone's English keyboard, type a foreign word and a space into Search and into My words, such as *taif* or *cocuk*: the phone leaves it as it is. The field for a note of your own on a word still corrects, because notes are in your language.
- On an iPhone with iOS 17 or older: what scrolls under the top bar and the tab bar is blurred, not sharp. Nobody has seen this on a real one yet.

### New in 1.1.2

- In Review answer a word right and close the round with the cross, without "Continue". Open Review again: the word is not asked again. Do the same with a wrong answer: it is asked again.
- Answer a word wrong, leave the app for a moment and come back: "I mis-tapped - I knew this one" still stands there, and the word then counts as right.
- On a real iPhone, say a word well and close the round before "Continue": the word is not asked again. After "Not yet - try again" it is.

### New in 1.1.1

- In the iPhone's Settings open Apps > Verbuzo > Language and choose another of the five languages. Open Verbuzo: it asks once whether to follow. Say no, close the app and open it again: it does not ask a second time.
- Scroll down on Journey and choose another daily goal: the phone's list closes and stays closed, and the page stays where it was. Choose a topic on Speak and one on Already learned: there too the list stays closed.
- Read Learn in Arabic: the small marks over and under the letters are whole in every topic name and in the title of the page.
- Hold a finger on a topic, a card or a tab for a second: nothing is marked. Words and sentences of the course can still be marked and copied.

### The microphone in another language (on a real iPhone)

A simulator has no speech recognition to speak of, so this walk is for the owner's phone. It takes about ten minutes. Note the number of the step and take a screenshot wherever what you see differs.

1. Install the build and open Verbuzo. If you already learn with 1.0.0 on this phone, erase nothing: Home shows "New in Verbuzo" with three new lines at the top, and your cards are as they were.
2. Tap the language button in the top bar. Set **I speak** to Türkçe and **I want to learn** to English. The whole screen turns Turkish.
3. Open **Pratik**, then **Konuş**, and tap the microphone on the first word. iOS asks twice, for the microphone and for speech recognition, in the phone's own language: allow both.
4. Say the word and tap the microphone again to finish. Expect a score, a line that starts with "Duyulan:" and has an opening and a closing quotation mark, and praise or a hint in Turkish. No English sentence on the card.
5. Say a different word on purpose. Expect a hint in Turkish.
6. While the microphone is open, tap the speaker on the same card: the microphone closes first ("Durduruldu."), and Verbuzo does not score its own voice.
7. In the iPhone's Settings, open Verbuzo and switch the microphone off. Back in Verbuzo tap the microphone: a Turkish message says that access is off ("Mikrofon veya konuşma tanıma izni kapalı ..."). Switch it on again.
8. Turn on airplane mode and tap the microphone: either it works, or a Turkish message says that speech recognition needs a connection ("Konuşma tanıma için internet bağlantısı gerekli."). Turn airplane mode off.
9. Open **Oku ve dinle**, a speech, **Dinle ve tekrarla** and **Sesimi kaydet**. Record one line, then tap **Kaydım** to hear yourself. The button beside it, **Örnek, sonra kaydım**, plays the voice and then you.
10. In Languages set **I speak** to العربية and keep English as the course. Repeat steps 3 to 5. Expect the screen from right to left, the English word from left to right, the digits 0 to 9 in the score, and "ما سُمع: «...»" with both marks.
11. Set **I speak** to 日本語 and the course to Türkçe, and repeat steps 3 and 4 once: the heard line reads "聞き取り結果：「...」".
12. Put both languages back the way you learn. Open Progress: the number of words you have learned in each course is what it was before step 2.

### Regression checks

- Use test progress. Export a Japanese course, change to Turkish and select that file. Cancel once. Confirm on the next try and check the Japanese title, voice preview and reminder language. An export with a damaged card should say "Damaged in this file: 1 review card" before you confirm, and restore the rest.
- Interrupt an Ear training or Alphabet question before playback completes. Check that neither a key nor a tap scores it. Retry, then leave a failed question without scoring. Check visual questions with speech unavailable.
- Let a study notification arrive. On a disposable installation, erase data and verify that both scheduled and delivered study notifications disappear. Other notifications should remain. If cleanup cannot be verified, expect a warning.
- Start an exercise in each language and play both Arabic varieties. Check pronunciation and rate with iPhone voices.
- Play a word, tap Record and switch away immediately, before the permission prompt appears. Returning must leave the microphone off until you tap Record again. Repeat with a real system permission alert. A prompt that is still active should let you finish granting access.
- Start a recording and leave before granting permission. Verify that no later recording starts. Try denial and an unsupported language and confirm you can retry or continue.
- Speak in several exercises in a row, tapping the microphone off before some answers arrive. Each new attempt must hear you.
- Tap Listen or Slowly while speaking. Expect "Stopped", then the word, with no score. Repeat during a recording and confirm that no new clip is saved. If you can tap while permission is pending, grant it afterwards and verify that the abandoned attempt never starts.
- Start speaking before an automatic example plays. The example must stay silent and the attempt must continue. Double-tap the mic and verify that the page stays at the same scale. Capacitor disables pinch zoom in the iPhone app. Check pinch zoom separately on the website.
- Play a word and immediately start speaking or recording. Repeat after waiting ten seconds. Continue past two seconds and verify the input stays open until you finish. Record input start and end times. The red button alone cannot show whether iOS is receiving sound.
- On a physical iPhone, verify a transcript and score. The 25 December simulator recheck at `10f19cd` returned one transcript and Apple's "Retry" error on other attempts. Report recurring errors with their code and language. Keep audio and personal transcripts private.
- On December 25, both four-second simulator attempts kept the microphone active. Repeat on iPad and iPhone with an actual spoken answer. A simulator launch and a timer cannot establish that speech will be recognised on the phone.
- Stay silent for one attempt. Check for “I didn’t catch that” with the iPhone set to a different language.
- Tap Record myself and immediately open Control Centre. Return to the app and verify it stays idle until you tap Record again.
- During a speaking exercise, take a phone call or start Siri. The attempt ends with "Stopped", and the next one works after you return.
- Connect and disconnect Bluetooth headphones, then speak and play a word again.
- Tap several words quickly, then use Play all and hands-free listening. None of them may stall.
- Play music in another app, do a speaking exercise, and check that the music can go on afterwards.
- Set a study reminder and cancel it. Open the support and privacy pages. Relaunch offline to check saved progress.
- Test the lesson experience separately from the sample comparison. The comparison recordings do not replace device speech.

## Archive and upload

Sign into Xcode with the Apple Developer account that has access to this app. Choose the paid team for distribution and set `APPLE_TEAM_ID` locally to its ten-character identifier. Use an unused build number greater than the last one in App Store Connect. The builds used so far are listed at the top of this page. In the examples below, replace `N` with the next free number. After the upload add a row to that list and raise the number below it. This route uses the Mac's Xcode account and needs no API key in the repository.

```sh
scripts/ios-beta.sh archive N
```

The archive uses the committed files at HEAD. It excludes local edits and generated project state. Check the printed commit and the archive in `~/Library/Developer/iOSBetas/com.ammarmahdi.lisan/<version>/N/`. The command checks identity, version, resources, code signature and team. Use a new build number if any source changes. The script reserves the build directory before archiving. If the operation is interrupted, inspect the pending archive and choose a new number. Never upload an unchecked archive.

Only after checking the archive and the matching app record, run the upload with the same team, commit and build number.

```sh
scripts/ios-beta.sh upload N
```

This sends an **internal testing only** build. After processing, review any export compliance questions, then assign the build to the intended internal group in App Store Connect > TestFlight. Use the authorized tester's Apple Account in TestFlight on iPhone. Repeat the device checks above. Include the version, build, iOS version and steps with any bug report. Leave private records and credentials out.

If an upload stops midway, check App Store Connect before retrying. The script refuses a duplicate locally recorded upload. An internal-only build cannot be used for public review or external testing. Those require a separate distribution build.

## A build for the App Store

Use this only when the owner has asked for a public release. A build number can be uploaded once, so take a new one: a build already sent with `upload` cannot be sent again.

```sh
scripts/ios-beta.sh archive N
scripts/ios-beta.sh upload-store N
```

`upload-store` makes the same checks as `upload` and leaves out `testFlightInternalTestingOnly`. Nothing is submitted for review or released by it. The build also appears in TestFlight, where the existing group may receive it automatically. In App Store Connect choose it for the App Store version, whose number must match the app's. The answers for the forms are in [STORE.md](../STORE.md), section 3.4.
