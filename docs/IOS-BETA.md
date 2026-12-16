# Verbuzo on internal TestFlight

The iPhone app targets `com.ammarmahdi.lisan` version `1.0.0`. Use the existing Verbuzo record. Check the marketing version before attaching any later distribution build to a store version. Use only one upload path per build number. A pushed branch is available to developers. It becomes installable through TestFlight only after Apple processes a signed upload and enables the tester.

Internal TestFlight build 1 of 1.0.0 used revision `0298a41f`. Build 2 used `44da4a40`. The next candidate is on `parity/iphone-features`. The branch can be built and tested locally without uploading. The existing group uses automatic distribution, so a later upload may reach testers.

See [platform coverage and physical phone checks](PLATFORM-COVERAGE.md) before approving a build.

## On the Mac

Use a fresh checkout of the intended commit. Confirm it with `git rev-parse HEAD`. Use a current Xcode with iOS and watchOS platform support, the iOS simulator runtime and Node 22.12+ with npm and CocoaPods. The target uses the App workspace. Open Simulator and boot one iPhone. If several are running, set `SIMULATOR_UDID` to the desired booted device from `xcrun simctl list devices booted`.

From the repository root, run `scripts/ios-beta.sh launch`. This installs the prerequisites for the project, builds an unsigned simulator app, checks the bundle, installs and launches it. For a compile check only, run `scripts/ios-beta.sh simulator`. The simulator uses its own local data. Use synthetic records and avoid resetting a personal installation.

