# Verbuzo on Apple Watch

This review branch embeds a watchOS 10 or later companion in the iOS 15.0 or later app. It targets iPhone and iPad and uses the iPad app on Apple silicon Macs. The live watch link requires a paired iPhone. An iPad or Mac cannot take its place.

Practice seven Arabic essentials without a phone or network. **Reveal** shows the transliteration and English meaning. **Got it** removes the card for this round. **Repeat later** puts it at the back. Complete the round and start again. The watch keeps no recordings or lesson history.

**Practice on iPhone** asks the paired phone to open practice setup. It does not transfer the card queue, grant microphone access, play a voice or begin scoring. Verify the request while audio, a dialog, a recording or an exercise is active. The current activity should keep control. VoiceOver should read the request status on the button. While a request is pending, leave the watch app and return. Check that a late reply cannot replace the new status or reset the current card. Check the phone before trying again because leaving the watch cannot retract a delivered action.

Test large text, Arabic reading direction and VoiceOver on a small watch. Verify all seven cards against the [Arabic course](../js/languages/ar/vocab.js). Disconnect from iPhone and confirm the local deck still works.

## Interrupted presses

The watch keeps the current round while you switch away. The actions on a card belong
to that particular view of the card. Pressing a control before a reveal, card change,
restart or interruption cannot change the next card. Practice on iPhone remains
unavailable during a pending request. The offline deck still works.

On both watch sizes, hold **Got it** while leaving the app. Release after returning.
The card should still be revealed. Repeat with **Repeat later**, then use a fresh press
and check the card returns once. Finish the round and interrupt **Practice again**.
Only a fresh press should restart it. Hold the phone action during an interruption and
try it while disabled. After timeout, verify that the phone did not receive an extra
request. Check the phone before a fresh retry.

Run `sh scripts/test-watch.sh` to exercise the action handlers with simulated callbacks.
The watchOS build and physical presses remain separate checks.

## Live requests

**Reconnect test.** On an active test iPhone, try a Practice request while changing the active watch or reinstalling its companion. Once connected, wait for the original request to expire. A rejected request must stay rejected. Check that the current lesson or word stays in place. A fresh request may open Practice when the screen is idle.

The iPhone checks the watch session, pairing and installation at receipt and again before forwarding to the app. It remembers valid request IDs even when it declines delivery. A session or installation change also retires pending callbacks. A request that reached the screen before the interruption may already have taken effect. Check the phone before retrying.

The two targets share [WristLink.swift](App/WristLink.swift). WatchConnectivity sends an explicit, short-lived message with an action, integer, identifier and timestamp. The phone checks pairing, installation, protected data availability and foreground status. It rejects stale or duplicate requests and hands validated fields to the local Capacitor page only. The page may decline. There is no background queue, personal data sync or new server. Use synthetic data for testing.

**Phone input check.** Try **Practice on iPhone** during launch or as the iPhone changes windows. At delivery the page must be attached to the active key window. Both must be visible and accepting input. A rejected request cannot run when the window returns. Check the phone first, then try a new request on the idle phone. Expect the Practice menu just once.

A failed WatchConnectivity activation can retry when the iPhone returns to the foreground or the wearer requests the action again. The phone only accepts a fresh request while the local app is active and focused. The watch waits up to 12 seconds for a matching reply. A timeout does not undo a request the phone already handled.

Interrupt a request, return and send another from the same watch card. A late reply must leave the new status and study queue intact. Confirm the paired iPhone opens only Practice setup.

A request must stay in the same active phone session. Backgrounding or closing the window retires pending requests. A new page, focus change or visibility change invalidates queued WebKit calls. Only the bundled entry page and its fragment routes can receive an action. Keep the phone active during testing. Interrupt a request, then return promptly and check that the old request does not run. If the phone already acted before an interruption, check the result on the phone before retrying.

Hold a lesson button down and request Practice. Release the phone button and confirm the lesson opens normally. Repeat with Space held on a keyboard and with a pending microphone prompt. From idle Home, a new request should open the Practice menu immediately. Go Back once and verify Home returns.

With three learned words, tap **Reveal meaning** and **Next word** on Home. Request Practice from the watch while the second meaning is hidden. The phone should keep the second word even when the button has lost focus. Finish the round and advance back to the first word. A fresh request should open Practice. You can also leave the round at any time using the phone tabs.

## Building and testing

1. Use the repository's [iOS instructions](../docs/IOS-BETA.md) with the watchOS and iOS platforms installed in Xcode. The companion identifier is `com.ammarmahdi.lisan.watchkitapp`. Both products must have matching marketing versions and build numbers.
2. Run `sh scripts/test-watch.sh` from the repository root for pure Swift logic, request validation and platform syntax. Run the web tests for phone acceptance rules. Neither check links Apple's frameworks.
3. Run the unsigned simulator build with `bash scripts/ios-beta.sh simulator`. Verify the embedded app under `App.app/Watch`. Exercise both watch sizes and pairing on a Mac. Repeat the action on an unlocked paired iPhone, with the app in the background and while disconnected. Never include real records in shared reports.
4. Resize the iPad app from a narrow split view to full screen in both orientations. On an Apple silicon Mac choose **My Mac (Designed for iPad)**, check keyboard focus, menus and resizing. App Store Connect availability and signed distribution need separate confirmation.

Hardware, Apple provisioning and store eligibility remain unverified for this candidate.

### Two watch taps during an interruption

The phone records each valid tap when it arrives. A newer tap can supersede an earlier one waiting for the main thread even if the phone declines the newer tap. Once the phone hands an action to WebKit, the action can still complete. Check the phone before retrying.

With a test pair, delay phone delivery before it reaches WebKit. Interrupt the watch and retry while the phone is unavailable. After a decline, release the delay. The earlier request should never open Practice. Reconnect with the phone idle and verify one fresh request works. Repeat after the phone has already accepted the first action and check for a single result. Use `sh scripts/test-watch.sh` to check expiry, ties and a full inbox separately.

The phone remembers up to 12 live request IDs. If the list fills, a declined request stays declined even after an earlier ID expires. Wait until the phone is ready and make a fresh request.
