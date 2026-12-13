# Verbuzo on iPhone and Android

Both apps ship the same bundled web files. Capacitor loads them locally, including all four courses, Arabic dialect data, reading exercises, themes, fonts, Support and Privacy. Lessons and local review remain available without a connection. There is no account service in this build.

| Area | Shared behavior | Device differences |
| --- | --- | --- |
| Launch and appearance | Centred yellow V on violet, then the same introduction, themes, text sizes and motion preferences | The launch storyboard and Android system splash render the first image. System bars and display cutouts depend on the OS. |
| Navigation | Home, Learn, Practice, Phrasebook and Me, with Settings in the header | Android Back also handles dialogs and lessons. Both apps keep on-screen controls. |
| Audio | Speed per course, comparison, independent Egyptian and Standard Arabic choices, and a local fallback when available | Installed voices and speech quality differ. Android can open its voice installer directly. On iPhone, download voices from system settings. |
| Speaking | Explicit mic action, permission guidance and scoring, or an in-memory clip for comparison | iOS checks the locale, speech and mic authorization. Tap again to finish on iOS. Android can detect silence. Recognition may use the device provider's network service. |
| Reminders | Local schedule for up to two weeks, tap to review, cancel in Settings | Delivery time depends on notification permissions, focus modes and battery policy. Android uses inexact alarms. |
| Progress | Local storage mirrored to Capacitor Preferences. Code or file transfer merges after preview. A full backup replaces data only after confirmation. | Each OS supplies the share sheet, destinations, cache retention and optional device backups. |

## Local verification

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The browser tests also need Playwright and its Chromium runtime. As with `npm run smoke`, use an existing installation or install locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.

- `npm test` checks course data, matching launch artwork, permission races, late recognition results, stop timeouts, transfer compatibility, storage failures, CSV handling, export cleanup and reminder actions.
- `npm run parity` builds the web app, syncs the Android project and copies the iOS bundle. It checks each built file against both copies and checks the plugin lists. Set `PARITY_SHOTS` to an output directory to keep paired screenshots. The test uses synthetic data in isolated Chromium contexts at 430 by 932 and 412 by 915. Capacitor and microphone calls are simulated. Requests outside the fixture origin fail the run.
- The paired run compares route labels, tab targets, palette and horizontal fit. It changes theme and language, reloads offline with a network voice selected, exercises both Arabic voice controls, interrupts recording and scoring, checks notification denial and cancellation, merges an encrypted code in both directions, reloads an iPhone profile after a simulated WebView quota error and retries an erase after simulated native storage failure.
- `npm run smoke` walks the website in all four languages. `node scripts/voice-smoke.cjs` checks the separate [voice comparison clips](voices.md).

## Device checks

Use a test profile with synthetic progress on each phone. Use the [iOS beta guide](IOS-BETA.md) for the Mac build. Record the app version, build, OS and steps if a check fails. Keep personal recordings, exported files and passphrases private.

1. Launch after installation in light and dark modes. Check the launch mark, safe areas and bottom tabs in both orientations. Enable Reduce Motion, try extra-large text, then check persistent theme and readable status icons after relaunch.
2. Download a voice, set a speed and try normal and slow playback in each course. Check both Arabic varieties, speaker and headphones. Try a lesson and Read & Listen in airplane mode.
3. Open Practice > Speak. Deny microphone access, then grant it in system settings. Tap Next during listening. Repeat with Record myself, switch apps, lock the screen, or interrupt with a call. Verify that the mic indicator goes out, an interrupted clip never plays, and a fresh attempt works. Repeat in a long reading exercise. Try switching apps during permission approval and starting a fresh attempt immediately afterward. Native start events carry no session ID. Verbuzo stops an unexpected start while idle and leaves a newly requested session alone. Verify this timing on each device.
4. Enable a reminder, change the time, verify a delivered notification opens Review, then turn reminders off. Check delivery after a restart.
5. Save a different word on each device. Exchange encrypted codes both ways. Verify both words and each device's own settings survive a restart. Share a backup through the system sheet, try cancellation, then import only into a disposable profile. Check that an erased test profile has no reminders or saved progress.

## Recovery and transfer limits

Android routes codes above 128 Ki characters through **Save as file**. This keeps large text out of Android clipboard and share transactions. Smaller codes retain the direct text controls.

If the WebView runs out of storage, a confirmed sync merge on either phone can use Capacitor Preferences. Verbuzo reads the merged copy back and removes the outdated WebView snapshot before reporting success. A concurrent edit cancels the merge. If the device cannot verify recovery, export a backup before leaving the app. A full backup restore still needs enough WebView space to replace the existing profile. Browser sync also requires local storage.

A confirmed erase blocks further progress writes, waits for outstanding native writes and replaces stored progress with an erase marker before removal. A failed removal prompts for a retry. Reopening the app resumes a marked erase before loading lessons. If the OS denies all storage access, clear the app or site data in device settings. Externally saved files and operating system backups remain under the learner's control.
