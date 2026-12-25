# Verbuzo's iPhone microphone and voice

The iPhone app uses these two files instead of the published
`@capacitor-community/speech-recognition` and `text-to-speech` plugins; Android keeps those.
They answer to the same names and calls, so `js/speech.js` is shared. They hold only what
Verbuzo uses: one attempt at the microphone and one text read aloud at a time.

What they correct:

- An attempt that never got an answer no longer cuts off the microphone of the next one.
- The microphone is not opened with an input that has no sound format, which crashed the app.
- The audio session is given back when listening ends.
- A phone call or leaving the app ends the attempt. The end of an interruption does not.
- A voice that has spoken no longer closes the microphone two seconds later: `stop` with
  `release: true` lets its engine go before the microphone opens.
- A text cut short is answered at once, and a late report about it cannot answer for the next.

A playback tap discards an open speaking attempt. On iOS, `stop` acknowledges that input has closed. The final transcript can arrive later and must never score the discarded attempt. If that acknowledgement fails or takes more than two seconds, the requested word stays silent. Automatic examples skip playback while the microphone is in use, including permission checks. Starting a new attempt also stops ongoing playback.

The [iPhone speech tests](../../../tests/iphone-speech.test.js) exercise both directions and delayed callbacks. Check actual recognition, calls and audio route changes using the [device checklist](../../../docs/IOS-BETA.md#test-this-build).

`capacitor.config.json` lists the iPhone's plugins under `ios.includePlugins`. A new Capacitor
plugin must be added there too (`tests/ios-speech.test.js` checks). The same test replays both
files against stand-ins for Apple's audio wherever a Swift compiler is installed.
