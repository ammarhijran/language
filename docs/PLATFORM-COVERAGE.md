# Verbuzo on Android and iPhone

This review covers `parity/iphone-features`. Internal iPhone build 2 came from `44da4a40`. That upload predates the new course-language check, recording cleanup and native feedback. The checks below apply to a **new build** from this branch.

**Microphone interruptions.** On a fresh iPhone installation, grant speech and microphone access at the system prompt and return to practice. Then open Control Center during scoring, recording and playback of a private recording. Verify each stops, no late score is applied and no recording restarts on return. A real permission dialog can take as long as needed. After a grant the app waits up to two seconds to regain focus. Repeat on Android with the system overlay and test denial and retry on both phones.

[Both packages](../scripts/build-web.js) contain the same four courses, five tabs, reading, speaking practice, phrasebook, progress, settings and offline content. No course or tab has an iPhone exclusion. The [Android registrations](../android/app/capacitor.build.gradle) and [iOS Podfile](../ios/App/Podfile) list the same ten plugins. The differences below come from platform services and feature checks.

| Feature and source | Android | iPhone, iPad and Apple silicon Mac |
| --- | --- | --- |
| [Device support](../android/variables.gradle) and [launch](../ios/App/App/Info.plist) | Android 7 or later, API 24 minimum and 36 target. The microphone is optional. | iOS 15 or later, arm64. The [Xcode target](../ios/App/App.xcodeproj/project.pbxproj) includes iPhone and iPad. The iPhone configuration allows portrait and landscape. The iPad configuration allows all four orientations and resizable windows. The iOS target also opts into Designed for iPad on Apple silicon. |
| [Appearance](../capacitor.config.json) and [navigation](../js/native.js) | SplashScreen, App and built-in SystemBars. WebView versions before 140 keep the system icon style. Hardware Back dismisses overlays or navigates through lessons. | SplashScreen, App and SystemBars. The page manages display insets. Use the visible Back and Close controls. |
| [Playback](../js/speech.js) | TextToSpeech can open the system voice installer. Android voices show their identifying codes where available. | TextToSpeech uses the playback audio category. Settings > Audio distinguishes Compact, Enhanced and Premium downloads when their identifiers reveal the tier. |
| [Practice and scoring](../js/components.js) | Verbuzo checks the speech service at launch and on return. Speaking controls update in place when the service changes. Android can detect silence. Losing app focus stops capture. | Each mic tap checks the requested language before asking for speech and microphone access. An unresponsive language check times out after three seconds. Tap again to finish speaking. Backgrounding stops capture. |
| [Record myself](../js/speech.js) | Both phones need WebView microphone access and MediaRecorder. The comparison clip stays in memory. | The recorder is hidden if those APIs are missing. Scoring uses a separate service. Interrupting a clip should discard it. |
| [Exercise feedback](../js/exercises.js), [rewards](../js/celebrate.js) and [hands-free listening](../js/views/handsfree.js) | Keep the original 35 ms wrong-answer and 30 ms celebration pulses. Haptics supplies a fallback when the browser API is absent. KeepAwake keeps the display on during playback. | Haptics supplies one light impact when supported. Both phones suppress cues with Animations Off or Reduce Motion. Both release KeepAwake when listening stops. |
| [Study reminders](../js/reminders.js) | LocalNotifications requests permission on Android 13 and later. Alarms are inexact. | LocalNotifications requests notification permission. Focus can delay alerts. Both phones plan up to 14 days and open Review on a reminder tap. |
| [Saved progress](../js/store.js) and [transfer](../js/views/sync.js) | Both use local storage and a Preferences mirror, with Filesystem and Share for exports. Android limits long sync codes to file transfer above 131,072 characters. | The system share sheet includes Files. A sync code merges progress. A confirmed full backup restore replaces it. Device voice settings stay local during sync. |

## Privacy and remaining differences

