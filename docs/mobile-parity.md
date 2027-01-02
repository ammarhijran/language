# Verbuzo on iPhone and Android

Both apps ship the same bundled web files. Capacitor loads them locally, including all five courses, Arabic dialect data, reading exercises, themes, fonts, Support and Privacy. Lessons and local review remain available without a connection. There is no account service in this build.

| Area | Shared behavior | Device differences |
| --- | --- | --- |
| Launch and appearance | Centred yellow V on violet, then the same introduction, themes, text sizes and motion preferences | The launch storyboard and Android system splash render the first image. System bars and display cutouts depend on the OS. |
| Navigation | Home, Learn, Practice, Phrasebook and Me, with Settings in the header | Android Back also handles dialogs and lessons. Both apps keep on-screen controls. From 1000 px wide and 520 px tall the tabs become a side menu, and a resizable iPad window keeps the headers clear of its window controls. |
| Languages | Setup, Languages and Settings offer 20 directions among English, Turkish, Ukrainian, Japanese and Arabic. Each target keeps its own progress. | The iPhone app declares the five languages to iOS (the App Store lists them, iOS asks for the microphone in them). The Arabic picker uses right-to-left layout. Grammar lessons, the texts' own translations and the notes on sounds, letters and usage are still in English on both phones, and say so. |
| Typing | The same fields, with keys for the letters of the course. The five tabs step aside while the keyboard is open | An iPhone enlarges the page when a field with small letters is tapped; `keepPageSize()` in `js/boot.js` stops that. Android enlarges nothing by itself. |
| Lists | The phone's own list opens on a touch, and the page stays where it is after the choice | An iPhone also opens a list that a script gives the focus to. `focusAgain()` in `js/ui.js` gives it to the field around the list instead. |
| Line breaks | The same texts and the same letters | Safari breaks lines in other places than Chrome, most of all in Japanese. 13,524 single words and short labels were looked at on an iPhone on 28 December 2026; the two that broke only there are repaired. |
| Questions | Before something is deleted, replaced or reset the app asks in its own words, with both buttons in the learner's language | None since the version with five courses. The two apps' own box has English buttons. |
| Audio | Speed per course, comparison, independent Egyptian and Standard Arabic choices, and a local fallback when available | Installed voices and speech quality differ. Android can open its voice installer directly. On iPhone, download voices from system settings. The page of the Android app is never told that the connection is gone (`navigator.onLine` stays true there), so a voice that needs the internet says so when it is touched, and not before. |
| Rounds | An answer counts once, as soon as its verdict is shown, also when the round is left or the phone ends the app. A wrong tap waits for "Continue" or for leaving, so that a slip can still be taken back | Android's Back leaves a review and a practice round at once, as the cross does on both. A lesson asks first. |
| Speaking | Explicit mic action, permission guidance and scoring, or an in-memory clip for comparison | iOS checks the locale, speech and mic authorization. Tap again to finish on iOS. Android can detect silence. Recognition may use the device provider's network service. |
| Phrasebook | Saved entries use newest first. Identical save times resolve by entry ID so a transfer gives both phones the same order. | Sharing destinations are supplied by the device. |
| Reminders | Local schedule for up to two weeks, tap to review, cancel in Settings | Delivery time depends on notification permissions, focus modes and battery policy. Android uses inexact alarms. |
| Progress | Local storage mirrored to Capacitor Preferences. Code or file transfer merges after preview. A full backup replaces data only after confirmation. | Each OS supplies the share sheet, destinations, cache retention and optional device backups. |

## The five courses

The English course adds 344 entries in 27 topics, 16 grammar lessons and nine readings. Course meanings are bundled for offline use. English audio uses the device speech service. A full backup saves the active pair and every target’s progress. A sync code merges by target while leaving both language settings local.

