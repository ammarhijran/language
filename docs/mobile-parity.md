# Verbuzo on iPhone and Android

Both apps ship the same bundled web files. Capacitor loads them locally, including all four courses, Arabic dialect data, reading exercises, themes, fonts, Support and Privacy. Lessons and local review remain available without a connection. There is no account service in this build.

| Area | Shared behavior | Device differences |
| --- | --- | --- |
| Launch and appearance | Centred yellow V on violet, then the same introduction, themes, text sizes and motion preferences | The launch storyboard and Android system splash render the first image. System bars and display cutouts depend on the OS. |
| Navigation | Home, Learn, Practice, Phrasebook and Me, with Settings in the header | Android Back also handles dialogs and lessons. Both apps keep on-screen controls. |
| Audio | Speed per course, comparison, independent Egyptian and Standard Arabic choices, and a local fallback when available | Installed voices and speech quality differ. Android can open its voice installer directly. On iPhone, download voices from system settings. |
| Speaking | Explicit mic action, permission guidance and scoring, or an in-memory clip for comparison | On each mic tap iOS checks the course language, then speech and mic authorization. An unavailable phone language at startup no longer disables Speak. A failed language check or a three-second timeout lets you retry without activating the mic. Tap again to finish on iOS. Android can detect silence. Recognition may use the device provider's network service. |
| Phrasebook | Saved entries use newest first. Identical save times resolve by entry ID so a transfer gives both phones the same order. | Sharing destinations are supplied by the device. |
| Reminders | Local schedule for up to two weeks, tap to review, cancel in Settings | Delivery time depends on notification permissions, focus modes and battery policy. Android uses inexact alarms. |
| Progress | Local storage mirrored to Capacitor Preferences. Code or file transfer merges after preview. A full backup replaces data only after confirmation. | Each OS supplies the share sheet, destinations, cache retention and optional device backups. |

## Local verification

Run `npm run check:mobile` to build once, package both phone interfaces and compare them locally. Set `PARITY_SHOTS` to a directory for the Android and iPhone screenshots. The check uses synthetic profiles and does not sign or upload an app.

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The browser tests use Playwright and Chromium by default. As with `npm run smoke`, use an existing installation or install locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.

For a second rendering check, run `npx playwright install webkit` followed by `MOBILE_BROWSER=webkit npm run check:mobile`. To reuse the bundles from the first check, run `MOBILE_BROWSER=webkit node scripts/mobile-parity.cjs`. Set `SMOKE_WEBKIT` only if you need to specify a compatible Playwright WebKit executable. Chromium uses browser offline mode. WebKit blocks intercepted local files in that mode, so the WebKit check simulates `navigator.onLine` and connectivity events across reloads. Both checks serve only bundled files and reject external requests. Test airplane mode separately on a phone.

- `npm test` checks course data, matching launch artwork, offline voice choices, failed and delayed voice lookups, exact previews, permission races, late recognition results, stop timeouts, transfer compatibility, storage failures, CSV handling, export cleanup and reminder actions.
- The [scoring tests](../tests/scoring.test.js) exercise all four courses with a simulated iOS 15 to 16.3 restriction on regular expressions. The [file tests](../tests/wordlist.test.js) cover erasing during a delayed export and restoring while a share sheet is open. Both use simulated failures and need device checks.
- `npm run parity` builds the web app, syncs the Android project and copies the iOS bundle. It checks each built file against both copies and checks the plugin lists. The test uses different saved phrases in isolated browser contexts at 430 by 932 and 412 by 915 so a two-way merge must preserve both words. Capacitor and microphone calls are simulated.
- The simulated iPhone reports unavailable speech for its default language but supports the course languages. Speak must stay usable after an offline launch and reconnect. The device-size checks compare route labels, tab targets, palette and horizontal fit. They change theme and language, reload offline with a network voice selected, exercise both Arabic voice controls, interrupt recording and scoring, check notification denial and cancellation, merge encrypted codes in both directions, reload an iPhone profile after a simulated WebView quota error and retry an erase after simulated native storage failure.
- After the merge, both apps use the same test clock, records and 390 by 844 viewport. The script compares 15 pairs of PNGs byte for byte, including the saved phrase list, full-screen Show mode, Arabic audio, offline audio, display settings, reminders, all four setup steps after erase and all five tabs. A mismatch fails the run and identifies the screen. This compares the two packaged apps using one browser engine. Native font rendering, safe areas and permission sheets still need phone checks.
- Chromium repaints full tiles so earlier tabs do not affect antialiasing on card borders. The check still compares each complete PNG byte for byte. Use `PARITY_SHOTS=/tmp/verbuzo-screens npm run parity` to retain the pairs as `ios-<screen>.png` and `android-<screen>.png`. The original-size captures are in `devices/`. Set `SMOKE_CHROMIUM` to use an installed Chromium executable.
- The packaged test also opens the Japanese and Arabic neighbour stories at 320 by 780 with Extra large text. Both the first and last glossary buttons must accept a tap, open the word sheet and allow dismissal without scrolling sideways. On an iPhone, try this at the largest comfortable text size with VoiceOver and in landscape.
- `npm run smoke` walks the website in all four languages. Repeat with `SMOKE_TEXT=xl SMOKE_WIDTH=320 npm run smoke` to exercise wrapping and the reader on a narrow display. `node scripts/voice-smoke.cjs` checks the separate [voice comparison clips](voices.md).

