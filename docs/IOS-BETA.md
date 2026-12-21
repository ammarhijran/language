# Verbuzo on internal TestFlight

This review branch embeds the [Apple Watch companion](../ios/WATCH.md). Install the iOS and watchOS platforms in Xcode. Register and provision the companion separately before any signed distribution. Review the Practice shortcut in the privacy disclosures. An iPhone, iPad or Mac can still study without a watch.

The iPhone app targets `com.ammarmahdi.lisan` version `1.0.0`. Use the existing Verbuzo record. Check the marketing version before attaching any later distribution build to a store version. Use only one upload path per build number. A pushed branch is available to developers. It becomes installable through TestFlight only after Apple processes a signed upload and enables the tester.

Internal TestFlight build 1 of 1.0.0 used revision `0298a41f` and build 2 used `44da4a40`. Later candidates come from `main`. The iPad window adjustments in `b2044b6` and the startup recovery checks below need a newer build. The branch can be built and tested locally without uploading. The existing group uses automatic distribution, so a later upload may reach testers.

## On the Mac

Run `npm ci` after switching branches. This installs the reviewed speech changes.
The beta script also verifies them after CocoaPods runs. For a manual build use
`node scripts/patch-ios-speech.mjs --verify` after `npx cap sync ios`. If the check
fails, retry in a clean checkout with its lockfile. Review any dependency upgrade
before building with it.

On a real device, deny each of speech and microphone access, then allow both and
try again. Test a missing input and disconnect a Bluetooth headset during practice.
Check for a stopped microphone when leaving the app or taking a call. A normal
stop closes the microphone immediately and allows up to two seconds for the final
transcript. Try another word immediately. Check that a late callback cannot end
the new attempt. Listen to the sample voices separately to assess their quality.

Use a fresh checkout of the intended commit. Confirm it with `git rev-parse HEAD`. Use Xcode 26 or later with watchOS support, the iOS simulator runtime and Node 22.12+ with npm and CocoaPods. The target uses the App workspace. Open Simulator and boot one iPhone or iPad. If several are running, set `SIMULATOR_UDID` to the desired booted device from `xcrun simctl list devices booted`.

From the repository root, run `scripts/ios-beta.sh launch`. This installs the prerequisites for the project, builds an unsigned simulator app, checks the bundle, installs and launches it. For a compile check only, run `scripts/ios-beta.sh simulator`. The simulator uses its own local data. Use synthetic records and avoid resetting a personal installation.

Use `npm run check:mobile` to compare both bundled interfaces. The simulator adds a real WebKit check. Both wrappers disable web inspection and native logging.

## Test this build

- On iPadOS 26 or later, compare full screen with a narrow resizable window. Check the header, setup Back, lesson close, Settings title and Show mode counter against the three window buttons. Try all orientations and check pointer access to the menu bar. Full screen and iPhone should have no extra left gap.
- Choose extra-large text and start a lesson with both XP and a combo showing. Narrow the window and expand it again. The progress meter must stay visible, the close button reachable and the count on one line. The chips or the count may move to another row. Check the reading order with VoiceOver.
- With sample progress, relaunch offline and then test an interrupted erase on a disposable installation. Use the [storage fault checks](mobile-parity.md#recovery-and-transfer-limits) for startup failures.

- Start an exercise in each language and play both Arabic varieties. Check pronunciation and rate with iPhone voices.
- Start a recording and leave before granting permission. Verify that no later recording starts. Try denial and an unsupported language and confirm you can retry or continue.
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
