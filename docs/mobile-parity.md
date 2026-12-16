# Verbuzo on iPhone and Android

Both apps ship the same bundled web files. Capacitor loads them locally, including all four courses, Arabic dialect data, reading exercises, themes, fonts, Support and Privacy. Lessons and local review remain available without a connection. There is no account service in this build.

| Area | Shared behavior | Device differences |
| --- | --- | --- |
| Launch and appearance | Centred yellow V on violet, then the same introduction, themes, text sizes and motion preferences | The launch storyboard and Android system splash render the first image. System bars and display cutouts depend on the OS. |
| Navigation | Home, Learn, Practice, Phrasebook and Me, with Settings in the header | Android Back also handles dialogs and lessons. Both apps keep on-screen controls. |
| Audio | Speed per course, comparison, independent Egyptian and Standard Arabic choices, and a local fallback when available | Installed voices and speech quality differ. Android can open its voice installer directly. On iPhone, download voices from system settings. |
| Speaking | Explicit mic action, permission guidance and scoring, or an in-memory clip for comparison. Egyptian words and dialogue turns request `ar-EG` first. If recognition reports that locale as unsupported, Verbuzo tries `ar-SA` once. This leaves playback voices unchanged. | On each mic tap iOS checks the course language, then speech and mic authorization. An unavailable phone language at startup no longer disables Speak. A failed language check or a three-second timeout lets you retry without activating the mic. Tap again to finish on iOS. Android can detect silence. Recognition may use the device provider's network service. |
| Phrasebook | Saved entries use newest first. Identical save times resolve by entry ID so a transfer gives both phones the same order. | Sharing destinations are supplied by the device. |
| Reminders | Local schedule for up to two weeks, tap to review, cancel in Settings | Delivery time depends on notification permissions, focus modes and battery policy. Android uses inexact alarms. |
| Progress | Local storage mirrored to Capacitor Preferences. Code or file transfer merges after preview. A full backup replaces data only after confirmation. | Each OS supplies the share sheet, destinations, cache retention and optional device backups. |

## Larger windows and Apple Watch

A viewport at least 1000 CSS pixels wide and 520 high uses the existing five links as a side menu. Resizing moves them without recreating the route or input. The reader measures the actual bottom obstruction, so a side menu never pushes its player offscreen. A study session and first-run setup stay centred without the menu. The paired watch can request the Practice menu on an idle iPhone. It cannot select a round, turn on the microphone or mark a word learned.

## Local verification

On a visible, new native navigation the app can start one Preferences read while the screen modules load. The WebView keeps the response in memory until startup checks the local profile and any pending deletion. An interruption drops that response. A rejected early request falls back to a fresh read. Reloads, hidden pages and browsers without native Preferences skip the early request. No timeout counts as an empty profile.

Before opening a native profile, check each store for a pending erase. If a read fails and the other copy appears usable, keep lessons hidden until **Try again** succeeds. A readable local profile can be stale. A native erase marker can be the only record that the owner requested deletion. Exercise both orders in the storage tests. On both simulated phones, open a saved phrase link, withhold the native read, pause, check that neither copy changes, restore access and verify a clean Welcome screen. The browser-only site uses its local store.

The mobile checks hold a required screen module until the bridge has received its first read. Each bridge must reach Welcome with one request and no early progress writes. After three seconds of page time, the first view should appear without another pause and fade. The test advances the page clock while the module is held, checks the first Welcome render for an overlay and taps the Japanese card. Normal launches keep the entrance animation. Other checks begin with only a saved favorite in Preferences or a pending deletion there and an older local copy. Test both waiting and retrying. The interrupted erase must finish before opening the new profile. On WebKit, starting a course in the old document while the new one loads can cause an import failure.

A fresh start keeps the page behind the intro inert. Older WebViews that lack inert support keep the covered controls hidden until the intro closes. Direct links skip the fade. Both browser engines pause the exit animation, tap the screen over Continue and check the keyboard before and after dismissal. A stalled Search link must put **Try again** first in the tab order, then focus Search when the import completes. The Settings check starts with a real navigation so a temporary Home route cannot reintroduce the fade.

Both phone bridges also test a held Preferences read with a fresh profile. The browser check triggers the actual slow-start handler, verifies that the screen accepts a tap at the centre of **Try again** and checks that both waiting and reloading can reach Welcome. The landscape case covers the message that previously fell below the screen. A separate timer test verifies the full 15-second delay and preserves an existing storage error or completed startup.

On a device, keep the app open if a launch stalls. At 15 seconds of page time expect **Still loading…** and a reachable **Try again**. Try larger text, landscape and a small window. A storage error uses its own retry. Confirm the original profile reopens before recording any new progress. These instructions only apply once the loading page itself has loaded.

After checking native progress and pending deletion, fresh Welcome uses the four course summaries. Choosing a card does not load a pack. Continue loads the selection. Changing course in Welcome saves the choice and opens Goal in the same document. The picker and Sync stay unavailable while a native write is being verified. A failed write restores the controls and keeps the selection ready for retry. Check Japanese, go back and choose Arabic. After a failed save, retry, check the speaker choices, then restart from Sound check. The header and sample must both use Arabic. Changing course outside setup and changing the speaker still reload the pack. If a course stalls or fails, **Back to languages** stays available. A late response cannot replace a later selection. The first sync shortcut completes onboarding only once its form opens. If loading fails, **Reload screen** records a one-use flag on that browser history entry. A retry from Welcome can finish setup. A direct Sync link cannot. If the browser blocks history writes, the form can still reopen and setup stays unfinished.

Returning learners with a valid local course and completed setup get parallel preload hints for the entry point and its static imports. The first-paint test compares all four courses. The mobile checks hold the returning learner’s Turkish entry file until the browser requests its phonetics module. Separate fresh-profile tests verify zero course requests through Welcome and a single selected course after Continue. An interrupted request is observed inside the original test response so that the test does not issue a duplicate import in WebKit.

The saved phrase test starts at Share and uses Tab and Shift+Tab without scrolling the page from the test. It checks the center hit point and the whole focus ring between the top bar and the bottom tabs at 320 × 568 and 375 × 615. Both browsers previously placed controls behind the tabs. The shell now accounts for the sticky header, safe areas and bottom bar when scrolling a control into view. Wide windows with side navigation use the existing zero bottom bar height. Full-screen lessons and Welcome keep their own scrolling rules.

The Android and Apple packages use plain modules from the same `npm run build` output. Both builds now hint at the app entry and its static dependencies after the stylesheets and before any inline script can wait for CSS. This lets WebKit fetch startup code while stylesheets arrive. The theme, early progress read and app entry still execute in the same order, including on engines that ignore the hints.