Run `npm run check:mobile` and `MOBILE_BROWSER=webkit npm run check:mobile` with [Playwright installed](mobile-parity.md#local-verification). These browser checks simulate native plugins. The Xcode launch installs the app but does not inspect the displayed lesson or exercise the microphone. Both wrappers disable web inspection and native logging.

### Verify microphone support before building

A normal `npm ci` runs [Verbuzo’s Swift speech patch](../scripts/patch-ios-speech.mjs) during preparation. CocoaPods and `npm run ios:open` also apply it. The beta script runs `node scripts/patch-ios-speech.mjs --verify` after the iOS sync. This read-only check confirms the reviewed microphone guard for speech recognition 7.0.1 and the deferred synthesizer for text-to-speech 8.0.2. A version or source mismatch requires review before building.

On an iPhone and iPad, use Instruments to check the first launch and the first Listen tap separately. Opening Welcome, stopping silent playback and reading the voice list should create no synthesizer. Choose a voice and check the first word, then interrupt a second word and switch apps. On return, try a fresh tap. Check the selected voice, speed, sound route, cancellation and microphone independently. The host tests cannot verify audio output.

If npm scripts were disabled, run `npx cap sync ios` with CocoaPods installed and repeat the verification before opening Xcode. Copying web assets alone skips CocoaPods. If the source check fails, restore the locked dependencies with `npm ci` or review the plugin update before building.

## iPad, Mac and Apple Watch

After a simulator build, follow the [iPad and watch launch checks](mobile-parity.md#additional-apple-simulator-checks). The helper accepts the parent `App.app` path printed by the beta script. A standalone Apple Watch launch exercises the process only.

The helper checks the identity of temporary iPad and watch simulators before boot, installation, both launches and cleanup. If the device list times out just after boot or before a relaunch, the helper repeats that read once with the same 60-second limit. It checks the UUID, name, type and runtime again before installation or relaunch. A second timeout or a changed identity stops the action. The helper never repeats a launch to replace a slow result. The Actions iPhone check also verifies its assigned simulator before each launch and cleanup. The same one-time inventory retry applies before reopening the iPhone app. If verification fails, inspect the simulator inventory on the host. Keep pre-existing or ambiguous simulators untouched. A cleanup warning leaves removal unconfirmed.

On a Debug simulator, record Welcome only when the same app process is still running at the final sample. Keep a verified late time as a failed timing check. If the app closes or the executable changes, record the process failure and try the relaunch independently. See [recorded runs](mobile-parity.md#recorded-runs) for examples.

On an opt-in Debug simulator, compare `load-request`, `navigation-policy`, `asset-request`, `document-start`, `document-end` and `load-finished` in the launch report. Compare the local asset request with the WebKit callbacks and the first observed end of loading. Subtract response start from end only if both are present. If only the end appears, record whether it precedes or follows the first page clock. The second page clock records the sample at `DOMContentLoaded`. Keep missing values blank. WebKit can omit these measurements for a custom scheme. A `blocked` result means the native web view is hidden, transparent or cannot accept input. After the splash disappears, tap each language and check that the selection changes. Then tap Continue. Only a successful Welcome check can pass the eight-second startup test. See [launch diagnostics](mobile-parity.md#additional-apple-simulator-checks).

If the Debug report includes a [poll count and maximum gap](mobile-parity.md), compare those values on fresh launch and relaunch. A count of zero means no check completed inside the sample window. An absent pair gives no timing information. Record the first real tap separately on a phone.

For a fresh iPhone or iPad launch, check the first observation of each reported phase and the time Welcome became ready. On a physical device, time a real language selection and repeat after closing the app. Repeat with saved progress. If the Apple window already waited three seconds before the document started, or the page has been loading for three seconds, expect the first screen to replace the intro immediately once ready. The **Try again** delay starts when the page installs its recovery timer. It cannot cover a stall before the document arrives.

Use the same iOS target for iPad and Apple silicon. Verify all four iPad orientations and the [window and hardware checks](PLATFORM-COVERAGE.md#ipad-mac-and-watch-checks). Confirm Mac eligibility and availability separately in App Store Connect. Xcode targeting alone cannot make a build downloadable. For paired watch tests use an iPhone and follow the [watch guide](../ios/WATCH.md).

## Test this build

- On a slow cold launch, check the gap between splash dismissal and the first web view. Include a delayed dismissal after 5.5 seconds with the first page still loading. If **Opening Verbuzo…** appears, check that it clears when the page arrives, including after a rotation. Switch away during a delay. The note should disappear. On iPad or an Apple silicon Mac, focus another window while Verbuzo remains visible, then return. The message should reappear once if the first page is still waiting for styles. Once the first page has loaded, refocusing must leave the message hidden. Time the first working language selection separately. Neither the label nor the logo counts as a usable screen.
- Tap over Continue while the intro still covers the language chooser, then check the chosen language before continuing. Repeat with a keyboard. Use Reduce Motion and a short landscape window for the [delayed input and recovery checks](PLATFORM-COVERAGE.md#opening-and-recovery).

- Test Japanese input with a software keyboard and a hardware keyboard. Enter should confirm the conversion first and submit the search only on a second press. Check that recent searches contain the completed text only.
- Start an exercise in each language and play both Arabic varieties. Check pronunciation and rate with iPhone voices.
- Play a long device voice sample. Choose a second voice before it finishes and try the microphone while it speaks. Stop a comparison just after review playback starts. Listen for only the requested audio. The interrupted comparison should never replay a private recording on its own. Confirm a fresh sample works.
- Open Practice and choose Speak while offline. The microphone should remain available on a phone with speech recognition. Reconnect, leave the app and return. Check that the microphone stays off until you tap it. Try a language different from the iPhone system language. If a language check fails, tap again without restarting. Verify the score and manual stop on the phone.
- Test [microphone recovery](PLATFORM-COVERAGE.md#microphone-recovery) with an external headset on a real device. Compare with Android.
- Start a recording and leave before granting permission. Verify that no later recording starts. Try denial and an unsupported language and confirm you can retry or continue. Interrupt recording or lock the phone before the final clip arrives. Check that the microphone turns off and the previous clip remains available. An incomplete recording must never be credited or played as a successful attempt.
- Set a study reminder and cancel it. Open the support and privacy pages. Relaunch offline to check saved progress.
- Test the lesson experience separately from the sample comparison. The comparison recordings do not replace device speech.

## Archive and upload

Sign into Xcode with the Apple Developer account that has access to this app. Choose the paid team for distribution and set `APPLE_TEAM_ID` locally to its ten-character identifier. Use an unused build number greater than the last one in App Store Connect. Builds 1 and 2 have been used. The examples below assume 3 is still free. Confirm it before archiving. This route uses the Mac's Xcode account and needs no API key in the repository.

```sh
scripts/ios-beta.sh archive 3
```

The archive uses the committed files at HEAD. It excludes local edits and generated project state. Check the printed commit and the archive in `~/Library/Developer/iOSBetas/com.ammarmahdi.lisan/1.0.0/3/`. The command checks identity, version, resources, code signature and team. Use a new build number if any source changes. The script reserves the build directory before archiving. If the operation is interrupted, inspect the pending archive and choose a new number. Never upload an unchecked archive.

Only after checking the archive and the matching app record, run the upload with the same team, commit and build number.

```sh
scripts/ios-beta.sh upload 3
```

This sends an **internal testing only** build. After processing, review any export compliance questions, then assign the build to the intended internal group in App Store Connect > TestFlight. Use the authorized tester's Apple Account in TestFlight on iPhone. Repeat the device checks above. Include the version, build, iOS version and steps with any bug report. Leave private records and credentials out.

If an upload stops midway, check App Store Connect before retrying. The script refuses a duplicate locally recorded upload. An internal-only build cannot be used for public review or external testing. Those require a separate distribution build.
