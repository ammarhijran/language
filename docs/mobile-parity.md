# Verbuzo on iPhone and Android

Both apps ship the same bundled web files. Capacitor loads them locally, including all four courses, Arabic dialect data, reading exercises, themes, fonts, Support and Privacy. Lessons and local review remain available without a connection. There is no account service in this build.

| Area | Shared behavior | Device differences |
| --- | --- | --- |
| Launch and appearance | Centred yellow V on violet, then the same introduction, themes, text sizes and motion preferences | The launch storyboard and Android system splash render the first image. System bars and display cutouts depend on the OS. |
| Navigation | Home, Learn, Practice, Phrasebook and Me, with Settings in the header | Android Back also handles dialogs and lessons. Both apps keep on-screen controls. |
| Audio | Speed per course, comparison, independent Egyptian and Standard Arabic choices, and a local fallback when available | Installed voices and speech quality differ. Android can open its voice installer directly. On iPhone, download voices from system settings. |
| Speaking | Explicit mic action, permission guidance and scoring, or an in-memory clip for comparison | iOS checks the locale, speech and mic authorization. Tap again to finish on iOS. Android can detect silence. Recognition may use the device provider's network service. |
| Phrasebook | Saved entries use newest first. Identical save times resolve by entry ID so a transfer gives both phones the same order. | Sharing destinations are supplied by the device. |
| Reminders | Local schedule for up to two weeks, tap to review, cancel in Settings | Delivery time depends on notification permissions, focus modes and battery policy. Android uses inexact alarms. |
| Progress | Local storage mirrored to Capacitor Preferences. Code or file transfer merges after preview. A full backup replaces data only after confirmation. | Each OS supplies the share sheet, destinations, cache retention and optional device backups. |

## Local verification

Run `npm run check:mobile` to build once, package both phone interfaces and compare them locally. Set `PARITY_SHOTS` to a directory for the Android and iPhone screenshots. The check uses synthetic profiles and does not sign or upload an app.

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The browser tests use Playwright and Chromium by default. As with `npm run smoke`, use an existing installation or install locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.

For a second rendering check, run `npx playwright install webkit` followed by `MOBILE_BROWSER=webkit npm run check:mobile`. To reuse the bundles from the first check, run `MOBILE_BROWSER=webkit node scripts/mobile-parity.cjs`. Set `SMOKE_WEBKIT` only if you need to specify a compatible Playwright WebKit executable. Chromium uses browser offline mode. WebKit blocks intercepted local files in that mode, so the WebKit check simulates `navigator.onLine` and connectivity events across reloads. Both checks serve only bundled files and reject external requests. Test airplane mode separately on a phone.

- `npm test` checks course data, matching launch artwork, permission races, late recognition results, stop timeouts, transfer compatibility, storage failures, CSV handling, export cleanup and reminder actions.
- [Reminder tests](../tests/reminder-update.test.js) simulate partial schedules, delayed or failed lookups, interrupted cancellation and repeated settings changes. Both apps check the scheduled reminders before replacing a working plan. A scheduling acknowledgement alone cannot confirm that a phone has registered every reminder.
- `npm run parity` builds the web app, syncs the Android project and copies the iOS bundle. It checks each built file against both copies and checks the plugin lists. The test uses different saved phrases in isolated browser contexts at 430 by 932 and 412 by 915 so a two-way merge must preserve both words. Capacitor and microphone calls are simulated.
- A separate startup check simulates an interrupted erase with a locked WebView or Preferences copy. A stale lesson must stay hidden until retry completes the erase. A lesson header check simulates XL text, 120 XP, a combo of 12 and a 13 / 15 count at five window sizes. Verify actual iPad window controls and VoiceOver on a device.
- The tablet and pointer checks resize the same iOS page between 320 and 1366 CSS pixels with touch input and between 320 and 1440 with a desktop pointer. They check all five navigation targets, Japanese text composition, spacing for reading controls and whether a search draft survives resizing and a watch shortcut. Escape must leave Settings open while the app is hidden, unfocused or paused. After returning, one fresh Escape closes Settings and restores focus. An unsupported course language must leave the microphone closed without a permission prompt. Repeat these checks with an iPad keyboard and on an Apple silicon Mac to verify native behavior.
- The device-size checks compare route labels, tab targets, palette and horizontal fit. They change theme and language, reload offline with a network voice selected, exercise both Arabic voice controls, interrupt recording and scoring, check notification denial and cancellation, merge encrypted codes in both directions, reload an iPhone profile after a simulated WebView quota error and retry an erase after simulated native storage failure.
- After the merge, both apps use the same test clock, records and 390 by 844 viewport. The script compares 15 pairs of PNGs byte for byte, including the saved phrase list, full-screen Show mode, Arabic audio, offline audio, display settings, reminders, all four setup steps after erase and all five tabs. The Chromium test launches with `--disable-partial-raster` to avoid inconsistent repaints on Learn and offline audio. Both engines still require exact matches. A mismatch fails the run and identifies the screen. This compares the two packaged apps using one browser engine. Native font rendering, safe areas and permission sheets still need phone checks.
- Use `PARITY_SHOTS=/tmp/verbuzo-screens npm run parity` to retain the pairs as `ios-<screen>.png` and `android-<screen>.png`. The original-size captures are in `devices/`. Set `SMOKE_CHROMIUM` to use an installed Chromium executable.
- `npm run smoke` walks the website in all four languages. `node scripts/voice-smoke.cjs` checks the separate [voice comparison clips](voices.md).

