# Publishing Verbuzo to Google Play and the App Store

This repository contains store assets and the source for a TestFlight candidate. Before distribution, verify the existing app record, the signed build and the disclosures for the intended audience. See [TestFlight on a Mac](docs/IOS-BETA.md) and the checks below before distribution.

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
| Android builds and manual TestFlight upload | `.github/workflows/android.yml`, `ios-testflight.yml` |

To regenerate the screenshots after changing the app: run `npm start`, then `node scripts/store-screenshots.cjs` (add `graphics` for only the icon and feature graphic; `STORE_ONLY=android-phone` renders one set). Each set is eight shots in the same order; the first three carry the pitch, headlines stay at six words or fewer and have no dashes (`tests/store-assets.test.js`). The app icons themselves come from `design/icons/` through `node scripts/icons.cjs`.

**Where things stand (25 December 2026):**

- **Google Play:** the app (`com.ammarmahdi.lisan`, "Verbuzo: Speak & Learn") is on **Closed testing**, track Alpha, with testers invited through a Google Group. Build 474 (1.0.0) is live there since 25 December. The conditions for production (a closed release, at least 12 testers, at least 14 days) are met, and production access was applied for on 25 December. Google answers the owner by email, usually within 7 days. Nothing is public yet, and a production release needs the owner's yes.
- **App Store:** the Apple Developer membership is active and the app record exists (3.1). Internal TestFlight builds 1 and 2 were uploaded on 13 and 14 December. Builds 3 (`b179381`) and 4 (`79f7b8d`) reached Testing on 25 December. The Mac reported build 5 (`f28f22a`) processing. All five predate the English course in PR 7. Check App Store Connect for a higher unused number before signing a five-course build. The store page, privacy answers and public review are still to do.

**Google Play handoff.** A push that changes app files on `main` can produce a signed Play bundle for the owner's uploader. The Android workflow packages `play/release-notes.txt` and `build.txt` beside the `.aab`. A change limited to notes, docs or tests normally produces only the test APK. Check the build number and commit before using the notes. Android bundle 507 is from `f28f22a`. The draft notes in PR 7 describe a later five-course build. Review the four-course listing and screenshots with the owner before publishing any update.

---

## 1. Decide these first

These are hard or impossible to change after your first upload.

1. **App ID / bundle ID: `com.ammarmahdi.lisan`.** It's permanent in both stores once the first build is uploaded, so create the app records with exactly this ID. (It was `app.lisan.turkish` in test builds up to 192: a build with the new ID installs as a separate app, see the note below.) If it ever has to change before the first upload, edit:
   - `appId` in `capacitor.config.json`
   - `applicationId` in `android/app/build.gradle`
   - `PRODUCT_BUNDLE_IDENTIFIER` in `ios/App/App.xcodeproj/project.pbxproj` (2 places)
   - `namespace` in `android/app/build.gradle`, `package_name` and `custom_url_scheme` in `android/app/src/main/res/values/strings.xml`, and the package (and folder) of `MainActivity.java`

   > **Test builds and the new ID.** Android treats a different ID as a different app. A test APK from before the change stays installed next to the new one, with its own progress. To move progress across: in the old app, Settings → Data and backup → export a backup (or make a sync code), import it in the new app, then uninstall the old one.
2. **App name.** "Verbuzo: Speak & Learn" is the store name (see `store/listing.md`); the label under the icon on phones is "Verbuzo". Use the existing App Store Connect record in section 3.1.
3. **Contact email.** `privacy.html` shows info@ammarmahdi.com (the address on the Play developer account). Both stores also show a support email publicly.
4. **Privacy policy URL.** Done: GitHub Pages publishes from `main` (Settings → Pages → Source: GitHub Actions; the `github-pages` environment allows `main`), and every push to `main` redeploys it.

   The policy is then at `https://ammarhijran.github.io/language/privacy.html`. Any other public web page with the same text works too.

---

## 2. Google Play

### 2.1 Developer account
- Sign up at <https://play.google.com/console/signup>. There's a one-time US$25 fee and an identity check.
- **New personal accounts must run a closed test with at least 12 testers for 14 days before they can publish to production.** Plan for that. Organisation accounts are exempt.

