# Publishing Verbuzo to Google Play and the App Store

This review branch contains store assets and a candidate for a new internal build. The existing internal builds predate these changes. Recheck the signed archive, app record and disclosures before any new distribution. See [TestFlight on a Mac](docs/IOS-BETA.md) and the checks below before distribution.

| Prepared | Where |
| --- | --- |
| Listing text (name, subtitle, descriptions, keywords, review notes) with character counts | [`store/listing.md`](store/listing.md) |
| Screenshots: iPhone 6.9″ (1290×2796) | `store/screenshots/ios-iphone-6.9/` |
| Screenshots: iPad 13″ (2064×2752) | `store/screenshots/ios-ipad-13/` |
| Screenshots: Android phone (1080×1920) | `store/screenshots/android-phone/` |
| Screenshots: Android 7″ tablet (1200×1920) | `store/screenshots/android-tablet-7/` |
| Screenshots: Android 10″ tablet (1600×2560) | `store/screenshots/android-tablet-10/` |
| Google Play icon 512×512 and feature graphic 1024×500 | `store/graphics/` |
| App Store icon 1024×1024 (already in the Xcode project as well) | `store/graphics/app-store-icon-1024.png` |
| Offline help and support | [support.html](support.html) in Settings, and live at <https://ammarhijran.github.io/language/support.html> (checked 13 December 2026). |
| Privacy policy page | [`privacy.html`](privacy.html) (also linked from the app's Settings) |
| iOS privacy manifest, export-compliance flag, permission texts | `ios/App/App/PrivacyInfo.xcprivacy`, `ios/App/App/Info.plist` |
| Android release signing, version numbering | `android/app/build.gradle` |
| Play upload key generator | `scripts/create-upload-key.sh` |
| Android builds and manual TestFlight upload | [Android](.github/workflows/android.yml), [internal TestFlight](.github/workflows/ios-testflight.yml) |

To regenerate the screenshots after changing the app: run `npm start`, then `node scripts/store-screenshots.cjs` (add `graphics` for only the icon and feature graphic; `STORE_ONLY=android-phone` renders one set). Each set is eight shots in the same order; the first three carry the pitch, headlines stay at six words or fewer and have no dashes (`tests/store-assets.test.js`). The app icons themselves come from `design/icons/` through `node scripts/icons.cjs`.

### Recorded builds

These milestones describe earlier releases. Verify current eligibility, rollout status and the latest build in the relevant console.

| Track | Recorded activity |
| --- | --- |
| Google Play closed test | Early builds 206, 216, 228, 240, 253, 272 and 281 covered the first release, listening and speaking modes, themes, setup, the Verbuzo rename and layout changes. |
| Later Android updates | Builds 296 (`e28806f`, recovery and Quick recall), 309 (`5444e86`, voice choices) and 316 (`0298a41`, support and microphone fixes) were reported on the closed track. Bundle 330 (`44da4a4`) carried older notes. Compare the packaged notes with the changes since the last upload. |
| TestFlight 1.0.0 | Internal builds 1 (`0298a41f`) and 2 (`44da4a40`) were uploaded. The [simulator results](docs/mobile-parity.md#additional-apple-simulator-checks) for the review branch cover unsigned launches. |

A separate uploader can watch for Play bundles from `main`. With signing configured, the Android workflow creates a bundle on app changes pushed to `main` or an explicit Android dispatch there. Documentation, tests and store artwork alone normally produce just the test APK. If the change list is unavailable or truncated, the workflow builds a bundle as a precaution. The artifact also includes `play/release-notes.txt` and a `build.txt` with the branch, commit and SHA-256 digest.

---

## 1. Keep the existing app records

1. **App ID and bundle ID** remain `com.ammarmahdi.lisan`. Keep them in sync across Capacitor, Android and Xcode. The embedded watch app uses `com.ammarmahdi.lisan.watchkitapp`.

   > **Test builds and the new ID.** Android treats a different ID as a different app. A test APK from before the change stays installed next to the new one, with its own progress. To move progress across: in the old app, Settings → Data and backup → export a backup (or make a sync code), import it in the new app, then uninstall the old one.
2. **App name.** "Verbuzo: Speak & Learn" is the store name (see `store/listing.md`); the label under the icon on phones is "Verbuzo". Use the existing App Store Connect record in section 3.1.
3. **Contact email.** `privacy.html` shows info@ammarmahdi.com (the address on the Play developer account). Both stores also show a support email publicly.
4. **Privacy policy URL.** Done: GitHub Pages publishes from `main` (Settings → Pages → Source: GitHub Actions; the `github-pages` environment allows `main`), and every push to `main` redeploys it.

   The policy is then at `https://ammarhijran.github.io/language/privacy.html`. Any other public web page with the same text works too.

---

## 2. Google Play

### 2.1 Existing developer account

Open the existing Verbuzo record in Play Console. Verify production access and the current testing requirements there. An earlier report of 12 opted-in testers does not establish completion of the continuous testing period.

### 2.2 Upload key

Use the registered upload key and compare the certificate fingerprint with Play Console. The main workflow uses protected signing secrets. Keep their values and the keystore out of commits, logs and messages. A new key from `scripts/create-upload-key.sh` cannot sign updates in place of the registered key without a reset in Play Console. The script prints sensitive values and belongs only in a trusted private terminal for an approved setup or reset.

The **Android app** run on `main` stores the bundle in `lisan-play-store-bundle`. Check the automatic uploader and Play Console before any manual upload to avoid reusing a version code. The public test APK uses the sideload key and is verified in a separate release job.

To build the bundle on your own computer, set the same four values as `LISAN_KEYSTORE_PATH` (the path to the `.keystore` file), `LISAN_KEYSTORE_PASSWORD`, `LISAN_KEY_ALIAS` and `LISAN_KEY_PASSWORD`, then run `./gradlew bundleRelease` in `android/`. Without `LISAN_KEYSTORE_PATH` the build stops with an error rather than signing the bundle with the public sideload key, which must never become your Play upload key. Installable test APKs (`./gradlew assembleRelease`) still build without it. Android Studio's **Build → Generate Signed App Bundle** also works without these variables: pick your upload `.keystore` there, never `android/app/sideload.keystore`.

### 2.3 Verify the existing Play Console record
1. **App details**
   - App name: `Verbuzo: Speak & Learn` (see `store/listing.md`)
   - Default language: English (US)
   - App or game: App
   - Free or paid: Free
2. **Store listing:**
   - Short and full description from `store/listing.md`
   - App icon: `store/graphics/play-icon-512.png`
   - Feature graphic: `store/graphics/play-feature-graphic-1024x500.png`
   - Phone screenshots: `store/screenshots/android-phone/*`; tablets: `android-tablet-7/*` and `android-tablet-10/*`
   - Category: Education
   - Contact email from the current support page
3. **App content** (Policy → App content). Answer:

   | Section | Answer |
   | --- | --- |
   | Privacy policy | your privacy URL (step 1.4) |
   | Ads | No, my app does not contain ads |
   | App access | All functionality is available without special access |
   | Content rating | Answer the questionnaire for the current build and verify the resulting ratings. |
   | Target audience | Confirm the intended audience and review Families requirements if children are included. |
   | Data safety | Collects data: **Yes** (one type, below). Shares data: **No**. See the note below. |
   | Government / financial / health apps | No / none / no |

   > **Data safety answers recorded on 5 December 2026.** Recheck with the actual build and service providers before submitting. Verbuzo's own code sends nothing to any server: no analytics, ads, crash reporting or accounts, and progress stays on the device. But Google counts data that leaves the device for the app's features as collected, even when a third party's service handles it, and pronunciation scoring hands the microphone to the phone's speech service (usually Google's), which may send the audio to its servers. So the form declares:
   > - **Audio → Voice or sound recordings:** collected; **not shared**; **optional** (only when the learner taps the microphone); purpose **App functionality**; **encrypted in transit: Yes** (resting on Google's own Data safety page for its speech service); **processed ephemerally: No** (we can't vouch for how the phone's speech service keeps the audio).
   > - **Account creation:** none, and no sign-in with outside accounts. The optional data-deletion question was left blank (the app holds nothing on a server; *Erase all data* clears the device).
   > - Not declared: text read aloud. Course text and the learner's own words go to the device's text-to-speech engine, which may use an online voice if one is picked; the app itself sends nothing. "Record myself" stays on the device. Sync codes are shared only by the learner, through the share sheet.
   >
   > Things to know when you answer again:
   > - **Device backups.** The app allows Android's own backup (`android:allowBackup="true"`), so Android may copy the app's data into the user's Google account backup and restore it when the app is reinstalled. Android does this under the user's account; you never receive the data. The privacy policy says so.
   > - **Deleting data.** *Settings → Reset progress* clears only the current language's words and daily history. *Settings → Erase all data* erases everything the app stored on that device. There's no data on your side to delete.
   > - **Speech.** Speech is turned into text by Android's own speech-recognition service (the plugin starts `SpeechRecognizer` without an offline preference), and the app only keeps the resulting text in memory to score it. That is why audio is declared above.
   > - **Reminders.** The optional daily reminder is a local notification scheduled on the device (`POST_NOTIFICATIONS`, asked for only when the learner switches it on). No push service, no server, and no exact-alarm permission.
4. **Testing tracks**. Check the external upload status and version code before creating a release. Inspect the signed bundle and release notes, then test an upgrade on the intended track.
5. **Production access**. Check the account's continuous testing requirement in Play Console. Confirm eligibility and the selected release with the owner before requesting production access or review.

> Google Play signs installed packages with the app signing key. The upload key authenticates the bundle. Public sideload APKs use a separate test key and cannot update a Play installation. Export and verify a backup before switching between the two.

---

## 3. App Store

### 3.1 Existing app record

The release coordinator reported an active Apple Developer membership and the following App Store Connect record on 12 December 2026. Verify it under **Apps** before archiving. Reuse the existing record.

| Field | Value |
| --- | --- |
| Name | Verbuzo: Speak & Learn |
| Platform and primary language | iOS, English (U.S.) |
| Bundle identifier | `com.ammarmahdi.lisan` |
| SKU | `lisan` |
| Version | App Store draft 1.0, candidate 1.0.0 from `package.json` |

The iOS target supports iPhone and iPad on iOS 15 or later. The review branch opts into Designed for iPad on Apple silicon. Verify eligibility and availability in App Store Connect and repeat the [device checks](docs/PLATFORM-COVERAGE.md#ipad-mac-and-watch-checks) before offering the Mac build. The [Apple Watch companion](ios/WATCH.md) needs its own bundle identifier and provisioning. Verify embedding and signing on the Mac before any archive. Recheck iPad screenshots after the navigation change.

### 3.2 Run an internal beta

Follow the [Mac build and signing guide](docs/IOS-BETA.md) in this branch. On a Mac, `npm ci`, `npm run build` and `npx cap sync ios` supply the web assets and native CocoaPods dependencies. For a manual Xcode run use `ios/App/App.xcworkspace` and scheme `App`. Test the simulator first. Select the Apple Developer team for the registered ID and use a fresh build number on each upload. Keep signing material in the Mac keychain or protected release settings.

After Apple processes a signed build, check for compliance prompts and inspect the version, build number and bundle ID in App Store Connect. Under **TestFlight**, add the build to the internal test group and enable the intended tester. Install it through the TestFlight app. An unsigned simulator artifact cannot be installed through TestFlight.

**What to Test** for the first build

> Choose a course, finish one exercise and reopen the app in airplane mode to check progress. Compare the available voices in Settings > Audio. Try a speaking exercise, decline microphone access and continue learning. Allow access in Settings, then try again and tap the microphone a second time to finish. Test recording and playback. Try a daily reminder and export a full backup to Files. Use only practice data. Report the course, iOS version and steps that led to any problem.

Additional checks for the release team

- Confirm the microphone indicator turns off when leaving a speaking exercise, including during permission requests. Try a device with an unsupported recognition language and verify the fallback message.
- Use **Settings > Support** offline. Verify the privacy and contact links, large text and VoiceOver navigation. Test iPad split view, rotation and the iPhone safe areas.
- On a disposable profile, open and cancel the backup preview, then test restoring a known backup. Full imports replace local progress. Never attach backups, sync codes or recordings to a bug report.
- Check local notification time, disabling reminders and switching between the four courses. Compare the Standard and Egyptian Arabic settings independently. The offline reviewer page does not change the voices installed on a phone.

#### Manual internal TestFlight workflow

The alternative **iOS → TestFlight** workflow runs only on manual dispatch from `main`. The Mac and GitHub routes are alternatives. Use just one for each version and build pair.

1. Have the release administrator configure `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` and `APP_STORE_CONNECT_KEY_P8` as protected GitHub Actions secrets. Use a team App Store Connect API key with the access needed for the release. Never add a signing key to the repository, a log or an issue.
2. Confirm the reviewed revision on `main` has the required `build_number` input and `testFlightInternalTestingOnly` enabled. This workflow allows one upload at a time.
3. Check App Store Connect first. Builds 1 and 2 were used for internal testing. Although the workflow accepts 2, use an unused number from 3 to 9999 above the latest upload for this version. Confirm processing before retrying.

### 3.3 Prepare the store page

Internal testing and public submission are separate. An internal-only build needs a new distribution build for App Store review. Confirm that the App Store version matches the selected release build before attempting to attach it.

| Field | Source |
| --- | --- |
| Screenshots | Compare `store/screenshots/ios-iphone-6.9/` and `store/screenshots/ios-ipad-13/` against the current UI. Regenerate if needed. |
| Promotional text, description, keywords and subtitle | [Listing](store/listing.md) |
| Support URL | `https://ammarhijran.github.io/language/support.html` (live since 13 December 2026). |
| App Review information | No sign-in required. See [review notes](store/listing.md). |
| Copyright | Enter the actual rights holder and year. |

### 3.4 Privacy and release decisions

- Verify `https://ammarhijran.github.io/language/privacy.html` against the version in the release. Check the watch privacy manifest, the seven offline cards and the explicit Practice request to the paired iPhone. Confirm the public disclosures cover watch communication before distribution. Review the privacy report from the Xcode archive including bundled SDKs.
- The app keeps progress locally. System speech recognition may send audio to Apple for transcription. The separate recording feature keeps a temporary clip in memory. Online voices may send text to their provider. Confirm the applicable App Privacy responses using the current [Apple guidance](https://developer.apple.com/app-store/app-privacy-details/) and the selected service behavior before publishing. Review the Audio Data classification and align the manifest and disclosures if needed.
- `PrivacyInfo.xcprivacy` declares UserDefaults and file timestamp access. `Info.plist` describes microphone and speech recognition use and sets `ITSAppUsesNonExemptEncryption` to false. Reassess that answer before adding any encryption feature.
- Complete the age rating, pricing, countries and availability from the actual build. Confirm the support URL, privacy answers and release build with the release owner before requesting public review.

---

## 4. Shipping updates
1. For a new marketing version, update `package.json`, the lockfile, both Xcode targets and the expected version in `scripts/ios-beta.sh`. Android and the manual TestFlight workflow read the version name from `package.json`. A new internal build of the same version only needs a fresh build number.
2. Push the release changes to `main` when shipping. Feature branch builds stay in Actions.
   - Android uses the Actions run number as the version code. Check the bundle digest and automatic upload result in Play Console before retrying.
   - **iOS** follows the [beta guide](docs/IOS-BETA.md). When archiving in Xcode manually, set Version to match `package.json` and raise Build above the last Apple upload for this version.
3. If you changed anything visible, regenerate screenshots: `node scripts/store-screenshots.cjs`.
