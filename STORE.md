# Publishing Verbuzo to Google Play and the App Store

This guide covers the default build with account sync disabled. The privacy answers below describe that build.

Before distributing a build with [account sync](docs/account-sync.md), review the actual identity, MFA and hosting providers, deletion workflow, age eligibility, encryption declarations and retention terms. Update Google Play Data safety and its public deletion URL, App Privacy, the iOS privacy manifest, review access instructions and the published privacy policy. Include account identifiers, contact details and encrypted user content as applicable. Verify sign-up, account deletion and social account revocation on both real platforms. Keep the normal learning flows available without sign-in.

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
| Privacy policy page | [`privacy.html`](privacy.html) (also linked from the app's Settings) |
| iOS privacy manifest, export-compliance flag, permission texts | `ios/App/App/PrivacyInfo.xcprivacy`, `ios/App/App/Info.plist` |
| Android release signing, version numbering | `android/app/build.gradle` |
| Play upload key generator | `scripts/create-upload-key.sh` |
| Android builds and manual TestFlight upload | `.github/workflows/android.yml`, `ios-testflight.yml` |

To regenerate the screenshots after changing the app: run `npm start`, then `node scripts/store-screenshots.cjs` (add `graphics` for only the icon and feature graphic; `STORE_ONLY=android-phone` renders one set). Each set is eight shots in the same order; the first three carry the pitch, headlines stay at six words or fewer and have no dashes (`tests/store-assets.test.js`). The app icons themselves come from `design/icons/` through `node scripts/icons.cjs`.

### Release status

The [main project notes at 5444e86](https://github.com/ammarhijran/language/blob/5444e863641bcc727b4bdf4a6400ded4bb4a4550/CLAUDE.md) report the following status. Check the relevant console for changes before publishing.

- **Google Play** approved build 296 (1.0.0, commit `e28806f`) for the closed test, replacing 281. Twelve testers had opted in by 9 December. Confirm the 14 continuous days and production eligibility in Play Console.
- **App Store Connect** has an iOS record for Verbuzo at Prepare for Submission. The first signed TestFlight build, screenshots, listing, App Privacy answers and support URL remain pending.
- **After build 296**, main merged revised audio controls and the original synthetic sample page in `367ac6f`. The two Daily widgets, optional account sync and human comparison recordings remain on the review branch. Neither store binary includes the review page. The first TestFlight plan on main excludes the Daily extension.

The Android workflow can produce a signed Play bundle on app changes to `main` and manual runs with signing configured. It includes `play/release-notes.txt` and `build.txt` beside the AAB. A separate uploader handles main bundles. Other branches get a test APK in Actions. Check the selected commit and release notes before publishing.

---

## 1. Existing app identity

1. Both store records use the **app ID** `com.ammarmahdi.lisan`. Keep it consistent in Capacitor, Android and Xcode so existing installs can update.

   > **Test builds through 192** used `app.lisan.turkish`. Android treats a different ID as a different app. A test APK from before the change stays installed next to the new one, with its own progress. To move progress across: in the old app, Settings → Data and backup → export a backup (or make a sync code), import it in the new app, then uninstall the old one.
2. The **store name** in both records is "Verbuzo: Speak & Learn". The label under the phone icon is "Verbuzo".
3. **Contact email.** `privacy.html` shows info@ammarmahdi.com (the address on the Play developer account). Both stores also show a support email publicly.
4. **Privacy policy URL.** Done: GitHub Pages publishes from `main` (Settings → Pages → Source: GitHub Actions; the `github-pages` environment allows `main`), and every push to `main` redeploys it.

   The policy is then at `https://ammarhijran.github.io/language/privacy.html`. Any other public web page with the same text works too.

---

## 2. Google Play

### 2.1 Developer account
Play account verification is complete. The personal account requires at least 12 testers continuously opted in for 14 days before applying for production access.

### 2.2 Existing upload key

The upload key and the following repository secrets are already configured. Keep the key in secure storage. The generator is for initial setup only. Creating a new key locally cannot replace the registered upload key.

   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`

With the key configured, app changes pushed to `main` and manual Android runs also produce `lisan-play-store-bundle` (an `.aab` file) under the **Android app** run in the Actions tab. That's the file you upload to Play.

To build the bundle on your own computer, set the same four values as `LISAN_KEYSTORE_PATH` (the path to the `.keystore` file), `LISAN_KEYSTORE_PASSWORD`, `LISAN_KEY_ALIAS` and `LISAN_KEY_PASSWORD`, then run `./gradlew bundleRelease` in `android/`. Without `LISAN_KEYSTORE_PATH` the build stops with an error rather than signing the bundle with the public sideload key, which must never become your Play upload key. Installable test APKs (`./gradlew assembleRelease`) still build without it. Android Studio's **Build → Generate Signed App Bundle** also works without these variables: pick your upload `.keystore` there, never `android/app/sideload.keystore`.

### 2.3 Play Console checklist
1. **Existing app**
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

### 3.1 Developer account
The Apple Developer membership is active. Use the existing app record in section 3.3. Simulator builds run on pushes. A signed archive requires the correct development team and provisioning profiles.

### 3.2 Get a build into App Store Connect
Choose one option.

**A. Xcode on a Mac**
```bash
npm install
npm run cap:sync
npm run ios:open
```
1. In Xcode, select the *App* target → **Signing & Capabilities**.
2. Tick *Automatically manage signing* and choose your team.
3. Choose **Product → Archive**, then **Distribute App → App Store Connect → Upload**.

**B. GitHub Actions, no Mac needed**
1. In App Store Connect, go to **Users and Access → Integrations → App Store Connect API**.
2. Create a team key with the **App Manager** role and download the `.p8` file. You can only download it once.
3. Add these repository secrets:
   - `APPLE_TEAM_ID`: Membership page on developer.apple.com
   - `APP_STORE_CONNECT_KEY_ID`
   - `APP_STORE_CONNECT_ISSUER_ID`
   - `APP_STORE_CONNECT_KEY_P8`: the full text of the `.p8` file
4. Open the Actions tab, choose **iOS → TestFlight**, then **Run workflow**.

   The first upload is pending the App Manager key, the four repository secrets and approval to run the manual workflow. Verify the selected branch before starting it.

### 3.3 Existing app record

- Platform and primary language are iOS and English (U.S.).
- The name is `Verbuzo: Speak & Learn`, bundle ID `com.ammarmahdi.lisan`, SKU `lisan`.
- Version 1.0 is in Prepare for Submission.
- The first main-branch upload targets App only. This review branch also embeds Daily, and its archive check expects `Daily.appex`. The separate identifier `com.ammarmahdi.lisan.daily` remains unregistered. If the extension proceeds, provision both targets under the same team.

### 3.4 Fill in the version page

| Field | Value |
| --- | --- |
| Screenshots | 6.9″ iPhone: `store/screenshots/ios-iphone-6.9/*` · 13″ iPad: `store/screenshots/ios-ipad-13/*` |
| Promotional text, description, keywords, subtitle | `store/listing.md` |
| Support URL / marketing URL | your choice (see `store/listing.md`) |
| Build | pick the uploaded build (it appears 10-30 min after upload) |
| App Review information | no sign-in required; paste the review notes from `store/listing.md` |
| Copyright | `2026 Your Name` |

Then fill in these App-level pages:
- **App Privacy:**
  1. Privacy policy URL.
  2. **Data collection is unresolved.** Pronunciation scoring can use Apple's speech recognition without requiring on-device processing. Microphone audio may leave the phone. Play already declares voice recordings. Review Apple's current disclosure rules and actual processing before answering. The default `PrivacyInfo.xcprivacy` lists no collected data types. If audio must be declared, update that manifest and the App Privacy answers together. The required-reason declarations for UserDefaults and file timestamps serve a separate purpose.
- **Age Rating:** answer *None* / *No* throughout. The result is 4+.
- **Pricing and Availability:** Free, all countries (or your choice).
- **Export compliance.** The project sets `ITSAppUsesNonExemptEncryption = NO`. Review the actual archive, including any packaged sync encryption, before relying on that answer.

### 3.5 Test and submit
- **TestFlight:** builds are available to internal testers right away. External testers need a quick beta review.
- **Submit:** choose **Add for Review → Submit**. Reviews typically take 1-3 days.

---

## 4. Shipping updates
1. Bump the version: `npm version patch`, `minor` or `major`. Android builds and the **iOS → TestFlight** workflow read the version name from `package.json`. Once a version is approved, App Store Connect only accepts higher versions.
2. Push the release changes to `main` when shipping. Feature branch builds stay in Actions.
   - **Android:** the build number is the Actions run number, so it always increases. Check the main bundle and its upload status before attempting any manual upload.
   - **iOS:** run **iOS → TestFlight** again; it sets the version from `package.json` and the build number from the run number. If you Archive in Xcode instead, first set *Version* to the `package.json` version and raise *Build* on App and any embedded extension, keeping their versions identical, because the Xcode project itself stays at 1.0.0.
3. If you changed anything visible, regenerate screenshots: `node scripts/store-screenshots.cjs`.