### 2.2 Upload key (one time)
On any computer with Java:
```bash
bash scripts/create-upload-key.sh
```
1. Save the `.keystore` file and password in a password manager. **Never commit it.**
2. Add the 4 values it prints under **GitHub → Settings → Secrets and variables → Actions → New repository secret**:
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`

With the key configured, app changes pushed to `main` and manual Android runs also produce `lisan-play-store-bundle` (an `.aab` file) under the **Android app** run in the Actions tab. That's the file you upload to Play.

To build the bundle on your own computer, set the same four values as `LISAN_KEYSTORE_PATH` (the path to the `.keystore` file), `LISAN_KEYSTORE_PASSWORD`, `LISAN_KEY_ALIAS` and `LISAN_KEY_PASSWORD`, then run `./gradlew bundleRelease` in `android/`. Without `LISAN_KEYSTORE_PATH` the build stops with an error rather than signing the bundle with the public sideload key, which must never become your Play upload key. Installable test APKs (`./gradlew assembleRelease`) still build without it. Android Studio's **Build → Generate Signed App Bundle** also works without these variables: pick your upload `.keystore` there, never `android/app/sideload.keystore`.

### 2.3 Create the app in Play Console
1. **Create app:**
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
   - Contact email: yours
3. **App content** (Policy → App content). Answer:

   | Section | Answer |
   | --- | --- |
   | Privacy policy | your privacy URL (step 1.4) |
   | Ads | No, my app does not contain ads |
   | App access | All functionality is available without special access |
   | Content rating | Run the questionnaire with category Education and answer **No** to everything. Result: Everyone / PEGI 3 |
   | Target audience | **13 and over** is simplest. Including under-13s opts you into the Families policy, which needs extra review. |
   | Data safety | Collects data: **Yes** (one type, below). Shares data: **No**. See the note below. |
   | Government / financial / health apps | No / none / no |

   > **Data safety note (as entered in Play on 5 December 2026, on the owner's yes; it said "No data collected" before):** Verbuzo's own code sends nothing to any server: no analytics, ads, crash reporting or accounts, and progress stays on the device. But Google counts data that leaves the device for the app's features as collected, even when a third party's service handles it, and pronunciation scoring hands the microphone to the phone's speech service (usually Google's), which may send the audio to its servers. So the form declares:
   > - **Audio → Voice or sound recordings:** collected; **not shared**; **optional** (only when the learner taps the microphone); purpose **App functionality**; **encrypted in transit: Yes** (resting on Google's own Data safety page for its speech service); **processed ephemerally: No** (we can't vouch for how the phone's speech service keeps the audio).
   > - **Account creation:** none, and no sign-in with outside accounts. The optional data-deletion question was left blank (the app holds nothing on a server; *Erase all data* clears the device).
   > - Not declared: text read aloud. Course text and the learner's own words go to the device's text-to-speech engine, which may use an online voice if one is picked; the app itself sends nothing. "Record myself" stays on the device. Sync codes are shared only by the learner, through the share sheet.
   >
   > Things to know when you answer again:
   > - **Device backups.** The app allows Android's own backup (`android:allowBackup="true"`), so Android may copy the app's data into the user's Google account backup and restore it when the app is reinstalled. Android does this under the user's account; you never receive the data. The privacy policy says so.
   > - **Deleting data.** *Settings → Reset progress* clears only the current language's words and daily history. *Settings → Erase all data* erases everything the app stored on that device. There's no data on your side to delete.
   > - **Speech.** Speech is turned into text by Android's own speech-recognition service (the plugin starts `SpeechRecognizer` without an offline preference), and the app only keeps the resulting text in memory to score it. That is why audio is declared above.
   > - **Reminders.** The optional daily reminder is a local notification scheduled on the device (`POST_NOTIFICATIONS`, asked for only when the learner switches it on). No push service, no server, and no exact-alarm permission.
4. **Testing → Internal testing:**
   1. Create a release and upload the `.aab`.
   2. Accept **Play App Signing** when asked. Google keeps the final signing key and your upload key can be reset if lost.
   3. Add yourself as a tester and install from the opt-in link.
5. **Testing → Closed testing** (personal accounts): invite at least 12 testers and keep the test running for 14 days.
6. Then **apply for production access**, create a production release with the same `.aab`, and send it for review. Reviews usually take a few days.

> The test APK published by the "Android test build" GitHub release is signed with the repo's public *sideload* key. Play Store builds use your private upload key. Android won't update one with the other, so uninstall the test build before installing from Play.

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

This branch contains one app target. It supports iPhone and iPad on iOS 15 or later. It needs no widget identifier, shared app group or sign-in capability.

### 3.2 Run an internal beta

Follow the [Mac build and signing guide](docs/IOS-BETA.md) in this branch. On a Mac, `npm ci`, `npm run build` and `npx cap sync ios` supply the web assets and native CocoaPods dependencies. For a manual Xcode run use `ios/App/App.xcworkspace` and scheme `App`. Test the simulator first. Select the Apple Developer team for the registered ID and use a fresh build number on each upload. Keep signing material in the Mac keychain or protected release settings.

After Apple processes a signed build, check for compliance prompts and inspect the version, build number and bundle ID in App Store Connect. Under **TestFlight**, add the build to the internal test group and enable the intended tester. Install it through the TestFlight app. An unsigned simulator artifact cannot be installed through TestFlight.

**What to Test** for the five-course candidate

> Start in your phone’s language. Choose English as a course, finish one exercise and reopen the app in airplane mode to check progress. Compare the available voices in Settings > Audio. Try a speaking exercise, decline microphone access and continue learning. Allow access in Settings, then try again and tap the microphone a second time to finish. Test recording and playback. Try a daily reminder and export a full backup to Files. Use only practice data. Report the course, iOS version and steps that led to any problem.

Additional checks for the release team

- Confirm the microphone indicator turns off when leaving a speaking exercise, including during permission requests. Try a device with an unsupported recognition language and verify the fallback message.
- Use **Settings > Support** offline. Verify the privacy and contact links, large text and VoiceOver navigation. Test iPad split view, rotation and the iPhone safe areas.
- On a disposable profile, open and cancel the backup preview, then test restoring a known backup. Full imports replace local progress. Never attach backups, sync codes or recordings to a bug report.
- Check local notification time, disabling reminders and switching between all five courses and reversing each language pair. Compare the Standard and Egyptian Arabic settings independently. The offline reviewer page does not change the voices installed on a phone.

#### Manual TestFlight workflow

The alternative **iOS → TestFlight** workflow runs only on manual dispatch. The Mac and GitHub routes are alternatives. Use just one for each version and build pair.

1. Have the release administrator configure `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` and `APP_STORE_CONNECT_KEY_P8` as protected GitHub Actions secrets. Use a team App Store Connect API key with the access needed for the release. Never add a signing key to the repository, a log or an issue.
2. Check that the selected revision contains the internal testing workflow with a required `build_number` input. Older copies may lack this restriction. Select `main` and verify its exact commit against the tested revision. The job only runs on `main`.
3. Enter an unused build number above the latest upload. The workflow accepts 2 through 9999. Builds 1 through 5 are already used. Confirm the upload and processing in App Store Connect before another attempt. The simulator workflow never uploads a build to Apple.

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

- Verify `https://ammarhijran.github.io/language/privacy.html` against the version in the release. Review the privacy report from the Xcode archive including bundled SDKs.
- The app keeps progress locally. System speech recognition may send audio to Apple for transcription. The separate recording feature keeps a temporary clip in memory. Online voices may send text to their provider. Confirm the applicable App Privacy responses using the current [Apple guidance](https://developer.apple.com/app-store/app-privacy-details/) and the selected service behavior before publishing. Review the Audio Data classification and align the manifest and disclosures if needed.
- `PrivacyInfo.xcprivacy` declares UserDefaults and file timestamp access. `Info.plist` describes microphone and speech recognition use and sets `ITSAppUsesNonExemptEncryption` to false. Reassess that answer before adding any encryption feature.
- Complete the age rating, pricing, countries and availability from the actual build. Confirm the support URL, privacy answers and release build with the release owner before requesting public review.

---

## 4. Shipping updates
1. Bump the version: `npm version patch`, `minor` or `major`. Android builds and the **iOS → TestFlight** workflow read the version name from `package.json`. Once a version is approved, App Store Connect only accepts higher versions.
2. Push the release changes to `main` when shipping. Feature branch builds stay in Actions.
   - **Android:** the build number is the Actions run number, so it always increases. The uploader described at the top sends each new `.aab` to the closed test; to do it by hand, download the `.aab` and upload it to a new Play release.
   - **iOS** follows the [beta guide](docs/IOS-BETA.md). When archiving in Xcode manually, set Version to match `package.json` and raise Build above the last Apple upload for this version.
3. If you changed anything visible, regenerate screenshots: `node scripts/store-screenshots.cjs`.