On a fresh profile, both mobile bundles requested 23 JavaScript files through Welcome in Chromium and WebKit. The initial module list shrank from 39 files and 596,343 bytes at `dd8b9f68` to 23 files and 377,081 bytes. These are uncompressed file sizes. The browser limit is 24 requests and the build test keeps startup JavaScript below 400,000 bytes. These checks measure the work after WebKit has a document. Check actual readiness separately.

[Erase recovery](../js/erase.js) loads with the picker. Continue requests the selected course and [study screens](../js/study.js) together. Only a current visit can activate them. A confirmed returning profile gets parallel hints for both sets of modules. Hold the Practice request and repeat with a failed request. On both phones, check that Back preserves a new selection and Reload returns to Goal. With a saved profile and a Settings link, keep the loading screen up until Home can render under Settings. Ignore watch requests while either screen covers Home. After Back, only a fresh Apple Watch request can open Practice.

The four course packs and every screen remain in the Android and Apple packages and in the web offline cache. Once a course is ready, Practice and Review can still open synchronously. Fourteen other routes import their screen code from fixed paths on first use.

An earlier build requested 70 JavaScript files through Welcome. The shared browser test holds Learn during startup, interrupts it with a search and checks the draft and Back action. It also tries a direct link to a saved phrase list, a failed Search import, toolbar focus and a watch interruption. It rejects requests for another course or reading texts during startup. File counts alone do not establish readiness.

Run `npm run check:mobile` to build once, package both phone interfaces and compare them locally. Set `PARITY_SHOTS` to a directory for the Android and iPhone screenshots. The check uses synthetic profiles and does not sign or upload an app.