## Device checks

Use a test profile with synthetic progress on each phone. Use the [iOS beta guide](IOS-BETA.md) for the Mac build. Record the app version, build, OS and steps if a check fails. Keep personal recordings, exported files and passphrases private.

1. Launch after installation in light and dark modes. Check the launch mark, safe areas and bottom tabs in both orientations. Enable Reduce Motion, try extra-large text, then check persistent theme and readable status icons after relaunch.
2. Download a voice, set a speed and try normal and slow playback in each course. Check both Arabic varieties, speaker and headphones. Try a lesson and Read & Listen in airplane mode.
3. Open Practice > Speak. Deny microphone access, then grant it in system settings. Tap Next during listening. Repeat with Record myself, switch apps, lock the screen, or interrupt with a call. Verify that the mic indicator goes out, an interrupted clip never plays, and a fresh attempt works. Repeat in a long reading exercise. Try switching apps during permission approval and starting a fresh attempt immediately afterward. Native start events carry no session ID. Verbuzo stops an unexpected start while idle and leaves a newly requested session alone. Verify this timing on each device.
4. Enable a reminder, change the time, verify a delivered notification opens Review, then turn reminders off. Check delivery after a restart.
5. Save a different word on each device. Exchange encrypted codes both ways. Verify both words and each device's own settings survive a restart. Share a backup through the system sheet, try cancellation, then import only into a disposable profile. Check that an erased test profile has no reminders or saved progress.

## Recovery and transfer limits

Android routes codes above 128 Ki characters through **Save as file**. This keeps large text out of Android clipboard and share transactions. Smaller codes retain the direct text controls.

On both phones, Verbuzo writes ordinary progress to Preferences in order. If the WebView cannot save, Verbuzo verifies the native copy before removing an outdated WebView snapshot. A later save or pause retries failed writes. Course and speaker changes reload the pack only after a successful save. At startup a readable WebView profile takes priority. If it is absent or damaged and Preferences cannot be reached, **Try again** checks storage before onboarding opens. A force quit can interrupt a pending save. If both copies are damaged, restore a separate backup.

If the WebView runs out of storage, a confirmed sync merge on either phone can use Capacitor Preferences. Verbuzo reads the merged copy back and removes the outdated WebView snapshot before reporting success. A concurrent edit cancels the merge. If the device cannot verify recovery, export a backup before leaving the app. A full backup restore still needs enough WebView space to replace the existing profile. Browser sync also requires local storage.

A confirmed erase blocks further progress writes, waits for outstanding native writes and replaces stored progress with an erase marker before removal. A failed removal prompts for a retry. Reopening the app resumes a marked erase before loading lessons. If the OS denies all storage access, clear the app or site data in device settings. Externally saved files and operating system backups remain under the learner's control.

Starting an erase cancels pending file exports immediately. If writing an export to the app cache takes more than ten seconds after cleanup starts, retry the erase when the phone responds. A restore, sync merge or language reset cancels pending exports of the earlier progress. Verbuzo cannot withdraw a file already given to another app.

The iOS workflow builds an unsigned simulator app on a disposable GitHub-hosted Mac. It installs the app on a fresh iPhone 14 Pro Max simulator, launches it twice and checks that the process is still running eight seconds after each launch. Booting iOS, installing the app and checking both launches have separate limits of 12, 5 and 6 minutes. A timeout leaves the corresponding check unverified. The artifact requires all three steps to pass. This can catch an early crash. It cannot verify the rendered screen, permissions, speech quality or release signing.