- A replacement tap or microphone request cancels pending native speech, even if Android drops its callback or iOS reports success late. Repeat the [sample interruption check](IOS-BETA.md#test-this-build) before relying on automatic comparison playback.
- [Settings > Audio](voices.md) offers installation help even with one voice installed. Both platforms check the requested voice before a preview and refuse stale playback indexes. The lesson sample keeps local recovery. Automatic prefers installed voices and may use an online provider, especially for a missing dialect. Online voices send spoken text to their provider. Voice labels come from the OS. The separate offline review clips stay outside both apps.
- The [Android manifest](../android/app/src/main/AndroidManifest.xml) declares internet, audio recording, audio settings and vibration. Notifications add wake, reboot and posting permissions. The iOS usage descriptions cover microphone and speech. Scoring can send speech to the system provider. No device login or account sync is included.
- The [Apple privacy manifest](../ios/App/App/PrivacyInfo.xcprivacy) declares tracking off and lists UserDefaults and file timestamps. Device backups can contain progress. The [transfer code](../js/sync.js) uses encryption only with a passphrase. Treat unprotected codes, JSON and CSV as readable. Erase cannot remove files copied elsewhere.
- The [website update prompt](../js/boot.js) does not run in the native apps. Updates require a new store build. Browser-only speech, recording and transfer fallbacks cannot guarantee the same device behavior.

## Microphone recovery

During pronunciation scoring, Android’s `Audio recording error` and the iOS plugin’s `audio-capture` error both end the attempt and show “Microphone unavailable.” On iOS the [Swift guard](../scripts/patch-ios-speech.mjs) checks input availability, sample rates and channel counts before attaching a microphone tap. Only an unsupported language can trigger an automatic dialect retry.

On Android, iPhone, iPad and an Apple silicon Mac, try **Practice > Speak** with a headset. Disconnect it as you tap the mic. If the system switches to a working built-in microphone, repeat with an unavailable input where possible. On capture failure, check that the app stays open, the mic indicator clears and no score or automatic retry follows. Try a typed exercise. Restore the input, return to Speak and tap the mic again. Confirm the next attempt can score without restarting the app. Test permission denial separately.

## Private comparison playback

In Read, test Listen and repeat, Role-play and Record the speech with a disposable take. Ask for scoring while the model speaks, pause between lines or lock the phone. A failed, interrupted or unconfirmed model must leave the recording silent. Mine should remain available for deliberate playback. Check that a new voice stops a clip already playing and an uninterrupted comparison still plays the model followed by the recording. These checks concern playback order. Check voice quality by listening on each phone.

## iPad, Mac and watch checks

The iOS target declares one resizable scene to avoid competing microphone sessions or simultaneous edits to the same progress. Test iPad multitasking alongside a different app. The same layout applies to wide Android tablets. The following checks require native devices.

- Open a disposable profile on iPad mini, a standard or Air model and a large Pro. Rotate through all orientations. Move between a narrow split, full screen and a resizable window while searching, using the reader and editing Settings. Check large text, VoiceOver, the software keyboard and a hardware keyboard. The side navigation should move below the content when the window is narrow or short. The active tab and draft search should survive.
- On an Apple silicon Mac, test the iOS app as Designed for iPad. Resize the window while reading. Use the trackpad to open Settings, Tab through the panel and press Escape to restore focus. Try a system share sheet for a disposable export. Cancel and reopen before sharing. Compare with the iPad popover in landscape. The Capacitor Share plugin anchors the popover to the presenting view.
- Deny speech and microphone permissions independently. Try a missing recognition language. Listening, typed answers and navigation should stay usable. Try a disconnected microphone and headphones. Check that switching away stops any private recording and that returning requires a new tap. OS speech availability, recording support and haptic hardware vary.
- Use the [watch companion](../ios/WATCH.md) with an iPhone. Check the offline cards with the phone unavailable. Open Practice with the phone unlocked, foregrounded and idle on Home. It should display the menu only. Confirm a request leaves an active lesson, playback, microphone use, a modal dialog, locked phone or unfinished setup untouched. No later action should fire on returning to the app.

## Physical checks before release

Use an iPhone 14 and a 14 Pro Max or newer iPhone with a Dynamic Island. Compare with Android using synthetic data. Record the build, OS, course and first failing step.

1. Rotate through all five tabs. Check the top cutout, the bottom gesture area, large text, VoiceOver and light and dark themes. Repeat after reopening offline.
2. Test all four courses and both Arabic voices. In Settings > Audio, compare a compact voice with an enhanced download where available. Verify Automatic updates on return and a saved choice survives. Compare the Standard Arabic sample with number practice. If two Egyptian voices are installed, select the second for Standard Arabic and check that Egyptian Automatic still plays its own suggestion. Remove one voice and check that comparison never substitutes another. Test silent mode, headphones, offline playback and reconnection. Check that hands-free playback keeps the screen on and restores normal dimming on exit.
3. Start offline with the phone language different from the course. Reconnect and open Speak. Deny speech and microphone separately, then allow in Settings. Interrupt scoring and recording with a lock or call. Confirm the mic indicator clears and a fresh attempt succeeds. On Android, also try [returning after a change of speech service](mobile-parity.md#android-speech-service).
4. Try a wrong answer and a reward. Check for one light impact on a supported iPhone with system haptics enabled, then repeat with Reduce Motion and Animations Off. Check Android for duplicate pulses.
5. Deny, enable, open and cancel reminders. Export an encrypted code in each direction. Confirm progress and local voice choices after restarting. Test full restore and erase only with a disposable profile.

[Automated comparisons](mobile-parity.md) exercise simulated bridges and matching bundles. Verify actual hardware, OS prompts and sound quality separately.