Use Node 22.12 or newer and install the locked dependencies with `npm ci`. The browser tests use Playwright and Chromium by default. As with `npm run smoke`, use an existing installation or install locally with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`.

For a second rendering check, run `npx playwright install webkit` followed by `MOBILE_BROWSER=webkit npm run check:mobile`. To reuse the bundles from the first check, run `MOBILE_BROWSER=webkit node scripts/mobile-parity.cjs`. Set `SMOKE_WEBKIT` only if you need to specify a compatible Playwright WebKit executable. Chromium uses browser offline mode. WebKit blocks intercepted local files in that mode, so the WebKit check simulates `navigator.onLine` and connectivity events across reloads. Both checks serve only bundled files and reject external requests. Test airplane mode separately on a phone.

- `npm test` checks course data, matching launch artwork, offline voice choices, failed and delayed voice lookups, exact previews, permission races, late recognition results, stop timeouts, transfer compatibility, storage failures, CSV handling, export cleanup and reminder actions.
- [Reminder tests](../tests/reminder-update.test.js) simulate partial schedules, delayed or failed lookups, interrupted cancellation and repeated settings changes. Both apps check the scheduled reminders before replacing a working plan. A scheduling acknowledgement alone cannot confirm that a phone has registered every reminder.
- [Recording tests](../tests/microphone-browser.test.js) simulate a microphone track ending, a recorder stopping on its own and delayed events after a new attempt. An interrupted capture must release its tracks and discard partial audio. [Practice tests](../tests/ui.test.js) use the Egyptian dialogue **Coffee for Two**. [Native tests](../tests/native.test.js) simulate Android and iOS input failures. They check that the app releases the mic, skips automatic dialect retry and accepts a new attempt.
- After `npm ci`, run `node --test tests/patch-ios-speech.test.js` to check both Swift patches on disposable plugin copies. With a Swift compiler, the host replay checks engine creation, voice selection, app interruptions and cancellation. It uses stand-ins for audio and application state. Web-only runs without installed dependencies skip those copies. Confirm [microphone recovery](PLATFORM-COVERAGE.md#microphone-recovery) on real devices.
- The [scoring tests](../tests/scoring.test.js) exercise all four courses with a simulated iOS 15 to 16.3 restriction on regular expressions. The [file tests](../tests/wordlist.test.js) cover erasing during a delayed export and restoring while a share sheet is open. Both use simulated failures and need device checks.
- `npm run parity` builds the web app, syncs the Android project and copies the iOS bundle. It checks each built file against both copies and checks the plugin lists. The test uses different saved phrases in isolated browser contexts at 430 by 932 and 412 by 915 so a two-way merge must preserve both words. Capacitor and microphone calls are simulated.
- Both browser engines also check the iOS bundle at iPad mini, standard and large portrait widths, 1366 by 1024 landscape, a 320-wide split and Mac-sized windows with a pointer and keyboard. They check tab hit targets, focus return, search drafts, a reader resize and refusal to use the microphone for an unsupported language. Simulated watch events exercise the menu shortcut and its rejection during sensitive tasks. Browser tests do not exercise UIKit rotation, native popovers, WatchConnectivity or Mac distribution. Use the [device list](PLATFORM-COVERAGE.md#ipad-mac-and-watch-checks) as well.
- The simulated iPhone lacks recognition for its default language and supports the course languages. Speak must stay usable after an offline launch and reconnect. The Android simulation starts a drill without a speech service, restores it on return and changes availability during a listening attempt and a comparison recording. It also checks the selected Speaking mode. Neither simulation should request microphone access before a tap.
- The device-size checks compare route labels, tab targets, palette and horizontal fit. They change theme and language, reload offline with a network voice selected, exercise both Arabic voice controls, interrupt recording and scoring, check notification denial and cancellation, merge encrypted codes in both directions, reload an iPhone profile after a simulated WebView quota error and retry an erase after simulated native storage failure.
- On both simulated bridges, Tab and Shift+Tab through the four language choices and both actions. Verify the focused control receives a hit at its center without test-driven scrolling. Choose Arabic, continue and go back. With larger text, scroll and tap Japanese. Chromium injects a touch swipe and WebKit scrolls the container programmatically. In the smallest extra-large profile, skip to the summary, page down to the final lesson details and return by keyboard. The later steps scroll as one page to keep text outside buttons accessible. Two additional pairs show Arabic focused at 320 by 568 with normal text and 360 by 760 with extra-large text.
- After the merge, both apps use the same test clock, records and 390 by 844 viewport. The script compares the other 15 pairs of PNGs byte for byte, including the saved phrase list, full-screen Show mode, Arabic audio, offline audio, display settings, reminders, all four setup steps after erase and all five tabs. A mismatch fails the run and identifies the screen. This compares the two packaged apps using one browser engine. Native font rendering, safe areas and permission sheets still need phone checks.
- Chromium repaints full tiles so earlier tabs do not affect antialiasing on card borders. The check still compares each complete PNG byte for byte. Use `PARITY_SHOTS=/tmp/verbuzo-screens npm run parity` to retain the pairs as `ios-<screen>.png` and `android-<screen>.png`. The original-size captures are in `devices/`. Set `SMOKE_CHROMIUM` to use an installed Chromium executable.
- The packaged test also opens the Japanese and Arabic neighbour stories at 320 by 780 with Extra large text. Both the first and last glossary buttons must accept a tap, open the word sheet and allow dismissal without scrolling sideways. On an iPhone, try this at the largest comfortable text size with VoiceOver and in landscape.
- `npm run smoke` walks the website in all four languages. Repeat with `SMOKE_TEXT=xl SMOKE_WIDTH=320 npm run smoke` to exercise wrapping and the reader on a narrow display. Repeat with `MOBILE_BROWSER=webkit` for WebKit. Speech uses a fixed list of seven synthetic voices on both engines. Check real speech separately. `node scripts/voice-smoke.cjs` checks the separate [voice comparison clips](voices.md).

## Device checks

Use a test profile with synthetic progress on each phone. Use the [iOS beta guide](IOS-BETA.md) for the Mac build. Record the app version, build, OS and steps if a check fails. Keep personal recordings, exported files and passphrases private.

1. Launch after installation in light and dark modes. Check the launch mark, safe areas and bottom tabs in both orientations. Enable Reduce Motion, try extra-large text, then check persistent theme and readable status icons after relaunch.
2. Download a voice, set a speed and try normal and slow playback in each course. Check both Arabic varieties, speaker and headphones. Try a lesson and Read & Listen in airplane mode.
3. Open Practice > Speak. Deny microphone access, then grant it in system settings. Tap Next during listening. Repeat with Record myself, switch apps, lock the screen, or interrupt with a call. Verify that the mic indicator goes out, an interrupted clip never plays, and a fresh attempt works. Repeat in a long reading exercise. Try switching apps during permission approval and starting a fresh attempt immediately afterward. Native start events carry no session ID. Verbuzo stops an unexpected start while idle and leaves a newly requested session alone. Verify this timing on each device.
   - In Read & Listen, choose **Coffee for Two** and play Karim. Try scoring the first line and then the first Egyptian word in a speaking drill. Compare on devices with and without Egyptian recognition if available. Check that a denied permission, cancellation or timeout never starts a second recording.
   - Complete a test recording, then interrupt the next attempt by disconnecting a headset microphone. If the phone reports the input ended, check that **Mine** still plays only the previous completed clip. Some phones switch to the built-in microphone automatically. Record which behavior occurred.
4. Enable a reminder and change the time twice. On Android, confirm that enabling study reminders does not ask for special exact-alarm access. Restart the phone and check for one reminder at the last chosen time, allowing for operating system delays. Tap it to open Review, then turn reminders off and check for fresh notifications the next day. Previously delivered notifications can remain in the notification center.
5. Save a different word on each device. Exchange encrypted codes both ways. Verify both words and each device's own settings survive a restart. Share a backup through the system sheet, try cancellation, then import only into a disposable profile. Check that an erased test profile has no reminders or saved progress.

### Android speech service

Use a test phone where the system speech recognition service can be changed. Microphone permission and installed playback voices are separate settings.

1. Open Practice > Speak without a recognition service. Check that scoring is unavailable and that Record myself still works on supported devices.
2. Enable a service in Settings and return to the same word. Verify that the mic button becomes available without restarting the app. No permission prompt or microphone indicator should appear until you tap it.
3. In Practice, select Speaking and a topic. Disable the service and return. Start should be disabled for Speaking and available for other modes. With Speaking selected, restore the service. Check that the chosen topic remains selected and Start works again.

The app keeps the last confirmed state if the service check fails. A later return retries it. A positive check indicates an installed recognizer. The recognizer may still lack the course language or need a connection.

## Recovery and transfer limits

Verbuzo checks pending reminder IDs, messages, review routes and scheduled time markers through the local notification plugin. Android reports its stored schedules. Actual delivery still depends on the phone. If a change fails, earlier reminders may remain active. Check notification access and choose **Refresh reminders** in Settings. The app retries cleanup on the next launch. Switching reminders off requests cancellation even when the pending list is unreadable.

Android routes codes above 128 Ki characters through **Save as file**. This keeps large text out of Android clipboard and share transactions. Smaller codes retain the direct text controls.

On both phones, Verbuzo writes ordinary progress to Preferences in order. If the WebView cannot save, Verbuzo verifies the native copy before removing an outdated WebView snapshot. A later save or pause retries failed writes. Course and speaker changes reload the pack only after a successful save. At startup a readable WebView profile takes priority. If it is absent or damaged and Preferences cannot be reached, **Try again** checks storage before onboarding opens. A force quit can interrupt a pending save. If both copies are damaged, restore a separate backup.

If the WebView runs out of storage, a confirmed sync merge on either phone can use Capacitor Preferences. Verbuzo reads the merged copy back and removes the outdated WebView snapshot before reporting success. A concurrent edit cancels the merge. If the device cannot verify recovery, export a backup before leaving the app. A full backup restore still needs enough WebView space to replace the existing profile. Browser sync also requires local storage.

A confirmed erase blocks further progress writes, waits for outstanding native writes and replaces stored progress with an erase marker before removal. A failed removal prompts for a retry. Reopening the app resumes a marked erase before loading lessons. If the OS denies all storage access, clear the app or site data in device settings. Externally saved files and operating system backups remain under the learner's control.

Starting an erase cancels pending file exports immediately. If writing an export to the app cache takes more than ten seconds after cleanup starts, retry the erase when the phone responds. A restore, sync merge or language reset cancels pending exports of the earlier progress. Verbuzo cannot withdraw a file already given to another app.

### Speech interruption checks

On both simulated phone bridges, a queued Mine tap could replay a private recording after the phone became inactive. The regression test covers both recorder views, a pause before or without a separate state change, a pending microphone request and an interrupted retry. It also covers a visible window losing focus and a hidden document before any native pause. Both must stop an active clip, ignore a queued tap and allow deliberate playback after returning. A microphone grant waits for both app activation and window focus in either order. Hiding the document cancels that request. Only synthetic audio and permission callbacks are used. Test permission prompts and real speakers separately.

On Android, exercise both a temporary pause and a full background transition. A permission sheet can pause the visible app. A grant under the sheet must wait until resume. Full backgrounding cancels the pending grant. Interrupt a live take and check that the track is released, no partial clip survives and the next attempt needs a fresh tap.

Set different Standard Arabic and Egyptian voices and try **فرن** (oven) with autoplay on. The word page, manual playback, speaking drill and Already learned should all request the Standard voice. Verify personal pronunciation overrides with two entries that share a spelling.

Type a phrase in Search and immediately open Settings with the toolbar button. Wait for the results timer. Settings should still be open. Use Back and check the query and results. Repeat in Phrasebook. On a second run reload while in Settings and check focus on the panel heading. Verify the same flow with a Japanese keyboard after composition ends.

With a hardware keyboard, cancel a Japanese candidate using Escape. The dialog should stay open. Hold Escape across an interruption, then return to the app. A fresh press should close only the front dialog and restore focus. Check Android Back separately. Browser checks simulate composition, key code 229, repeats, lost focus, a hidden document and a system interruption in Show mode on both phones and Settings at iPad and Mac sizes. The Node tests cover stacked sheets and leaving a session with unsaved answers. Test physical keyboards and system prompts on the devices too.

Open Practice after a fresh launch without visiting Sound check. Start Listening with a delayed list that lacks the course language. The written word should appear in the same question when playback fails. Answer once and verify the next control. Leave during the lookup and check that a late result cannot overwrite the next card.

Repeat with Hands-free while an English check is still pending. Start the round. The learner should hear the course words without a silent English step. With no English voice installed, both English controls stay unavailable. Change the pause, then install an English voice and return. Check that the original meaning and recall preferences are available again.

Start a voice comparison, then leave the app before the voice list returns. Returning must not restart the sample. Repeat with a microphone tap and deny access. A late speech callback must neither play over recording nor trigger a false missing-voice warning. The iOS system permission prompt can temporarily cover the app. An actual background transition cancels the recording.

In Hands-free, interrupt playback during a spoken word and between words. The round should pause, release the screen wake request and wait for Continue. The paired browser tests simulate both native bridges. Physical phones still need a lock, call and microphone check.

The separate offline voice comparison page uses two human recording excerpts per language outside Egyptian Arabic. Run `node scripts/voice-smoke.cjs` with Playwright and Chromium, then `MOBILE_BROWSER=webkit node scripts/voice-smoke.cjs` with WebKit to check all five pairs, switching during load and interruptions. The test checks playback only. It cannot judge naturalness or change the voices installed on a phone.

### Opening a study reminder

The mobile browser test uses a reminder scheduled by the app. Each simulated phone bridge holds one action until the page registers its listener. A tap during restart must open Review. The next ordinary restart and a dismissal must both leave the learner on Home. The browser test starts each attempt on Home, so a leftover Review address cannot pass it. Native delivery from a closed app still needs a [device check](PLATFORM-COVERAGE.md).

### Additional Apple simulator checks

The [iOS workflow](../.github/workflows/ios.yml) tests the helper with local fixtures before building an unsigned Debug app on a disposable GitHub-hosted Mac. It boots a fresh iPhone 14 Pro Max simulator, installs Verbuzo and runs a launch and a relaunch. Before booting, the workflow saves the new iPhone’s identifier. Even after a boot timeout, it checks the runtime, unique identifier, model and current run’s name before cleanup. If they disagree, cleanup fails and leaves the simulator alone. Otherwise it attempts removal even if shutdown times out. An interrupted or cancelled job can still leave a simulator until GitHub discards the runner. Packaging requires a successful build. A failed iPhone launch still fails the job but allows independent packaging, iPad and watch checks to proceed. Inspect each step when using an artifact.

The helper reads the compiled app manifest and resources. It requires one programmatic `App.SceneDelegate`, the launch artwork in `LaunchScreen.storyboardc` and no main window storyboard. The old generic controller and Verbuzo’s custom controller had separate startup paths. Package inspection can catch a stale path. It cannot measure how many controllers ran or how long a physical phone took to open.

The same job then checks that the app targets both iPhone and iPad and runs it twice on a fresh iPad mini or standard iPad. An iPad failure fails the job but still allows the standalone watch check to run. If the runner lacks a compatible watchOS runtime or model, it warns and skips the watch check. The earlier artifact alone cannot confirm either result.

Each launch must return a new process ID with the expected executable still running after eight seconds. The updated check also requires the Welcome screen and an interactive **Continue** button on fresh iPhone and iPad simulators. This extra check runs only in iOS Simulator Debug builds. The readiness result must match both the unique launch attempt and its process ID. A final process check must still find the same executable path before reporting the Welcome time, even if the reading exceeds eight seconds. If the process disappeared or changed, record the attempt as unverified. If the simulator launch command times out without a confirmed process ID, the helper can report an unverified marker but cannot attribute its time to the launch. An earlier result cannot satisfy a relaunch. The standalone watch check covers process survival only.

On iOS, the three-second splash timer can expire before WebKit has a document. After 3.5 seconds, a foreground window still waiting for the first page title can show **Opening Verbuzo…**. The first page reports when the splash releases input, including after a delay past 5.5 seconds. If input goes away again the note disappears. The label ignores touches. Leaving the app or switching to another window hides it. When a foreground window regains focus before its first title arrives, it checks the original wait again. An event from a different window cannot show the message. On return the same message can reappear if that first page is still loading without a title. The initial 3.5 second wait runs only once. A title, load completion, failed load or scene disconnect ends observation, even while inactive. This adds feedback without reloading, extending the splash or changing the eight-second requirement. The shared page normally shows the loading message after 1.6 seconds. The page declares its title after the initial theme script, so a blocking stylesheet cannot abandon the native message before the loading screen can render. The browser regression holds the main stylesheet and checks the title before and after release. A local main-frame script translates the time remaining at document start into the page’s monotonic clock. The page checks this deadline when showing the loading screen and when revealing the first view. It skips a second entrance after three seconds even if the wait crossed that mark during a stylesheet or progress read. A clock change can affect the animation. It cannot complete setup, bypass a profile read or mark a launch as ready. The 15-second recovery timer still starts in the page.

A short-window Chromium run also found that a second heading focus could overtake a learner moving to the first lesson button. The router now handles each step once. The mobile test checks immediate focus movement after a step change, plus a reload directly into Goal. Both simulated phone bridges use the same code.

The Debug probe checks the Welcome heading, all four enabled language choices and Continue on the standard simulator sizes in the web view after the intro closes. It checks which element would receive a tap at each center. A fully transparent control or parent during the entrance animation cannot count as ready. Before evaluating the page and on receiving the reply, the probe checks that the same web view remains attached, visible, interactive and on the loaded local document. The window must be key, visible, interactive, in a foreground-active scene and free of a covering presentation. Capacitor can disable native input while the splash covers an otherwise ready page. The probe samples every 200 ms with up to twelve 40 ms checks for a short transition. From 7.6 to 8 seconds, it also uses 40 ms checks for any pending state, including loading or a disabled splash. A reply received after the deadline remains late. The workflow emits one error per failed readiness check and a count at the end. The simulator writes the attempt ID, process ID, current stage and elapsed milliseconds to its cache. The same atomic snapshot includes the first observation of each earlier stage. A valid report includes `appeared` exactly once. Timings cannot go backwards or rewrite a previous observation. A slow launch command can finish after Welcome. Its earlier observations still appear in the report. Each stage is reported once. These are sampled times since controller creation. A stage can finish between samples. Only the current `ready` result can pass. Readiness must occur within eight seconds of controller creation on the app’s monotonic clock. The host checks process survival eight seconds after the simulator answers. It can wait another 45 seconds for a matching result if the controller started later. This wait cannot turn a slow app into a pass. The probe reports fixed stages for navigation, loading, the intro and each visible control. It never includes page text or URLs. A readiness failure still allows an independent relaunch measurement after a successful process check. The combined launch command includes simulator work. Test an actual tap, native overlays and VoiceOver separately.

The probe requires document focus. A delayed result must still belong to the same key window, scene and local page. The initial entry may acquire the Welcome fragment while a successful probe is pending. Other route changes require a fresh check. Both browser suites tap a language at the first successful sample, interrupt a held Continue and change courses during a delayed speaker save. Repeat these checks on a phone, including an assistive activation after returning.

On Welcome, select Japanese and hold Continue. Interrupt the app and return. Start a second touch on Arabic before releasing the first finger. The old press must leave setup open without saving. If the system cancels the first touch, the fresh tap should still select Arabic. Repeat with a keyboard and VoiceOver. The browser checks simulate overlapping contacts and WebKit’s translated mouse click. Physical touch and assistive input still need device checks.

The opt-in simulator build also records eight optional observations on that same monotonic clock. They cannot replace the Welcome check. The three document callbacks are restricted to the local main frame in an isolated WebKit content world. Times are when the controller receives each callback. Do not subtract them to estimate CPU time.

| Observation | Meaning |
| --- | --- |
| `load-request` | The controller is about to call Capacitor’s loading method. |
| `navigation-policy` | Capacitor received the first navigation decision request for this web view’s local main frame. The observer leaves the decision to Capacitor. |
| `asset-route` | The entry request reached the router on the main thread. Omitted when routing off that thread. |
| `asset-request` | The controller received the existing notification on the next turn of the main queue. The original router resolves every path. |
| `early-document` | The controller heard from a document-start script registered before Capacitor installed its bridge scripts. |
| `document-start` | The controller heard from the document-start script registered after the bridge scripts. |
| `document-end` | WebKit ran the document-end script. Imported modules may still have work to do. |
| `load-finished` | The first poll after appearance that saw the local WebView finish loading. |

The Debug simulator can include a pair of controller measurements in the final ready report. If the view appeared before `asset-request` and `early-document` followed, `poll-count` gives the number of existing Welcome checks completed between those callbacks. `poll-gap` is the longest interval in milliseconds, including the wait before the first check and after the last. Ties use callback order. Zero checks means the gap spans the whole interval. Missing measurements are unknown.

Gaps near the usual 200 ms interval during a long wait show that the app kept checking. A long gap can include scheduling delays or work inside a check. Compare with Instruments before attributing a delay to the app or WebKit. This observation adds no timers or extra file writes and cannot change the eight-second limit.

A final ready report can also carry `web-clock N` with the first `early-document` sample. The isolated script reads the page's own `performance.now()` before posting that message. The reader accepts whole milliseconds from 0 through 60,000 and requires the matching native observation. This clock starts at the page time origin. The native series starts at controller creation and includes delivery to the main actor. Record the two separately. Neither the optional value nor its absence changes the eight-second limit. An invalid marker fails validation.

The first document script registers a one-time listener for `DOMContentLoaded` in the isolated WebKit world. On some WebKit builds the navigation entry only becomes available after the first script. The same document can then report `web-response-start` or `web-response-end`, or both in that order, followed by `web-response-clock` and the original `web-clock`. A zero or submillisecond response time is omitted. A custom scheme may omit either or both values. The two clock readings and the response times share the page time origin. They are whole milliseconds bounded to 60 seconds. A second navigation cannot complete an earlier sample. No URL, headers or resource metadata are sent.

When both response times are available, subtract start from end. Rounded values can coincide. When only the end is available, compare it with the initial page clock. The response can finish after the first script starts. Use the second clock to check when WebKit was sampled. Keep missing values blank. The first control still has to pass the same visibility, foreground, process and eight-second checks.

Capacitor currently serves the entry file synchronously. For a main-thread request, the time from `asset-route` to `asset-request` includes that work and any wait for the queue. It provides an upper bound, rounded to milliseconds. The gap to `early-document` includes WebKit startup and message delivery. The two document-start callbacks can arrive together even if their scripts ran at different times. Keep the observed order and omit missing or reversed intervals. None of these diagnostics can make a late launch pass.

When the loading page is still present, use the fixed phase codes to narrow the search. The code records where the app was observed, without logging settings, course names, progress, URLs or errors. Slow-load recovery does not change the eight-second readiness limit.

| Last phase | What was happening |
| --- | --- |
| `blocked` | The opening label is still visible, a presentation covers the page, or the web view is hidden, transparent or has native interaction disabled. A visible DOM alone cannot establish readiness. |
| `intro` | The loading page exists and there is no recognized app phase yet. The early native read may already be running. |
| `storage` | The app is checking local progress and the native mirror. |
| `erase` | A previously requested deletion must finish before lessons can open. |
| `course` | The app is waiting for the selected course. |
| `render` | The course loaded and the app is preparing the first screen. |
| `handoff` | The screen was rendered and the loading overlay is still present. |

| Simulator | Workflow step limits | Limit per `simctl launch` command |
| --- | --- | --- |
| iPhone 14 Pro Max | 2 minutes to create, 12 to boot, 5 to install, 12 for both launches, 3 to clean up | 240 seconds |
| iPad | 28 minutes for the whole step | 240 seconds |
| Apple Watch | 22 minutes for the standalone step | 120 seconds |

These limits bound a stalled runner. A launch command taking more than eight seconds still warrants investigation. Record simulator overhead separately and time the first usable screen on hardware.

#### Recorded runs

[Run 49914550241, attempt 2](https://github.com/ammarhijran/language/actions/runs/49914550241/attempts/2) at `5849b6c9` built the iOS and watchOS simulator products. Welcome exceeded eight seconds on both first launches. The iPhone 14 Pro Max took 16.271 seconds and the iPad mini A17 Pro took 14.147 seconds. Their first script messages arrived at 14.641 and 13.173 seconds. The iPad reopened in 3.057 seconds. Both standalone Apple Watch launches passed. The iPhone device list timed out before relaunch, so there is no iPhone reopen measurement. The helper now retries that read once, rechecks identity and keeps any earlier failure. The original attempt had no Mac runner.

[Run 49907104845](https://github.com/ammarhijran/language/actions/runs/49907104845) at `dd8b9f68` is the baseline before deferring the study screens and speech engine. Both first launches missed the eight-second target on iOS 26.5. Both relaunches and the independent watchOS 26.5 launch checks passed.

| Simulator | First script | Interactive Welcome | Interactive on reopen |
| --- | ---: | ---: | ---: |
| iPhone 14 Pro Max | 8.576 s | 9.865 s | 3.815 s |
| iPad mini A17 Pro | 13.225 s | 14.473 s | 4.149 s |

The iPhone files matched the [previous simulator build](https://github.com/ammarhijran/language/actions/runs/49894860315), where the first launches took 19.804 s and 27.059 s. Only the watch debug library differed. Compare repeated launches on the same hardware before attributing a timing change to code. Keep the real four-card and Continue checks, including focus, visibility and the original eight-second limit.

[Run 49875975203](https://github.com/ammarhijran/language/actions/runs/49875975203) at `52cf19bf` built the iOS app. Both first launches exceeded eight seconds. Both relaunches passed. These readings predate the response timing fields.

| iOS 26.5 simulator | Asset request callback | Earliest document callback | WebKit page clock at that script | Welcome | Relaunch |
| --- | ---: | ---: | ---: | ---: | ---: |
| iPhone 14 Pro Max | 5.114 s | 12.590 s | 7.419 s | 14.260 s | 4.793 s |
| iPad mini A17 Pro | 5.161 s | 11.978 s | 6.791 s | 13.820 s | 5.043 s |

The controller waited 7.476 s on iPhone and 6.817 s on iPad between the asset request callback and the first document callback. The second document-start callback followed 8 ms and 3 ms later. These intervals do not isolate script execution or delivery time. Both first runs had already missed the target before the earliest callback. The standalone Apple Watch Series 6 simulator stayed open through both eight-second samples. All 122 web assets and the Capacitor configuration matched Android build 403.

[Both attempts](https://github.com/ammarhijran/language/actions/runs/49866436535) for `2b97d1f2` ended before a Mac runner became available. Neither attempt supplied an app timing.

[Run 49862751634](https://github.com/ammarhijran/language/actions/runs/49862751634) at `09374b34` could not get a hosted Mac runner. It produced no launch results. The post-boot inventory retry passed the local timeout and identity tests. Recheck on a Mac with a fresh iPad simulator.

[Run 49857144761](https://github.com/ammarhijran/language/actions/runs/49857144761) at `c86654df` loaded voices on demand. The iPhone 14 Pro Max first reached Welcome in **10.955 seconds**, missing the eight-second target. Relaunch passed at 3.468 seconds. The first document message arrived after 9.800 seconds, with 1.155 seconds left until Welcome. This run cannot establish how much time voice lookup saves. Measure the first successful tap and first playback separately on hardware.

The iPad mini A17 Pro booted, then the 60-second device list query timed out before installation. Both launch times are unverified. The helper at that stage retried the post-boot read once and rechecks the temporary device before proceeding. A standalone 40 mm Apple Watch Series 6 simulator kept Verbuzo running for eight seconds on both starts. Delivery to a paired phone remains unverified.

The following two measurements precede the change to load the Apple voice list on demand. The eight-second limit applies to each launch independently. Both Apple Watch Series 6 simulators kept the process open eight seconds after each launch.

| iOS 26.5 simulator build | iPhone 14 Pro Max first / reopen | iPad mini A17 Pro first / reopen |
| --- | --- | --- |
| [`d838be5e`](https://github.com/ammarhijran/language/actions/runs/49844275285/attempts/2) | 11.962 s / 5.289 s | 4.729 s / 5.653 s |
| [`ff455de2`](https://github.com/ammarhijran/language/actions/runs/49832091267) | 13.865 s / 3.453 s | 10.435 s / 4.742 s |

At `d838be5e` the first job could not obtain a Mac runner. On the retry, the first iPhone asset request was observed at 4.314 seconds, followed by the isolated document message at 10.407 seconds. The page clock read 6.087 seconds at that message. Welcome followed another 1.555 seconds later. Delaying the speech plugin call removes work after the document starts. Measure the earlier WebKit interval independently, keeping the same readiness test. On a physical phone, also measure the first successful language selection from the app icon.

[Run 49822462297](https://github.com/ammarhijran/language/actions/runs/49822462297) at `f5669b93` took 12,381 ms on a fresh iPhone 14 Pro Max and 21,208 ms on a fresh iPad mini A17 Pro. Both missed eight seconds. Relaunches took 4,359 and 3,688 ms respectively. The watch process stayed open twice. These results predate the separate WebKit clock and focus checks.

[Run 49758697538](https://github.com/ammarhijran/language/actions/runs/49758697538) at `27af2f83` missed the eight-second limit on the first iPhone 14 Pro Max launch. Welcome took 8,956 ms on first opening and 2,274 ms on relaunch. On iPad mini A17 Pro it took 5,746 ms and 2,211 ms. The standalone watch process survived both attempts. All 122 packaged web files matched between Android and Apple.

On the first iPhone attempt, the local routing observation preceded its next main-queue callback by 1 ms. The earliest document message arrived 4,873 ms later. The second message arrived another 16 ms later, with 616 ms remaining until interactive Welcome. These observations include scheduling time. They cannot isolate WebKit internals. This baseline predates the fix for the loading message during a delayed stylesheet or a window change. The message alone never passes the launch test.

[Run 49752404897](https://github.com/ammarhijran/language/actions/runs/49752404897) at `2e247fc8` verified the same app process for all four Welcome readings. The first iPhone 14 Pro Max opening missed eight seconds. Its queued router notification arrived at 3,983 ms and the first document callback arrived at 9,830 ms. Welcome followed 454 ms later. The iPad mini passed both checks. The standalone watch stayed open twice. All 122 web files matched the Android build. This run predates the earlier preload hints and the two extra timestamps.

| Simulator | First Welcome | Relaunch |
| --- | ---: | ---: |
| iPhone 14 Pro Max | 10,284 ms | 1,901 ms |
| iPad mini A17 Pro | 6,404 ms | 3,746 ms |

[Run 49732948784](https://github.com/ammarhijran/language/actions/runs/49732948784) at `918a4363` missed the eight-second target on both first launches. Both relaunches passed. The controller observed a gap of 6,922 ms on iPhone and 6,477 ms on iPad between the first local asset request and the first document callback. These values include scheduling delays. The probe cannot separate file handling from WebKit work. Earlier runs checked the final process identity only for on-time readings.

| Device | Attempt | First asset request | First document callback | Welcome |
| --- | --- | ---: | ---: | ---: |
| iPhone 14 Pro Max | First | 4,730 ms | 11,652 ms | 13,127 ms |
| iPhone 14 Pro Max | Relaunch | 1,295 ms | 3,265 ms | 4,046 ms |
| iPad mini A17 Pro | First | 4,719 ms | 11,196 ms | 12,359 ms |
| iPad mini A17 Pro | Relaunch | 1,361 ms | 3,528 ms | 3,874 ms |

All times in the table start at controller creation. The independent watch process survived both probes. Paired watch actions and the first successful tap on physical hardware still need testing.

[Run 49728421161](https://github.com/ammarhijran/language/actions/runs/49728421161) at `0f682bcd` missed eight seconds on both first launches. The iPhone 14 Pro Max and iPad mini controllers received the first document callbacks at 22.177 and 16.380 seconds. Welcome passed the control checks at 23.908 and 17.640 seconds. Both relaunches met the deadline at 4.864 and 7.809 seconds. The standalone watch process stayed open twice. These measurements predate the native wait hint and the extra samples near eight seconds. Neither change addresses the delay before WebKit receives the first page.

[Run 49720139986](https://github.com/ammarhijran/language/actions/runs/49720139986) at `0aa78b3e` checked all four language choices. On iPhone 14 Pro Max and iPad mini, first navigation observations arrived at 6.519 and 3.024 seconds. First local asset observations arrived at 8.727 and 4.789 seconds. The controller received the first document callbacks at 20.955 and 11.325 seconds. Welcome missed eight seconds on both first launches (22.236 and 13.200 seconds). Relaunches passed at 5.667 and 5.495 seconds. These times include simulator scheduling. The standalone watch process survived both checks. Physical device timings and paired actions remain open.

[Run 49709323428](https://github.com/ammarhijran/language/actions/runs/49709323428) at `538f4e1b` checked only the first language. On iPhone 14 Pro Max and iPad mini, first document callbacks arrived at 11,514 and 11,678 ms. Welcome took 13,019 and 13,869 ms. Both first launches missed eight seconds. Relaunches passed at 5,428 and 5,227 ms. This run predates the navigation observation and the check for all four languages. Physical tap timing is still unknown.

[Run 49698926164](https://github.com/ammarhijran/language/actions/runs/49698926164) at `ef6bf1f1` predates the course deferral. The iPhone 14 Pro Max reached Welcome at 8,039 ms, after an unready heading at 7,828 ms. The iPad mini reached Welcome at 15,149 ms. Both failed the eight-second target. The first document callbacks arrived at 6,926 and 13,313 ms, so the iPad already exceeded the target before the page could render. Both relaunches passed at 3,120 and 6,737 ms. The unpaired watch checks passed. Recheck the first actual tap on hardware.

[Run 49684774462](https://github.com/ammarhijran/language/actions/runs/49684774462) at `65d6b13c` failed the first iPhone 14 Pro Max launch on iOS 26.5. The app requested the page at 232 ms, received document start at 9,812 ms and reached Welcome at 10,761 ms. On iPad mini the corresponding times were 180, 7,067 and 7,702 ms. Both relaunches passed, as did both unpaired watch process checks. The first iPhone callback was already beyond eight seconds. That observation motivates measuring the earlier local page request. It cannot isolate the cost of WebKit from simulator scheduling.

[Run 49672802338](https://github.com/ammarhijran/language/actions/runs/49672802338) at `51ee05d7` is the single-window baseline before deferring secondary views. On iOS 26.5, the iPhone 14 Pro Max reached Welcome at 10,248 ms on first launch and 4,655 ms on relaunch. The iPad mini took 12,939 ms and 5,996 ms. Both first launches failed. Both unpaired Apple Watch process checks passed.

[Run 49657588248](https://github.com/ammarhijran/language/actions/runs/49657588248) at `561ee326` is the baseline before removing the Main storyboard. With course preloading on iOS 26.5, the iPhone 14 Pro Max reached Welcome in 15,730 ms and 3,885 ms. The iPad mini A17 Pro took 18,545 ms and 4,159 ms. Both first launches missed eight seconds. The first observations of loading and the intro were 2,234 ms and 13,981 ms on iPhone, 1,526 ms and 17,145 ms on iPad. The samples do not isolate the cause of the delay.

[Run 49656360465](https://github.com/ammarhijran/language/actions/runs/49656360465) at `a12e91cf` added visibility checks for transparent controls. The iPhone 14 Pro Max took 18,361 ms and 5,575 ms. The iPad mini A17 Pro took 12,573 ms and 9,000 ms. Only the iPhone relaunch passed. Different hosted Macs can give different timings. Repeat on the same hardware before attributing a change to a specific patch.

[Run 49642260931](https://github.com/ammarhijran/language/actions/runs/49642260931) at `bc632bed` tested the overlapping Preferences read on iOS 26.5. The iPhone 14 Pro Max reached Welcome at 27,514 ms, then 4,821 ms. The iPad mini A17 Pro took 12,504 ms, then 5,631 ms. Both first launches missed eight seconds. The iPhone last reported `handoff` at 26,042 ms and the iPad reported `course` at 11,409 ms. The old single observation could miss earlier stages. The simulator and [Android build 371](https://github.com/ammarhijran/language/actions/runs/49642260978) matched across 122 bundled files. The unpaired 40 mm watch passed both process checks.
[Run 49634761671](https://github.com/ammarhijran/language/actions/runs/49634761671) at `b1837942` is the baseline before overlapping the native read with module loading. On iOS 26.5 the iPhone 14 Pro Max reported `storage` at 11,536 ms, then `course` at 31,361 ms. Welcome took 32,766 ms and 4,367 ms. The first iPad mini A17 Pro launch last reported `storage` at 18,136 ms without a ready result. Relaunch took 15,570 ms. Shutdown later timed out. Only the iPhone relaunch met the limit. These observations do not measure Preferences in isolation. The unpaired Series 6 passed both process checks. The 122 web files matched [Android build 370](https://github.com/ammarhijran/language/actions/runs/49634761676).

[Run 49626748796](https://github.com/ammarhijran/language/actions/runs/49626748796) at `4b8ffd8e` failed after restoring plain modules. On iOS 26.5 the iPhone 14 Pro Max last reported the intro on first launch. Welcome took 34,223 ms on relaunch. The iPad mini A17 Pro measured 31,559 ms and 7,066 ms. Only the iPad relaunch passed. The standalone Apple Watch Series 6 passed both process checks. The 122 web files matched [Android build 369](https://github.com/ammarhijran/language/actions/runs/49626748303). This run predates the detailed phase codes. It cannot identify the cause of the stall.

The [compact trial](https://github.com/ammarhijran/language/actions/runs/49621695731) at `574d65c2` cut the initial request count from 70 to 13 in the iPhone browser fixture. The iPhone 14 Pro Max and iPad mini A17 Pro simulators on iOS 26.5 both failed to confirm Welcome on first launch. The last recorded stage was the intro. The iPhone relaunch reached Welcome in 15,783 ms and failed the eight-second limit. The iPad relaunch passed at 4,942 ms. The unpaired watch passed both process checks. All 40 packaged files matched [Android build 368](https://github.com/ammarhijran/language/actions/runs/49621695719).

The default build returned to the previous packaging. A single run on each hosted Mac cannot show whether packaging caused the slower result. The previous first launches also exceeded the target. Compare the two revisions on the same device using the same fresh profile and the same screen readiness test. Keep the compact build isolated in a disposable checkout if repeating the comparison.

[Run 49615701325](https://github.com/ammarhijran/language/actions/runs/49615701325) at `55ffa224` is the **baseline before startup optimization**. On both iOS 26.5 simulators, Welcome took longer than eight seconds on first launch and passed on relaunch. The app measured readiness from controller creation. The host measured each launch command separately.

| Simulator | Launch | Command | Welcome ready | Result |
| --- | --- | ---: | ---: | --- |
| iPhone 14 Pro Max | First | 1.2 s | 10,646 ms | Failed |
| iPhone 14 Pro Max | Relaunch | 5.2 s | 4,064 ms | Passed |
| iPad mini A17 Pro | First | 10.1 s | 16,244 ms | Failed |
| iPad mini A17 Pro | Relaunch | 11.7 s | 4,623 ms | Passed |

On first launch the probe observed loading, then the intro at 9,082 ms on iPhone and 14,377 ms on iPad. Both had already exceeded the limit by then. The standalone Apple Watch Series 6 (40 mm) on watchOS 26.5 passed both process survival checks. Its commands took 4.1 s and 2.8 s.

The simulator artifact passed validation, including the embedded watch app. All 122 bundled web file hashes matched [verified Android build 367](https://github.com/ammarhijran/language/actions/runs/49615701125). Repeat the checks on a new build to measure the effect of startup changes.

[Run 49612904413](https://github.com/ammarhijran/language/actions/runs/49612904413) at `bd633b0d` **failed to confirm Welcome** on the iPhone 14 Pro Max simulator running iOS 26.5. The first launch command took 1.5 seconds. The process survived eight seconds and the view appeared, but the check saw no ready result. The old helper sampled once on the host clock and stopped after that failure. It could not identify the last loading stage. The relaunch, iPad and watch checks did not run. The [Android build](https://github.com/ammarhijran/language/actions/runs/49612904468) passed. Its APK signature verified and all 122 web files matched the pinned source.

[Run 49607532322](https://github.com/ammarhijran/language/actions/runs/49607532322) at `8d6a18d8` **failed on iPad**. The iPad mini A17 Pro running iOS 26.5 booted and installed the app, but the first launch command reached the previous 120-second limit. Neither iPad launch was verified. On the iPhone 14 Pro Max with iOS 26.5, the combined launch and relaunch step passed in 152 seconds total. The standalone Apple Watch Series 6 (40 mm) running watchOS 26.5 passed both checks. Its launch commands took 5.3 and 6.2 seconds. This run predates the Welcome check.

Earlier runs below also checked process survival only.

[Run 49457026913](https://github.com/ammarhijran/language/actions/runs/49457026913) verified the iPhone 14 Pro Max process twice. On the iPad mini A17 Pro simulator the first launch command timed out at 45 seconds. That run established neither a responsive iPad screen nor a watch launch.

[Run 49459945454](https://github.com/ammarhijran/language/actions/runs/49459945454) subsequently passed launch and relaunch on iPhone 14 Pro Max and iPad mini A17 Pro with iOS 26.5 and Apple Watch Series 6 (40 mm) with watchOS 26.5. The iPad relaunch command took 9.2 seconds. The run used revision `783826d5`, before the speech interruption changes.

[Run 49553180330](https://github.com/ammarhijran/language/actions/runs/49553180330) passed launch and relaunch at `38e69374` on the same iPhone, iPad and unpaired watch models and OS versions. Both iPad commands triggered warnings at 9.2 and 12.3 seconds. These include simulator overhead. Time the first usable screen on an iPad before attributing a delay to the app. The [Android run](https://github.com/ammarhijran/language/actions/runs/49553180329) also passed. A comparison of the extracted APK and iOS simulator app at that revision found 122 matching web files.

[Run 49591000207](https://github.com/ammarhijran/language/actions/runs/49591000207) at `9e573646` passed the iPhone and watch process checks. The watch relaunch command took 12.5 seconds. The iPad step stopped in a path test before opening an iPad. On macOS, `/tmp` links to `/private/tmp`, so the parent directory resolves to `/private`. The helper tests now create their own symlinks, check an actual root reference and run as a separate step before the build.

#### Repeat the checks locally

The helper uses installed runtimes and removes only simulators it creates. It does not pair devices or upload files. Check actual taps, watch communication, microphone access, speech quality and Mac availability separately.

Run `python3 -B scripts/test_check_simulators.py` on any development machine to exercise simulated paths, inventories, launch results and cleanup. With Swift installed this includes [the host poll test](../scripts/test-welcome.sh). The test uses controlled platform callbacks and the app’s Swift poll and marker writer. On a Mac with the iOS and watchOS platforms installed, use the same checkout for these commands.

```sh
bash scripts/ios-beta.sh simulator
python3 -B scripts/check_simulators.py ipad
python3 -B scripts/check_simulators.py probe-watch
# Only when the probe prints "available"
python3 -B scripts/check_simulators.py watch
```

The helper uses the local beta script's `~/Library/Developer/iOSBetas/com.ammarmahdi.lisan/Simulator` directory by default. The GitHub Actions workflow builds in `build/` instead. If you override `PHONE_SIMULATOR_DERIVED_DATA`, export the same absolute directory for the build and the checks. An explicit path to the parent `App.app` as the final argument overrides both defaults, including for `watch`. Use the path printed by the build to avoid testing a previous checkout. The helper never searches other build folders.