## Device checks

Use a test profile with synthetic progress on each phone. Use the [iOS beta guide](IOS-BETA.md) for the Mac build. Record the app version, build, OS and steps if a check fails. Keep personal recordings, exported files and passphrases private.

1. Launch after installation in light and dark modes. Check the launch mark, safe areas and navigation in both orientations. At 1000 CSS pixels wide and 520 high or larger, expect a side menu. Resize an iPad window and check the top controls against the [iPad test steps](IOS-BETA.md#test-this-build). Enable Reduce Motion, try extra-large text, then check persistent theme and readable status icons after relaunch.
2. Download a voice, set a speed and try normal and slow playback in each course. Check both Arabic varieties, speaker and headphones. Try a lesson and Read & Listen in airplane mode.
3. Open Practice > Speak. Deny microphone access, then grant it in system settings. Tap Next during listening. Repeat with Record myself, switch apps, lock the screen, or interrupt with a call. Verify that the mic indicator goes out, an interrupted clip never plays, and a fresh attempt works. Repeat in a long reading exercise. Try switching apps during permission approval and starting a fresh attempt immediately afterward. Native start events carry no session ID. Verbuzo stops an unexpected start while idle and leaves a newly requested session alone. Verify this timing on each device.
4. Enable a reminder and change the time twice. On Android, confirm that enabling study reminders does not ask for special exact-alarm access. Restart the phone and check for one reminder at the last chosen time, allowing for operating system delays. Tap it to open Review, then turn reminders off and check for fresh notifications the next day. Previously delivered notifications can remain in the notification center.
5. Save a different word on each device. Exchange encrypted codes both ways. Verify both words and each device's own settings survive a restart. Share a backup through the system sheet, try cancellation, then import only into a disposable profile. Check that an erased test profile has no reminders or saved progress.

## Recovery and transfer limits

On Android and iOS, a pending erase marker in either store takes priority over saved lessons. If a read fails before Verbuzo can rule out an erase, the startup screen offers **Try again**. A missing `value` in a Preferences reply is a failed read. An explicit `null` means there is no native copy. With no erase pending, valid WebView progress takes priority and the native mirror can recover a missing or damaged copy.

Run `node --test tests/store.test.js tests/wordlist.test.js` to exercise interrupted deletion and failed reads. The mobile check also runs the two marker scenarios against simulated Android and iOS bridges. To reproduce them separately, place a deletion marker in one store and sample lessons in the other. Block access to the marker, restart and check that neither setup nor lessons open. Restore access and retry. The pending erase must finish. Swap the stores and repeat. Then repeat without a marker and check that the saved lessons return.

Verbuzo checks pending reminder IDs, messages, review routes and scheduled time markers through the local notification plugin. Android reports its stored schedules. Actual delivery still depends on the phone. If a change fails, earlier reminders may remain active. Check notification access and choose **Refresh reminders** in Settings. The app retries cleanup on the next launch. Switching reminders off requests cancellation even when the pending list is unreadable.

Android routes codes above 128 Ki characters through **Save as file**. This keeps large text out of Android clipboard and share transactions. Smaller codes retain the direct text controls.

If the WebView runs out of storage, a confirmed sync merge on either phone can use Capacitor Preferences. Verbuzo reads the merged copy back and removes the outdated WebView snapshot before reporting success. A concurrent edit cancels the merge. If the device cannot verify recovery, export a backup before leaving the app. A full backup restore still needs enough WebView space to replace the existing profile. Browser sync also requires local storage.

In the mobile comparison, save a sync file, deny cleanup of its private directory, then allow cleanup and deny removal of the Preferences copy. Each failure must leave the retry screen available. Permit the final attempt and check that the older cache file, the private directory and the saved word are all gone. Missing files count as removed. A missing bridge or denied cache listing needs a retry.

If neither copy accepts a marker, the next launch may have no record of the request. Keep the app open until deletion succeeds. For an actual erase, first close tabs running older versions. They may lack the browser protections below.

### Website with two tabs

Run `MOBILE_BROWSER=chromium node scripts/web-erase.cjs` and repeat with `MOBILE_BROWSER=webkit`. These Playwright checks use a disposable origin and the real browser storage events. One tab erases a profile. The other tries to save as it leaves. Both should finish with no Verbuzo storage keys. The unit tests also force a save before event delivery and attempt a restore after a new profile has replaced the erased one.

On a mobile browser, repeat with one tab suspended, then resume it. Verify the previous profile stays gone after reloading both tabs. This still needs device testing. The check cannot make simultaneous writes in different tabs atomic, and tabs running older code need to be closed.

A confirmed erase blocks further progress writes, waits for outstanding native writes and replaces stored progress with an erase marker before removal. A failed removal prompts for a retry. Reopening the app resumes a marked erase before loading lessons. If the OS denies all storage access, clear the app or site data in device settings. Externally saved files and operating system backups remain under the learner's control.

The iOS workflow builds the unsigned app and its watch companion on a disposable Mac. It checks launch and relaunch on an iPhone 14 Pro Max and runs separate iPad and Apple Watch checks. Look for both successful launches per target in the job log. A missing runtime leaves that target untested. Launch checks can catch an early crash. They cannot verify the rendered screen, permissions, speech quality, paired delivery or release signing. Use the [device input checklist](IOS-BETA.md#on-the-mac) on hardware.
