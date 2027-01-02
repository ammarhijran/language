# Publishing Verbuzo to Google Play and the App Store

Verbuzo is live in the App Store and on Google Play (where things stand is below). This file holds what was entered, why, and what to check before the next version. iPhone builds are made as described in [TestFlight on a Mac](docs/IOS-BETA.md).

| Prepared | Where |
| --- | --- |
| Listing text (name, subtitle, descriptions, keywords, review notes) with character counts | [`store/listing.md`](store/listing.md) |
| Screenshots: iPhone 6.3″ (1206×2622, the size Apple requires) | `store/screenshots/ios-iphone-6.3/` |
| Screenshots: iPhone 6.9″ (1290×2796, optional) | `store/screenshots/ios-iphone-6.9/` |
| Screenshots: iPad 13″ (2064×2752) | `store/screenshots/ios-ipad-13/` |
| Screenshots: Android phone (1080×1920) | `store/screenshots/android-phone/` |
| Screenshots: Android 7″ tablet (1200×1920) | `store/screenshots/android-tablet-7/` |
| Screenshots: Android 10″ tablet (1600×2560) | `store/screenshots/android-tablet-10/` |
| Google Play icon 512×512 and feature graphic 1024×500 | `store/graphics/` |
| App Store icon 1024×1024 (already in the Xcode project as well) | `store/graphics/app-store-icon-1024.png` |
| Offline help and support | [support.html](support.html) in Settings, and live at <https://ammarhijran.github.io/language/support.html> (checked 13 December 2026). |
| Privacy policy page | [`privacy.html`](privacy.html) (also linked from the app's Settings) |
| iOS privacy manifest, export-compliance flag, permission texts | `ios/App/App/PrivacyInfo.xcprivacy`, `ios/App/App/Info.plist`, and for each of the five languages `ios/App/App/<code>.lproj/InfoPlist.strings` |
| Android release signing, version numbering | `android/app/build.gradle` |
| Play upload key generator | `scripts/create-upload-key.sh` |
| Android builds and manual TestFlight upload | `.github/workflows/android.yml`, `ios-testflight.yml` |

To make the pictures again after changing the app, start the workflow **Store pictures** in the Actions tab. It makes every set on Linux, so that fonts and emoji stay as they are, and puts them into an artifact, with a contact sheet of the old and the new pictures for each set. Nothing is committed by itself: look at the sheets, then commit the pictures that are wanted. For a quick look on your own computer run `npm start`, then `node scripts/store-screenshots.cjs`: `feature` makes only the feature graphic, `graphics` the icons too, `STORE_ONLY=android-phone` one set, and `STORE_SHOTS=01-home` one picture in it. A Mac draws Apple's emoji, so do not commit Google Play pictures made on one. Each set is eight shots in the same order; the first three carry the pitch, headlines stay at six words or fewer and have no dashes (`tests/store-assets.test.js`, which also checks that every picture has its store's exact size). The app icons themselves come from `design/icons/` through `node scripts/icons.cjs`.

**Where things stand (2 January 2027):**

- **Google Play:** Google granted production access, and on 27 December the owner told App to release Verbuzo to production. App sent build 515 (1.0.0, `main` b711acd) from the closed test (track Alpha) for production review, and it is live since the same morning: a full rollout in the 178 countries of the closed test. App then entered the corrected full description from `store/listing.md`, with the owner's yes; it is on the public page. The new content rating (2.3) is through as well: Germany's page shows USK 6+. App saw both at 11:49 (UTC+3) the same day, with nothing left in review. App found no EU trader question in the console. Version 1.1.0 (build 694, `main` 574ec361) was sent on 28 December, 11:29 (UTC+3), on the owner's yes of the same morning: straight into production, full rollout, the same 178 countries, no device lost. The short and the full description, the feature graphic and the three picture sets went with it. The graphic is labelled as made with AI, like the one before it; the pictures are not. Google approved it the same day: it is live with the new texts and pictures, as App saw at 14:14 (UTC+3) in the console ("Published") and, signed out, on the public page. Version 1.1.2 (build 778, `main` 3073869d) was sent on 2 January 2027, 12:00 (UTC+3), on the owner's yes of 2 January 2027, 11:55: straight into production, full rollout, no device lost or new. Only the release notes are new. It is live since 2 January 2027, seen at 12:24 (UTC+3).
- **App Store:** version 1.0.0 (build 7) is live since 27 December, 04:25 (UTC+3), first in 147 countries and since the same day in 174: the EU was added once the owner had answered the trader question (3.3). App saw it in the US and Canadian stores. Version 1.1.0 (build 8, `main` 574ec361) was sent on 28 December, 11:23 (UTC+3), and is live since 1 January 2027, 22:26 (UTC+3) (3.3). Version 1.1.2 (build 12, `main` 3073869d) was sent on 2 January 2027, 12:19 (UTC+3), and waits for review (3.3).
- **Version 1.1.2** holds everything of 1.1.1, which went to neither store. Its iPhone build is 12 and not 11, which does not start on iOS 15.0 to 15.3 and is hard to read up to 16.1. Every iPhone build and the next number: [docs/IOS-BETA.md](docs/IOS-BETA.md).

