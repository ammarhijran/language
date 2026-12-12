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

**Where things stand (24 November 2026):** the Google Play app (`com.ammarmahdi.lisan`, "Verbuzo: Speak & Learn") has passed account verification, the upload key and its four repository secrets are set (2.2), and build 206 (version 1.0.0) is approved on **Closed testing**, track Alpha, with testers invited through a Google Group. Still to do: twelve testers opted in for 14 days (2.3 step 5), then production. Build 216 (with Listening only and Speaking only) was approved and published to the closed test on 25 November. Build 228 (ready-made themes and more looks) is live on the closed test since 28 November. Build 240 (settings panel, start screen) followed the merge of PR #1 the same evening, with eight new phone screenshots and 7 and 10 inch tablet sets; check Play Console for whether it has been sent for review. The App Store (section 3) is on hold.

**New builds reach Play by themselves:** every Play bundle from `main` is uploaded by the owner's uploader. The Android workflow builds that bundle only when a push changes the app (not for docs, tests or store art), and puts `play/release-notes.txt` (the release's "What's new", in Play's `<en-US>` tags) and a `build.txt` inside the artifact next to the `.aab`.

---

## 1. Decide these first

These are hard or impossible to change after your first upload.

1. **App ID / bundle ID: `com.ammarmahdi.lisan`.** It's permanent in both stores once the first build is uploaded, so create the app records with exactly this ID. (It was `app.lisan.turkish` in test builds up to 192: a build with the new ID installs as a separate app, see the note below.) If it ever has to change before the first upload, edit:
   - `appId` in `capacitor.config.json`
   - `applicationId` in `android/app/build.gradle`
   - `PRODUCT_BUNDLE_IDENTIFIER` in `ios/App/App.xcodeproj/project.pbxproj` (2 places)
   - `namespace` in `android/app/build.gradle`, `package_name` and `custom_url_scheme` in `android/app/src/main/res/values/strings.xml`, and the package (and folder) of `MainActivity.java`

   > **Test builds and the new ID.** Android treats a different ID as a different app. A test APK from before the change stays installed next to the new one, with its own progress. To move progress across: in the old app, Settings → Data and backup → export a backup (or make a sync code), import it in the new app, then uninstall the old one.
2. **App name.** "Verbuzo: Speak & Learn" is the store name (see `store/listing.md`); the label under the icon on phones is "Verbuzo". App Store names must be unique, so check it's free when you create the app record (step 3.3).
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

### 3.1 Developer account
Enroll in the Apple Developer Program at <https://developer.apple.com/programs/enroll/>. It costs US$99/year. Individuals are usually approved in a day or two; organisations need a D-U-N-S number.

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

   *This workflow hasn't run yet, because it needs your Apple account. If the first run fails, the log shows which step needs attention.*

### 3.3 Create the app record
In App Store Connect, go to **Apps → + → New App**:
- Platform: iOS
- Name: `Verbuzo: Speak & Learn` (see `store/listing.md`)
- Primary language: English (U.S.)
- The embedded Daily widget needs `com.ammarmahdi.lisan.daily` under the same team. Check that the signing account can provision both targets before archiving.
- Bundle ID: `com.ammarmahdi.lisan` (step 1.1). It appears after you register it, which Xcode or the workflow does automatically.
- SKU: `lisan`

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
  2. *Data collection*: "No, we do not collect data from this app". Verbuzo sends nothing to you; the user's own iCloud or computer backup of the phone can include the app's data, which the privacy policy explains. The bundled `PrivacyInfo.xcprivacy` matches this, and also declares the "required reason" APIs the plugins use (UserDefaults for saved progress, file timestamps for sync files). Without those declarations App Store Connect rejects the upload (ITMS-91053).
- **Age Rating:** answer *None* / *No* throughout. The result is 4+.
- **Pricing and Availability:** Free, all countries (or your choice).
- **Export compliance:** already answered. `ITSAppUsesNonExemptEncryption = NO` is in `Info.plist`, so Apple won't ask on every upload.

### 3.5 Test and submit
- **TestFlight:** builds are available to internal testers right away. External testers need a quick beta review.
- **Submit:** choose **Add for Review → Submit**. Reviews typically take 1-3 days.

---

## 4. Shipping updates
1. Bump the version: `npm version patch`, `minor` or `major`. Android builds and the **iOS → TestFlight** workflow read the version name from `package.json`. Once a version is approved, App Store Connect only accepts higher versions.
2. Push the release changes to `main` when shipping. Feature branch builds stay in Actions.
   - **Android:** the build number is the Actions run number, so it always increases. Download the new `.aab` and upload it to a new Play release.
   - **iOS:** run **iOS → TestFlight** again; it sets the version from `package.json` and the build number from the run number. If you Archive in Xcode instead, first set *Version* to the `package.json` version and raise *Build* on both App and Daily, keeping their versions identical, because the Xcode project itself stays at 1.0.0.
3. If you changed anything visible, regenerate screenshots: `node scripts/store-screenshots.cjs`.
