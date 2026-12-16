# Working notes for this repository

The [README](README.md) introduces Verbuzo. These notes cover development, regression checks
and the handoff for the next task. See [platform coverage](docs/PLATFORM-COVERAGE.md) for
the difference between branch behavior and earlier builds.

## What it is

Verbuzo (called Lisan, then Four Tongues, until 29 November 2026): a zero-dependency PWA (plain ES modules, no build
step for development) wrapped with Capacitor for Android and iOS. Four language packs — Turkish, Ukrainian, Japanese, Arabic (MSA and
Egyptian) — under `js/languages/<code>/`, built with `makePack()` in `js/languages/common.js`.

## Reproducing changes

- Use Node 22.12 or newer. `npm test` runs without an install. For the native projects, `npm ci`
  installs the locked dependencies and patches both iOS speech plugins. Verify the patches with
  `node scripts/patch-ios-speech.mjs --verify`.
- Use plain modules for the shared Android and Apple build. The compact trial at
  `574d65c2` remains in Git for comparison. Both first launches failed and the iPhone
  relaunch exceeded eight seconds. Recheck real devices before reconsidering it.
- For mobile changes, compare the two native web bundles with `npm run check:mobile`, then
  `MOBILE_BROWSER=webkit npm run check:mobile`. See [setup](docs/mobile-parity.md#local-verification)
  for Playwright and the limits of the simulated native services.
- `npm run smoke` — every screen in all four languages (about a minute each). For layout changes
  also `SMOKE_WIDTH=320 SMOKE_TEXT=xl npm run smoke <code>`.
- `npm run monkey` — random clicking; worth running after a batch of features.
- `npm run words` — no word cut in two by the layout, every language at 320 to 1000 px and
  text sizes m, l, xl (about five minutes). Run it after any change to widths, grids or type.
  Running it beside the monkey run needs separate ports (`WORDS_PORT=8180`, `MONKEY_PORT`); both
  default to 8178. Smoke also checks Quick recall (reveal, next, schedules unchanged) in each language.
- A new file under `js/` or `css/` must be listed in `sw.js` (a test enforces it).
- A new exercise type must be mapped to a skill in `js/skills.js` (a test enforces it).
- A new achievement changes the count asserted in `tests/game.test.js` and quoted in the README.
- User-visible changes get a line in `CHANGELOG.md`; features worth finding get an entry in
  `js/views/help.js` (Tips) and, sparingly, in `js/news.js` (bump its `id`).

## How changes are verified

Unit tests cover the pure logic. Behaviour is checked with short Playwright scripts against
`npm start` (speech synthesis stubbed, `serviceWorkers: 'block'`, state seeded in
`localStorage['lisan:v1']`). That proves the right text reaches the voice and the screens work; it
does not prove how a real phone voice sounds. Say so when reporting anything about pronunciation.

Emulating a touch phone (`isMobile`, `hasTouch`, 320 px, text size `xl`) has found layout bugs the
desktop viewport missed. Use it for anything with wide content in narrow columns.

## Current review and next checks

- At [`0f682bcd`](https://github.com/ammarhijran/language/actions/runs/49728421161)
  both first document callbacks arrived after the deadline. Check the native
  wait and the page clock separately. The wait hint only changes presentation.
  Keep the eight-second gate on the actual reply, including at 8,001 ms.
- On Welcome, a tap can restore focus after pointerdown. Check focus at click
  and invalidate held presses when input is interrupted. Run the intro fade,
  interrupted input and delayed speaker save cases in both browser engines.
  A save from a dismissed Goal screen must leave the new selection alone.
  Keep the optional WebKit page clock separate from native launch times.

- On Welcome, a shared button name can cross steps. Let the router put focus
  on the new heading once. The 320 by 568 test at extra large text caught a
  delayed second focus taking the user off the lesson button.

- In the [four-language baseline](https://github.com/ammarhijran/language/actions/runs/49720139986)
  at `0aa78b3e`, Welcome took 22.236 s on iPhone and 13.200 s on iPad. The first
  document callbacks already exceeded eight seconds. Relaunches passed. Compare
  the first launch and relaunch separately. The native opening label only gives
  feedback and cannot satisfy the readiness check.
- The intro must own input until it is removed, including on the last frame.
  Check a tap over Continue, a direct Settings launch and Tab during a stalled
  Search import. Retry must remain reachable before the toolbar. Verify Loading…
  with animations disabled and in short windows. Run the host Swift cases with
  `sh scripts/test-welcome.sh` and verify real splash dismissal on Apple hardware.
- The first language could be usable while the footer covered later choices. Require
  all four on standard simulator profiles. On narrow windows use Tab and Shift+Tab
  without scrolling the test target into view. Check a touch after scrolling as well.
  Keep later setup steps in the page scroll. A nested summary can hide non-interactive
  text from a keyboard even when every button passes the focus test.

- The review branch uses the same web app on Android, iPhone and iPad. A wide, tall window
  moves the tabs to the side. The iOS target opts into Designed for iPad on Apple silicon.
  Test the iPad app on an actual Mac and check store availability separately.
- The [Apple Watch companion](ios/WATCH.md) has seven offline Arabic cards and a shortcut
  to Practice on an idle, paired iPhone. The watch cannot start scoring or a recording.
  Show “Request not sent” only before handing off to WatchConnectivity. An interrupted
  or unconfirmed handoff needs a phone check before retrying. Keep the deck usable.
  Delay the phone queue through a second, declined request. Practice must stay closed.
  Repeat with an action already accepted by WebKit and check for one completed action.
  No Wear OS target, account service or Home Screen widget ships in this branch.
- Internal TestFlight builds 1 and 2 predate these changes. See the [beta guide](docs/IOS-BETA.md)
  for the source revisions and the list of checks for a new build.
- The [first asset run](https://github.com/ammarhijran/language/actions/runs/49698926164)
  at `ef6bf1f1` reached Welcome in 8.039 s on iPhone and 15.149 s on iPad.
  The first document callbacks arrived at 6.926 and 13.313 s. Keep first-launch
  and relaunch results separate. Verify real input on hardware.
- In the [deferred screen run](https://github.com/ammarhijran/language/actions/runs/49684774462)
  at `65d6b13c`, document start arrived at 9.812 s on iPhone. Measure the first
  local asset request separately. Never infer native tap readiness from DOM hit tests
  alone. The splash can disable the web view after the page has rendered.
- Compare with the [single-window run](https://github.com/ammarhijran/language/actions/runs/49672802338)
  at `51ee05d7`. The first Welcome took 10.248 s on iPhone and 12.939 s on iPad.
  Both relaunches passed. Keep the eight-second target and check the first document
  callbacks separately from the rest of startup. See the [recorded runs](docs/mobile-parity.md#recorded-runs).
- Preserve the eager routes used at launch, during erasure and by reminders and Apple Watch.
  Keep deferred screen paths literal and in the offline files. Test a slow import followed
  by navigation, a toolbar focus change and a reload on a saved list. A loading placeholder
  must never signal a successful restore or allow a watch shortcut.
- Use the [current simulator checks and limits](docs/mobile-parity.md#additional-apple-simulator-checks).
  Treat timeouts as limits on the runner. Time the first usable screen separately on a real
  device across repeated launches. Then try paired watch delivery, hardware keyboard input
  and speech recovery with a disconnected headset.
- Before distributing a new build, verify the actual store track, the selected commit,
  current signing and privacy disclosures. An internal upload can reach testers automatically.
  Keep releases separate from branch maintenance.

## Content rules

- All course content is AI-written and AI-checked, not yet reviewed by native speakers. Do not add
  long texts, speeches or large vocabulary batches without an independent review pass.
- Prefer features that reuse reviewed content or apply rules without exceptions. The rule quizzes
  (vowel harmony, я ю є, は/へ, sun and moon letters) are built that way, and each has a test that
  cross-checks it against the course data.
- Content guards in the test suite: Arabic transliteration follows the sun-and-moon rule for every
  word with the article; Turkish plurals and question words follow vowel harmony (known loanword
  exceptions are listed in the test); no wrong-script letters inside words in any language.
  If one fails on new content, first decide whether the content or the allow-list is wrong.
- Hand-picked word lists (for example `HARMONY_WORDS`) must stay on words that follow the rule;
  borrowed words such as *saat* are deliberately excluded.

## Where state lives

- `store.js` state: `settings`, `progress` (cards, days, favourites, notes), `game`, `words` (My
  words), `mine` (My texts), `say` (voice respellings), `skills` (recent answers per skill).
- Sync codes carry progress, game, notes and My words. They do not carry settings, My texts, voice
  respellings or skills — those are device-local and in backup files only. Keep `privacy.html` in
  step when that changes.
- Small per-device conveniences (reader position, last missed words, quiz misses) use
  `devicePref` / `setDevicePref` in `js/components.js`.
- Voice respellings are keyed by entry id, or by `text:<sentence>` for sentences without an id.
- A setting whose default changes needs a marker: saved settings hold every default, so an old
  default cannot be told from a pick. `colours` records which default colour settings were saved
  under (none: indigo, 2: Tea, 3: violet); `cleanSettings` in store.js moves each old default to
  today's. Copy the pattern for the next default that changes.
- Backup files are opened with `prepareRestore` in `store.js`: it checks the file, shows what it
  holds, and writes the replacement to storage before touching memory, so a full disk changes
  nothing. Test a cancelled import, picking the same file twice and a quota failure with a review
  pending. `lastBackup` counts full exports only, not sync codes. The file keeps `app: 'lisan'`.
- Reminders (`js/reminders.js`) schedule into the other of two banks of IDs before cancelling the
  old plan, through a queue, so a failed or overlapping change keeps the reminders that were set
  (`tests/reminder-update.test.js`). Sync's card merge breaks equal timestamps in favour of a
  deletion, then more reps, so both merge orders agree (`preferIncomingCard`, tests in sync.test).

## Design and motion

- Colour roles are tested (`tests/styles.test.js`): the tap colour (`--action`, violet by default
  since 29 November 2026) must stay 60 degrees of hue from `--bad` (red). Under Tea terracotta
  wrong answers had to be magenta; with violet they are red again. Changing either colour means
  checking the other. The brand colour (`--accent`, badges and the toolbar) is the icon's violet
  in light mode and its yellow in dark mode.
- Motion lives in the "Motion" section at the end of `css/styles.css`. `app.js` adds `.enter` to
  a screen only when the route changes, so a rerender (a switch, a filter) stays still; gate new
  entrance animations on `.view.enter`. Sessions (`.view.session`) animate on their own. The
  global reduced-motion rule turns everything off, so every animation must only add to a layout
  that is complete without it (`backwards` fill, never a final state that only the animation sets).
- Looks beyond the theme (Headings, Corners, Animations) are `data-*` attributes on `<html>`, set by
  `applyLooks` in `js/ui.js` and, before the first paint, by the inline script in `index.html`;
  keep the two in step (`tests/themes.test.js` runs the inline script). JS that scrolls smoothly
  asks `motionOff()` from `js/ui.js`, which covers the app's setting and the device's.
- Ready-made themes are `PRESETS` in `js/themes.js`; a test keeps each one's colour 60 degrees of
  hue from the wrong-answer red, which is why Tea, Orange and Rose are swatches but not presets.
  The settings panel's Appearance group (id `display`, `#/settings/display`) holds them; Me has
  no Looks row. The other group ids also kept their old names (`data` is Data and backup,
  `delete` is Erase all data): links and tests use the ids, people see the names.
- Settings are a side panel (`js/panel.js`), not a page. `#/settings[/<group>]` means "panel
  open over the screen that was showing": `render()` in `app.js` opens it without touching the
  view, any other address closes it and redraws that screen where it was scrolled. Closing goes
  back in history. Groups are `<details data-group>` in `js/views/settings.js` (language, audio,
  game, display, reminder, lessons, data, delete, about); link to a group, not to the bare panel.
  Me holds progress and profile only. A cold start at `#/settings` draws Home underneath first.
- The start screen is the loading screen in `index.html` with class `intro`: the icon's
  foreground (`icons/splash-mark.svg`, written by `scripts/icons.cjs`) at 288 px on `#4C1D95`,
  matching Android 12's system splash (styles.xml `windowSplashScreen*`) and the pre-12
  `splash.png` files, which `icons.cjs` re-renders at their own sizes. The page hides the native
  splash once it has painted. `js/boot.js` `introWait` keeps it about a second, no wait for a
  deep link or a tap; the fade-out uses Web Animations so it still runs with motion off.
- Game feel (29 November 2026): `js/sfx.js` makes short Web Audio sounds (no files; off with
  `settings.sounds`), played by `session.js` (right, wrong, combo milestones 3/5/10/every 5, round
  done) and `celebrate.js`. Daily quests are `QUESTS` in `game.js`: three a day from the date
  (`questsForDay`), counted by `bumpDay` from answers, learned words, rounds and XP; all three ready
  a chest opened on Home (`openChest`). `daily` must pass the sanitizer in `sync.js` or a reload
  drops it; quests stay per device through a sync. The round results card is `roundResult` in
  `session.js`; the Learn path is `topicPath` in `components.js`, its trail drawn from the
  measured node positions.
- Shared design system (December 2026, the owner's choice): "Ammar Mahdi Apps", the Claude
  Design artifact https://claude.ai/artifact/VWCdnbms4HzmZfQyBswPaT (read with the Artifact tool;
  `project/in-each-app.md` maps its tokens to ours). Verbuzo follows it in: Inter for Latin text
  (`css/fonts/`, Latin and Latin Extended: the system's file alone lacks Turkish ğ ş İ, so a word
  would switch font mid-way), `--r-lg` 20 and `--r-xl` 26, `--tap` 48 and `--tap-main` 56 (the
  full-width primary button), line icons at 1.8 stroke in `js/ui.js` (settings is its sliders
  icon; quests and challenges carry an `icon`/`line` name, emoji stay as pictures of what is
  taught and on badges), the hero as a gradient `--hero` to `--hero-2`, and the shared words
  (Appearance, Data and backup, Erase all data, badge). Verbuzo keeps its own choosable themes,
  so the hero is made from the chosen colour, not the system's fixed violet. App adopted both
  into the system (Inter Latin Extended as a second file; a chosen accent makes the hero, which
  must still pass contrast with white). Kept as Verbuzo's own and accepted: --progress green for
  lesson meters, the mastery state colours in the split bar (a state colour is not a series),
  emoji on badges, and reduce motion turning off all motion.
- Motion follows the system's tokens (`--time-*`, `--ease-*` in the Motion section of
  `css/styles.css`): Verbuzo is bouncy, so moves use `--move-ease*` (the bounce curves) with
  `--time-move*`; colour and fades use the fade tokens; every bar, ring and the session meter
  fills with `--ease-fill` over `--time-move-slow-calm` and ends exactly on its value; sheets and
  the side panel, fixed to a screen edge, use `--ease-calm` (a bounce would lift them off it). Staggered lists use
  `sibling-index()` behind `@supports`, with the nth-child steps as the fallback. Charts use
  `--chart-1..3` (the first follows the chosen colour; never text, never --good/--bad), and
  `tappableBars` in `js/views/progress.js` says a day's value on tap; `tests/styles.test.js`
  guards both. Not taken up: view transitions (screens already animate with `.enter`),
  `@starting-style` (no display-toggled overlays left to need it) and `<meta name="text-scale">`
  (the app has its own text size; doubling the system's would overscale).
- Store screenshots show the app's look: rerender them (`scripts/store-screenshots.cjs`) after a
  visual change, and remember the Play listing keeps the old ones until someone uploads the new.

## Pitfalls already hit

- Object literals in a pack: a later `speech()` method silently overrides an earlier `speech:`
  property. Search the file before adding a key.
- Look-ups on plain objects keyed by user data need `Object.hasOwn` (`constructor`, `toString`).
- A bottom sheet stops key events in the capture phase, so key handlers on inputs inside it never
  fire; use a `<form>` and its submit instead.
- `flex-shrink: 0` on a button in the reader's player bar overflows at 320 px with large text
  unless the row can wrap.
- Two-glyph options (きゃ キャ) do not fit two columns on a narrow phone; use one column.
- `overflow-wrap: anywhere` hides a squeeze: a tile too narrow for its longest word cuts it
  ("Phraseboo/k" on the 10-inch tablet, 5 December, after Inter made labels wider). Give the
  word room instead (fewer columns, the icon above, buttons under), and check with `npm run
  words`. `hyphens: auto` is no fix: it hyphenates words that would fit on the next line.
- Unicode allows a line break before the IPA stress marks ˈ and ˌ, so "/krɑˈjin/" can split
  at 320 px with large text. Show IPA through `ipaText` in `js/ui.js` (a word joiner before each
  mark); `npm run words` treats the joiner as part of the word.
- An inline button with a minimum tap height inside a paragraph breaks the line spacing; put it on
  its own line.
- A check that fails now and then on a screen that picks something at random is usually one
  rare pick, not a timing problem: the я ю є quiz scrolled sideways only when it chose
  сором’язливий. Reload the screen many times and log the pick. Words over ten letters in the
  rule quizzes now get the `long` prompt size.
- Assign a separate `SMOKE_PORT` to each concurrent smoke run. Check the exit status of each
  run before reporting the results.

## Continuous learning

On a slow simulator launch, compare the first local response and the early document sample before changing lesson scripts, voice discovery or the intro. Use one time origin per interval. The [recorded iPhone and iPad runs](docs/mobile-parity.md#recorded-runs) both missed eight seconds before the earliest document callback. Keep the original readiness limit and recheck physical taps separately.

Type a Search or Phrasebook query and open Settings in the same event loop turn. A delayed results update could rewrite the Settings address and break reload. Keep address updates bound to their view. Save the pending query before the Settings link opens so Back can restore it. Test reload and Back separately.

Check the native engine as well as voice enumeration. Capacitor registers the speech plugin at launch and the first render calls Stop. A lazy getter on its own would still create the engine. Exercise Stop first, keep the selected voice on first playback and reject playback from an inactive app. Run the Swift replay with the microphone guards after a clean install.

For iOS startup, check native calls before and after the first audio action. Opening a course used to request all installed voices even when no sound was needed. The iOS plugin enumerates voices on the bridge queue. Keep Welcome and Goal free of that request. Test both a first tap on Play and a first visit to Sound check. Both paths should share a pending lookup and refresh on return from Settings. Android still warms its speech service on launch. Measure time to the first document and first usable control separately.

Before changing when voice data loads, open Listening and Hands-free as the first audio screen. A pending lookup left the first Listen card without a word and enabled English options on devices missing that voice. Simulate a delayed list, a missing language, a downloaded English voice, an interrupted replay and a completed answer. Preserve scoring, focus and preferences.

For the web smoke test, provide the whole speech object before loading lessons. Patching methods on WebKit’s native object let the host voice list replace the seven test voices between screens. Keep the course, speed and Egyptian voice assertions in both engines.

In both recorder views, test playback that was already in progress and a delayed Mine tap after the app has paused. The second case exposed an unwanted replay even when stopping the first worked. Include the pending microphone prompt, a detached button and a fresh tap after activation. Keep both paths on the shared [recording player](js/reader.js). Repeat with window blur alone and page hiding alone. A native pause in every test can mask an interruption that happens without one.

When a regression appears, isolate the failing step on a disposable profile, add a test
that fails on the earlier implementation, run it with the fix, and record any remaining
hardware check here or in the [device guide](docs/PLATFORM-COVERAGE.md). These are the
cases to repeat when changing the corresponding feature.

| Trigger | What to verify |
| --- | --- |
| Lesson pronunciation | Pass the original entry through word, drill and Already learned playback. Compare Standard Arabic فرن with an Egyptian example using the same spelling. Use a saved voice for each variety. Check both autoplay and replay. |
| Microphone or audio changes | On Android, pause without stopping the activity. On iOS, make the app inactive. Separate pending permission from an active recording. A covered app must not start a take or accept a late score. Backgrounding cancels pending grants as well. |
| Offline comparison page | Use both browser engines. Play each pair, change speed and switch languages. Hold Enter and interrupt a held Space press. Check audible quality separately on the device. |
| Apple window or bridge changes | Keep window creation in `SceneDelegate` with `VerbuzoViewController`. Inspect the built simulator app for a stale Main storyboard and a missing LaunchScreen. Exercise a study reminder tap, iPad rotation and paired Practice after an upgrade. The URL forwarding methods alone do not register an external route. |
| Simulator helper changes | Run `python3 -B scripts/test_check_simulators.py` before Xcode. Report helper failures separately from launch failures. The Mac beta script and GitHub Actions use different DerivedData directories. On macOS `/tmp` is a symlink, so use controlled fixtures for parent traversal. An explicit path selects the parent app even for a watch check. |
| Interrupted erase | Block each storage read separately while the other copy holds a saved phrase. Keep all progress and device ID writes out of startup until the erase check succeeds. Retry with a pending erase and with two intact copies. |
| Changing course in Welcome | Verify one document through Japanese selection. With local storage full, delay the native confirmation and tap another card. Simulate a rejected Arabic save, retry, check the header and reopen Sound check. |
| Course startup | Keep fresh Welcome free of course requests. For returning learners keep `index.html` hints aligned with the saved course. Keep erasure independent of Settings. In both browsers hold the selected course and Practice module separately, go back and change cards. Keep Review and Practice synchronous once the course is active. A late result must leave the new choice intact. Observe module completion on the original request. A second test import can issue another WebKit fetch. `node --test tests/themes.test.js` covers all four. Check in WebKit and Chromium that a slow course entry file does not delay its phonetics request and that no reading texts or unrelated course start loading on a fresh profile. |
| Native splash still blocks interaction | Run `sh scripts/test-welcome.sh` with Swift. Disable input while a page reply is pending, detach the window, then re-enable input. Try holding the splash past 5.5 seconds and releasing it during a slow page load. Keep checking the original deadline. Reject a watch shortcut on a detached or disabled page and verify a fresh tap after recovery. |
| Apple launch and relaunch | Verify each new process survives eight seconds. For fresh iOS Simulator Debug builds also require the Welcome heading, four interactive language choices and an interactive Continue button. Reject a readiness result from another launch attempt or process ID. Test a delayed host read, repeated stages, corrupt history, and the 8,000 and 8,001 ms boundary. Keep the check out of device and release builds. |
| Japanese text composition | Pick 日本語 with Enter in Search and the Phrasebook. The first Enter accepts the candidate and keeps focus. The second submits. Keep incomplete input out of recent searches. Repeat on hardware and software keyboards. |
| Audio or speech changes | Compare course playback with the installed voices in Settings. Run `node scripts/voice-smoke.cjs` for the separate fixed samples. The eight human excerpts and two synthetic Egyptian samples stay outside the lesson bundle. Judge [naturalness](docs/voices.md) by listening. |
| Lost microphone or app focus | Interrupt both scoring and private comparison playback. Check that no late score or private clip starts and a new mic tap works. Check both Arabic varieties. A capture failure must never start a dialect retry. |
| Watch card interrupted | Capture Got it on a revealed card. Leave, resume and release. Repeat after advancing to another revealed card. Test a disabled phone button across timeout and a fresh retry. See [interrupted presses](ios/WATCH.md#interrupted-presses). |
| New watch shortcut or navigation | Run `sh scripts/test-watch.sh` and the phone checks. Test held buttons, an open lesson and a pending permission prompt. Reconnect, send a fresh request and check that a late reply cannot alter the new status or the card queue. |

## Name, icon and identity

- The public name is **Verbuzo**. Keep the package ID `com.ammarmahdi.lisan`, the storage
  key `lisan:v1`, the sync payload's `app: 'lisan'` and existing backup identifiers stable.
- The icon is a yellow V with buzz lines on violet. `node scripts/icons.cjs` renders the
  web and mobile icons from [the SVG sources](design/icons/README.md). Android has a
  foreground, background and monochrome layer. See [store graphics](STORE.md) for
  the separate screenshots and feature graphic.

- The owner's rule: plain hyphens, no em or en dashes, in store text and (since PR #2, merged on 29
  November) in the app, docs and comments. Course text in the four languages keeps the dialogue
  dashes those languages use (Ukrainian, Arabic and Turkish `tr` fields, the first line of each
  `ex` pair, `ar/readings.js`). `tests/dashes.test.js` guards it; code that must recognise a dash
  in course text writes `\u2014` or `\u2013`. CLAUDE.md, the workflows and `.gitignore` were left
  for the owner to decide.

## Build and release checks

- [Android builds](.github/workflows/android.yml) on branches produce an Actions artifact,
  `lisan-android-apk`. Its public sideload key is for testing only. The workflow run number
  becomes the Android version code. Look up the actual run before referring to a build.
- Only a push or Android dispatch on `main` can update the shared `android-test-build` tag
  or create a signed Play bundle. A separate publisher serializes tag updates and verifies
  the candidate against the latest main commit. Check [STORE.md](STORE.md) for the signing
  and change-detection rules. An external uploader can pick up a main-branch bundle.
- Play bundle 330 carried earlier release notes. Before merging app changes, compare
  `play/release-notes.txt` with the last uploaded build. Keep the description within
  500 characters in the `<en-US>` block. Confirm the packaged notes and compare the
  bundle's SHA-256 with `build.txt` before distribution.
- Inspect the built Android manifest as well as the source. The source uses
  `tools:node="remove"` to exclude `SCHEDULE_EXACT_ALARM`.
- The [iOS workflow](.github/workflows/ios.yml) builds an unsigned simulator app.
  The [manual TestFlight workflow](.github/workflows/ios-testflight.yml) and local Mac
  upload are separate options for internal testing. Choose one route per unused number.
- The [Pages workflow](.github/workflows/pages.yml) publishes from `main`.
  Check public support and privacy URLs after deployment. Recheck [privacy](privacy.html)
  and store disclosures whenever audio, exported data, service access or permissions change.
- A handoff should name the branch, exact commit, test results, remaining gaps and next
  action. Keep personal data, private communication details, signing credentials and raw
  recordings out of repository notes. Verify distribution approval separately.

## Open product decisions

- Obtain native-speaker review before expanding long texts. Review stress in the Turkish
  additions, especially *resepsiyon, pansiyon, yalnız, istasyon, televizyon, pantolon* and
  the unmarked *salı, cuma, pazar, çorba*.
- Review dictionary permissions and licensing before adding Japanese pitch accents.
- Evaluate Android R8 shrinking separately, including plugin loading in a release build.
- Treat widgets and account sync as separate proposals. Adding an account provider needs
  a backend, a deletion flow, provider review and updated privacy and store disclosures.