**How new builds reach Play:** the owner's uploader takes Play bundles from `main`. Since 25 December 2026 the owner is asked before each upload. With the upload key configured, the Android workflow builds a bundle on `main` for app changes and manual runs. It also builds one if it cannot rule out app changes. A push limited to docs, tests or store art normally produces only the test APK. The bundle artifact includes `play/release-notes.txt` (the release's "What's new", in Play's `<en-US>` tags) and `build.txt` alongside the `.aab`.

Google Play shows 1.1.2, the App Store 1.1.0 until Apple has approved 1.1.2 too. On the stores' pages the two differ only in What's New. Version 1.1.0 brought English as a fifth course, and the app in five languages. Its texts are in [store/listing.md](store/listing.md), its pictures in `store/`: the first of each set and the feature graphic name English, the second shows the app read in Arabic (the owner's choice, in place of the themes picture), and the others are those of 1.0.0, from the lesson to the reader one place further back.

---

## 1. Decide these first

All four are settled, and the ID can no longer change: version 1.0.0 is live with it.

1. **App ID / bundle ID: `com.ammarmahdi.lisan`.** It's permanent in both stores once the first build is uploaded, so create the app records with exactly this ID. (It was `app.lisan.turkish` in test builds up to 192: a build with the new ID installs as a separate app, see the note below.) The places that hold it:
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

The one-time steps here (2.1, 2.2, creating the app in 2.3, the closed test and production access) were finished by 27 December 2026. They stay as a record; for a new version go to section 4.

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

With the key configured, app changes pushed to `main` and manual Android runs on `main` also produce `lisan-play-store-bundle` (an `.aab` file) under the **Android app** run in the Actions tab. That's the file you upload to Play.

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
   - Contact email: the one in section 1
3. **App content** (Policy → App content). Answer:

   | Section | Answer |
   | --- | --- |
   | Privacy policy | your privacy URL (step 1.4) |
   | Ads | No, my app does not contain ads |
   | App access | All functionality is available without special access |
   | Content rating | Answered again on 27 December 2026 (approved the same day), because the November form said **No** to everything. Category "All Other App Types". **Yes** to: content that matters for a rating; violence, only against non-humans, fantastical and only referred to (the ogres in Momotaro); minor profanities, rarely (the notes on mild insults); references to medical drugs (the pharmacy phrases), alcohol and tobacco, each rarely (the words are in 3.4); a news or educational product. Everything else **No**. Ratings: Everyone (North America), PEGI 3, all ages (Brazil), USK 6+ (Germany, 0 before), 3+ elsewhere. The owner saw them and agreed to IARC's terms |
   | Target audience | **13 and over** is simplest. Including under-13s opts you into the Families policy, which needs extra review. |
   | Data safety | Collects data: **Yes** (one type, below). Shares data: **No**. See the note below. |
   | Government / financial / health apps | No / none / no |

   > **Data safety note (as entered in Play on 5 December 2026, on the owner's yes; it said "No data collected" before):** Verbuzo's own code sends nothing to any server: no analytics, ads, crash reporting or accounts, and progress stays on the device. But Google counts data that leaves the device for the app's features as collected, even when a third party's service handles it, and pronunciation scoring hands the microphone to the phone's speech service (usually Google's), which may send the audio to its servers. So the form declares:
   > - **Audio → Voice or sound recordings:** collected; **not shared**; **optional** (only when the learner taps the microphone); purpose **App functionality**; **encrypted in transit: Yes** (resting on Google's own Data safety page for its speech service); **processed ephemerally: No** (we can't vouch for how the phone's speech service keeps the audio).
   > - **Account creation:** none, and no sign-in with outside accounts. The optional data-deletion question was left blank (the app holds nothing on a server; *Erase all data* clears the device).
   > - Not declared: text read aloud. Course text and the learner's own words go to the device's text-to-speech engine, which may use an online voice if one is picked; the app itself sends nothing. "Record myself" stays on the device. Sync codes leave the device only when the learner copies or shares them.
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

The app is published under this App Store Connect record (made on 12 December 2026). Always reuse it.

| Field | Value |
| --- | --- |
| Name | Verbuzo: Speak & Learn |
| Platform and primary language | iOS, English (U.S.) |
| Bundle identifier | `com.ammarmahdi.lisan` |
| SKU | `lisan` |
| Version | 1.1.0 (build 8), live since 1 January 2027, 22:26 (UTC+3); 1.0.0 (build 7) since 27 December 2026. 1.1.2 (build 12) waits for review since 2 January 2027. The next one needs a higher version and a new build number ([list](docs/IOS-BETA.md)) |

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
3. Check the [build history](docs/IOS-BETA.md) and the latest upload in App Store Connect. Choose an unused number higher than every recorded upload. The workflow checks only that the number is between 2 and 9999. It cannot tell you which numbers are free. Confirm the upload and processing in App Store Connect before another attempt. The simulator workflow never uploads a build to Apple.

### 3.3 Prepare the store page

Internal testing and public submission are separate. An internal-only build cannot be submitted. Archive the chosen commit under a new build number and send it with `scripts/ios-beta.sh upload-store N` ([guide](docs/IOS-BETA.md)). That uploads a build which can be submitted; submitting and releasing stay separate steps in App Store Connect. The version in App Store Connect must match the app's (`package.json`).

| Field | Source |
| --- | --- |
| Screenshots | `store/screenshots/ios-iphone-6.3/` (required), `ios-iphone-6.9/` and `ios-ipad-13/`. Compare them with the current app; make them again with the workflow **Store pictures** (top of this file). |
| Promotional text, description, keywords and subtitle | [Listing](store/listing.md) |
| Support URL | `https://ammarhijran.github.io/language/support.html` (live since 13 December 2026). |
| App Review information | No sign-in required. See [review notes](store/listing.md). The contact name, phone number and email are the owner's to give. |
| Copyright | Enter the actual rights holder and year. |

**Version 1.0.0, build 7: submitted on 26 December 2026, 01:00 (UTC+3), approved without changes and live since 27 December, 04:25.** The owner asked for it in App's chat on 25 December: launch the iPhone apps "on production to be available to download for everybody". Built from main 63fb31c5. As reported by App, which entered it:

| Field | Entered |
| --- | --- |
| Texts and review notes | As in `store/listing.md` at that commit; the four long ones compared by checksum |
| Category | Education, second Reference |
| Price and release | Free; released by itself after approval |
| Countries | 174: all except mainland China (extra filings). The 27 EU countries were left out at first and added on 27 December, on the owner's word; Apple says their pages can take up to 24 hours. Mac and Vision Pro off |
| Age rating, privacy, content rights | 13+; Data Not Collected, published; no third-party content |
| Pictures | 8 iPhone at 1206x2622, 8 iPhone at 1290x2796, 8 iPad at 2064x2752 |

Apple now requires the 1206x2622 iPhone size and calls 1290x2796 optional. For this submission App scaled the first from ours; since 27 December `store/screenshots/ios-iphone-6.3/` holds pictures rendered at that size, for the next version. Pictures change only with a new version.

**Version 1.1.0, build 8: sent on 28 December 2026, 11:23 (UTC+3), approved and live since 1 January 2027, 22:26 (UTC+3).** The owner's yes to both stores came at 11:06, on a card with the new texts and pictures. Built from main 574ec361 and sent with `upload-store`, so that the same build could go to TestFlight (since 11:14) and to the App Store. As reported by App, which entered it: every text is the one in `store/listing.md`, compared by checksum (description 3584 characters, promotional text 145, What's New 440, keywords 97, review notes 1128); on iPhone and iPad pictures 1 and 2 are new, the one of the themes is gone, and the rest keeps its order; it goes to everybody at once and by itself after approval, and the rating is kept.

**Version 1.1.2, build 12: sent on 2 January 2027, 12:19 (UTC+3), waiting for review.** The owner was shown both texts and said yes to both stores on 2 January 2027, 11:55. Built from main 3073869d and sent with `upload-store`; in TestFlight since 31 December 2026, 15:51 (UTC+3). Only What's New is new: the five paragraphs in `store/listing.md`, 490 characters, the last one for the App Store alone. As reported by App, which entered it: What's New is the same by its checksum; after approval the version goes public by itself and to everybody at once, and the rating is kept.

### 3.4 Answers for App Store Connect

Prepared on 25 December 2026 from the code at 6a4b133 and Apple's pages, and used for the submission in 3.3. For the next version check them against the app again. If the form asks something different from what is written here, answer from the app, not from this page.

**App Privacy: "Data Not Collected".** Apple counts data as collected when it leaves the device in a way that lets the developer, or partners whose code is in the app, keep access to it beyond serving the request. It also says "You are not responsible for disclosing data collected by Apple" ([Apple](https://developer.apple.com/app-store/app-privacy-details/)).

| Data | What the app does | Answer |
| --- | --- | --- |
| Speech for scoring | `ios/plugins/speech` hands the microphone to Apple's `SFSpeechRecognizer`. Apple may process it on its servers. Verbuzo gets the text, scores it and drops it | Not collected by the developer |
| Record myself | Held in memory for playback, never written or sent | Not collected |
| Text read aloud | Apple's voices on the device | Not collected |
| Progress, notes, own words and texts | On the device; in the person's own device backup if they keep one | Not collected |
| Sync codes and backup files | Made on the device and moved by the person, who copies, shares or saves them | Not collected |
| Crash and usage data | No crash or analytics SDK, and no network request in the app's code. Reports people share with Apple are Apple's | Not collected |
| Tracking | None | No |

`PrivacyInfo.xcprivacy` says the same (nothing collected, no tracking; UserDefaults CA92.1, file timestamps C617.1), and so do `privacy.html` and the listing. Google Play's form declares voice recordings because Google counts data an app hands to another service; the two stores ask different questions. The owner has not settled this answer personally (see CLAUDE.md, "Still open").

**Age rating: 13+.** The questionnaire works out the rating. Apple's two newer questions, Shared Location and Dating and Relationships, stand at No there and are saved (seen on 2 January 2027): the app asks for no location and has no contact between users. So nothing is left to do by 12 January 2027, when Apple wants them answered. The rating is 12+ in Vietnam and Korea, A14 in Brazil, and 12+ on systems before 26.

| Question | Answer | Why |
| --- | --- | --- |
| Alcohol, tobacco or drug use or references | Infrequent | Vocabulary such as wine, rakı and "A beer to start with!", glasses raised in a toast, "I've quit smoking" |
| Profanity or crude humor | Infrequent | A few notes say that a word is also a mild insult; no swear words are taught |
| Cartoon or fantasy violence | Infrequent | In the Japanese folk tale Momotaro fights ogres |
| Realistic violence, weapons, horror, sexual content, nudity | None | |
| Medical or treatment information; health or wellness | None / No | Phrases for a pharmacy or a doctor, no advice |
| Gambling, simulated gambling, contests | None | Weekly challenges are personal goals |
| Loot boxes | No | The daily chest always gives the same 40 XP; nothing can be bought |
| User-generated content, messaging, social media, advertising, shared location, dating | No | Own words and texts stay on the device |
| Unrestricted web access | No | Links go only to the support and privacy pages, email, and Apple's and Google's privacy policies |
| Parental controls, age assurance | No | |
| Made for Kids | No | |

Where alcohol and smoking come up, for the same question on either store (searched in all course files by their English text, 27 December 2026). It is 21 of the 5,388 word and phrase entries, all in the four older courses, some only in an example or a note, plus a few grammar sentences and texts:

| Course | Alcohol | Smoking |
| --- | --- | --- |
| Turkish | Food & Drink: the word *wine*, "We had a glass of wine with dinner". Holidays & Celebrations: "to raise a glass", with *rakı* and "Cheers!" in the note. Text: a wedding toast | "I've quit smoking", "I don't smoke anymore"; grammar and texts: "Smoking is forbidden", "Please don't smoke here" |
| Ukrainian | Eating Out: the word *wine*, "A glass of red wine, please". Problems & Complaints: "we didn't order wine". "Cheers!", "to propose a toast". Text: a wedding toast | A text with house rules: "No smoking on the stairs" |
| Japanese | Slang & Expressions: "A beer to start with!" (the usual first order in an izakaya). "Cheers!". "I don't drink much alcohol". Grammar: "I drink beer, but not wine", "When I drink alcohol, my face goes red". Text: a wedding toast | Eating Out: "non-smoking". "My father gave up smoking last year". Grammar: "You must not smoke here" |
| Arabic | None | "I have to stop smoking"; a sign, "No smoking" |
| English (searched on 2 January 2027) | Only the pair of sounds *wine* and *vine* in the ear training | None |

Nothing shows or recommends drinking or smoking; the smoking lines are about not doing it.

**Export compliance: exempt.** The only encryption is the optional passphrase on a sync code (`js/sync.js`: PBKDF2 and AES-256-GCM through `crypto.subtle`), which WebKit in iOS provides; the app ships no encryption code of its own. Apple asks for no documents when encryption is limited to that within its operating system, so `ITSAppUsesNonExemptEncryption` stays false. The [same table](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/) asks for the French declaration only for encryption beyond the system's own, so Verbuzo is sold in France without one (checked 27 December 2026). Reading WebKit's Web Crypto as part of the operating system is our interpretation. Reassess before adding an encryption library.

**Content rights: no third-party content.** The lessons, dialogues, speeches and stories were written for Verbuzo with AI help. Proverbs and tongue twisters are traditional. Eight texts retell folk tales in simple words (Nasreddin Hoca, Keloğlan, The Mitten, Kolobok, Momotaro, Urashima Taro, Juha, Ali Baba). They have not been compared with published versions. The Inter font is under the SIL Open Font License, whose text ships with it. The human recordings and voice clips in `scripts/voice-samples/` are not in the app.

**Only the owner can say:** the copyright name; the App Review contact; whether they are a trader under the EU Digital Services Act; and any country to leave out. On 27 December 2026 the owner said "I am not a trader". App saved Apple's option "I'm not a trader under the DSA or I don't plan to distribute in the EU", which is one answer for the whole Apple account. Verbuzo is free, with no ads or purchases: ask again before any app on the account earns money.

**Known gaps, open when 1.0.0 went live:** the microphone, scoring, voices and phone interruptions have not been checked on a real iPhone, and no native speaker has reviewed the lessons. The listing and Settings > About the lessons say the second.

---

## 4. Shipping updates
1. Raise the version with `npm version patch --no-git-tag-version` (or `minor`, `major`), and set both `MARKETING_VERSION` lines in `ios/App/App.xcodeproj/project.pbxproj` to the same number. Android builds, `scripts/ios-beta.sh` and the **iOS → TestFlight** workflow read it from `package.json`; the Xcode lines matter only when somebody builds in Xcode by hand. `npm test` fails while they differ. Once a version is approved, App Store Connect only accepts higher versions.
2. Send the tested release changes for review in a pull request. The release coordinator confirms the owner's approval before merging changes to what the public web app offers. Every push to `main` publishes the website. Feature branch builds stay in Actions.
   - **Android:** the build number is the Actions run number, so it always increases. Get the owner's approval for each closed test upload and separate approval for a production release. For a manual upload, use the approved `.aab` from the matching `main` run.
   - **iOS** follows the [beta guide](docs/IOS-BETA.md). When archiving in Xcode manually, set Version to match `package.json` and raise Build above the last Apple upload for this version.
3. If you changed anything visible, make the pictures again: the workflow **Store pictures** (described at the top).