The checks below record earlier builds. Repeat the [local verification](#local-verification) and [device checks](#device-checks) on the revision selected for release. Internal TestFlight build 5 (`f28f22a`) followed build 4 on 25 December. Both predate the five courses, and so did 1.0.0, the first version in the stores (iPhone build 7, Android build 515). The first builds with them are those of 1.1.0, sent to the stores on 28 December (iPhone build 8, Android build 694). Pull request 22 brought them: besides the courses it translates the whole interface into Turkish, Ukrainian, Japanese and Arabic, the same web files on both platforms.

At `2bcb538`, 166 focused Node tests passed. Chromium at 390 by 844 verified first launch in Turkish, Ukrainian, Japanese, Arabic and English. On each profile, reloading Sync and backing out of a code preview left setup pending. Confirming the password-free transfer preserved the imported card after reopening. The Settings button and panel title matched the selected teaching language. Native Back and speech recognition still need device checks.

## Verification record for `afe3a68`

| Check | Evidence |
| --- | --- |
| Unit tests | All 732 passed, including the Swift replay against simulated audio. |
| Packaged screens | The iOS and Android bundles matched on 15 screen pairs in Chromium and again on 15 pairs in WebKit. Each comparison used one engine for both bundles. |
| WebKit walkthrough | All 1,566 screens passed across the four courses. Turkish covered 417 screens. Ukrainian, Japanese and Arabic covered 383 each. |
| Narrow Arabic layout | During concurrent checks, one 320 px XL run timed out waiting for the missing-word exercise. With the same code and settings, all 383 screens passed in isolation. The cause remains unconfirmed. |
| Hosted checks | CI, the Android app workflow and the [iOS simulator job](https://github.com/ammarhijran/language/actions/runs/51796413181) passed on `afe3a68`. |
| Android | Local checks on `8ec4bd9` used the same app files and passed debug assembly, unit tests, release manifest and resource processing, APK signature verification and ZIP integrity checks. |
| Apple devices | The initial report on `8b7450e` was withdrawn after a follow-up simulator check found an early microphone shutdown. |

### iPhone audio follow-up

The simulator at `10f19cd` confirmed the playback and double-tap changes. It also showed that input could close about two seconds after a spoken word while the mic button stayed red. The merge with `06f371c` releases the iOS speech engine before starting recognition or recording. All 206 focused checks passed, including the Swift replay with simulated audio. Those checks used simulated audio. Repeat the Mac run, input timing checks and real iPhone recognition on the next candidate.

At `ec57f91`, leaving during voice release cancels the attempt before any microphone request. All 735 unit tests passed, including the Swift replay. Chromium and WebKit each matched all 15 Android and iPhone screen pairs. The browser checks use simulated speech and native services. See the [iOS beta checklist](IOS-BETA.md) for permissions, physical audio and device testing.

## Local verification

Run `npm run check:mobile` to build once, package both phone interfaces and compare them locally. Set `PARITY_SHOTS` to a directory for the Android and iPhone screenshots. The check uses synthetic profiles and does not sign or upload an app.

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The browser tests use Playwright and Chromium by default. As with `npm run smoke`, use an existing installation or install locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.

For a second rendering check, run `npx playwright install webkit` followed by `MOBILE_BROWSER=webkit npm run check:mobile`. To reuse the bundles from the first check, run `MOBILE_BROWSER=webkit node scripts/mobile-parity.cjs`. Set `SMOKE_WEBKIT` only if you need to specify a compatible Playwright WebKit executable. Both checks answer `navigator.onLine` themselves, because Chromium 148 reports online again after an offline reload. Chromium's network is really cut and sends its own event. WebKit blocks intercepted local files in that mode, so its check sends the connectivity events by hand and keeps the network. Both checks serve only bundled files and reject external requests. Test airplane mode separately on a phone.

- `npm test` checks course data, matching launch artwork, permission races, late recognition results, stop timeouts, transfer compatibility, storage failures, CSV handling, export cleanup and reminder actions.
- [Reminder tests](../tests/reminder-update.test.js) simulate partial schedules, delayed or failed lookups, interrupted cancellation and repeated settings changes. Both apps check the scheduled reminders before replacing a working plan. A scheduling acknowledgement alone cannot confirm that a phone has registered every reminder.
- `npm run parity` builds the web app, syncs the Android project and copies the iOS bundle. It checks each built file against both copies and checks the plugin lists. The test uses different saved phrases in isolated browser contexts at 430 by 932 and 412 by 915 so a two-way merge must preserve both words. Capacitor and microphone calls are simulated.
- The device-size checks compare route labels, tab targets, palette and horizontal fit. They change theme and language, reload offline with a network voice selected, exercise both Arabic voice controls, interrupt recording and scoring, check notification denial and cancellation, merge encrypted codes in both directions, reload an iPhone profile after a simulated WebView quota error and retry an erase after simulated native storage failure. They also block each progress store in turn during an interrupted erase, fit the lesson header at five window sizes with extra-large text and press Android Back while the app is paused. A key pressed while either app is covered, hidden or paused must leave Settings open.
- After the merge, both apps use the same test clock, records and 390 by 844 viewport. The script compares 15 pairs of PNGs byte for byte, including the saved phrase list, full-screen Show mode, Arabic audio, offline audio, display settings, reminders, all four setup steps after erase and all five tabs. A mismatch fails the run and identifies the screen. This compares the two packaged apps using one browser engine. Native font rendering, safe areas and permission sheets still need phone checks.
- Use `PARITY_SHOTS=/tmp/verbuzo-screens npm run parity` to retain the pairs as `ios-<screen>.png` and `android-<screen>.png`. The original-size captures are in `devices/`. Set `SMOKE_CHROMIUM` to use an installed Chromium executable.
- `bash scripts/checks.sh` runs unit tests, both smoke sizes, language pairs, package parity, random navigation and word layout. It prints a unique log directory under `CHECK_LOGS` or the temporary directory. Check the exit status and each failed log. To isolate the narrow Arabic case, run `SMOKE_WIDTH=320 SMOKE_TEXT=xl npm run smoke -- ar` on the same revision.
- `node scripts/language-pairs.cjs` walks all 20 directions on one test profile at 320 px with extra-large text. It checks the spelling and meaning of *water*, the selector direction and the saved card for each target after changes. Repeat with `MOBILE_BROWSER=webkit node scripts/language-pairs.cjs`. This is a sample of each direction. Native speakers still need to review translations.
- `npm run smoke` walks the website in all five languages. Use `MOBILE_BROWSER=webkit npm run smoke` for a separate WebKit pass. `node scripts/voice-smoke.cjs` checks the [voice comparison clips](voices.md).

## Device checks

Use a test profile with synthetic progress on each phone. Use the [iOS beta guide](IOS-BETA.md) for the Mac build. Record the app version, build, OS and steps if a check fails. Keep personal recordings, exported files and passphrases private.

1. Launch after installation in light and dark modes. Check the launch mark, safe areas and bottom tabs in both orientations. Enable Reduce Motion, try extra-large text, then check persistent theme and readable status icons after relaunch.
2. In setup, choose English as the target and Japanese for meanings. Learn *water*, switch the meanings to Arabic and check the card stays learned. Swap and verify a separate Arabic course. Restore a test backup to check both selections. Download a voice, set a speed and try normal and slow playback in each course. Check both Arabic varieties, speaker and headphones. Try a lesson and Read & Listen in airplane mode.
3. Open Practice > Speak. Deny microphone access, then grant it in system settings. Tap Next during listening. Repeat with Record myself, switch apps, lock the screen, or interrupt with a call. Verify that the mic indicator goes out, an interrupted clip never plays, and a fresh attempt works. Repeat in a long reading exercise. Try switching apps during permission approval and starting a fresh attempt immediately afterward. Native start events carry no session ID. Verbuzo stops an unexpected start while idle and leaves a newly requested session alone. Verify this timing on each device. Tap Listen during recording and check that the attempt ends before playback. In the reverse order, the mic should silence the word. An automatic example must leave the mic running.
4. Enable a reminder and change the time twice. On Android, confirm that enabling study reminders does not ask for special exact-alarm access. Restart the phone and check for one reminder at the last chosen time, allowing for operating system delays. Tap it to open Review, then turn reminders off and check for fresh notifications the next day. Previously delivered notifications can remain in the notification center.
5. Save a different word on each device. Exchange encrypted codes both ways. Verify both words and each device's own settings survive a restart. Share a backup through the system sheet, try cancellation, then import only into a disposable profile. Erase the test profile. Confirm that both pending and delivered study reminders disappear along with saved progress. Other notifications should remain. If the device cannot confirm cleanup, look for a warning.

## Recovery and transfer limits

Verbuzo checks pending reminder IDs, messages, review routes and scheduled time markers through the local notification plugin. Android reports its stored schedules. Actual delivery still depends on the phone. If a change fails, earlier reminders may remain active. Check notification access and choose **Refresh reminders** in Settings. The app retries cleanup on the next launch. Switching reminders off requests cancellation even when the pending list is unreadable.

Android routes codes above 128 Ki characters through **Save as file**. This keeps large text out of Android clipboard and share transactions. Smaller codes retain the direct text controls.

If the WebView runs out of storage, a confirmed sync merge on either phone can use Capacitor Preferences. Verbuzo reads the merged copy back and removes the outdated WebView snapshot before reporting success. A concurrent edit cancels the merge. If the device cannot verify recovery, export a backup before leaving the app. A full backup restore still needs enough WebView space to replace the existing profile. Browser sync also requires local storage.

A confirmed erase blocks further progress writes, waits for outstanding native writes and replaces stored progress with an erase marker before removal. A failed removal prompts for a retry. Reopening the app resumes a marked erase before loading lessons. If the OS denies all storage access, clear the app or site data in device settings. Externally saved files and operating system backups remain under the learner's control.

The iOS workflow has been switched off on GitHub since 25 December 2026, because Macs were often not available there. `scripts/ios-beta.sh launch` on a Mac takes its place. When it is on, the workflow builds an unsigned simulator app on a disposable GitHub-hosted Mac. It installs the app on a fresh iPhone 14 Pro Max simulator, launches it twice and checks that the process is still running eight seconds after each launch. This can catch an early crash. It cannot verify the rendered screen, permissions, speech quality or release signing.
