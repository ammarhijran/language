# Verbuzo voice trials

## Try the voices used in lessons

Open **Settings > Audio > Find a more natural voice** for the device's install steps. On iPhone, look in Accessibility under Read & Speak or Spoken Content, then Voices. Try an Enhanced or Premium download for the course language if available. On Android, use Install voice data. Return to Verbuzo, choose Automatic or compare individual voices. The labels come from system names and identifiers. Sound quality still needs a listening check.

**Compare voices**, choosing an individual voice and tapping **Use** request just that voice. If it is unavailable or playback fails, Verbuzo shows a message. The main sample button demonstrates lesson playback, including a local fallback if an online voice fails. The offline comparison page below plays fixed recordings separately.

On both phones, choosing a second sample or taking over the microphone ends the first playback request. A cancelled comparison should never start the learner’s recording later, even when the speech engine completes late. Test the installed voices separately from the fixed comparison recordings. Changing how a sample stops does not change the voice model or its quality.

On iPhone and iPad, the first screen that needs voices starts the lookup. Opening the language and goal choices does not enumerate installed voices. Sound check may briefly show a search message while it checks. A Play tap can use the same pending request. After installing a voice, return to the app and check the list in Settings. Android still starts connecting to its speech service during launch.

**When a voice is missing** · If the first Listening question opens while the voice list is loading and playback fails, the card shows the word in writing with the same choices. You can answer or try Play again. In Hands-free, English prompts stay off while the app checks for an English voice. Start can play the course language immediately. Your previous English choices return when a usable voice is available.

**Automatic** on Android and iPhone prefers an installed voice for the course locale. Standard Arabic looks for installed Saudi or World Arabic voices, including for number practice. If neither is installed, the phone tries a general Arabic download labelled `ar` or `ar-XA` before switching to a network voice or another dialect. A generic label cannot establish the actual accent.

A word card passes its own course entry to the voice engine. Autoplay, the replay button, the speaking drill and Already learned should use the same pronunciation, even when an example uses the same spelling in another dialect. To check, choose different voices for Standard and Egyptian Arabic, enable automatic playback and try **فرن** (oven). Listen again in the speaking drill and in Already learned. A Standard Arabic word should keep the Standard voice there.

A saved voice wins when available. Choosing an Egyptian speaker for Standard Arabic leaves the Egyptian selector independent. Its Automatic setting still uses the suggested Egyptian voice. The opening sound check uses the same choice and excludes unavailable online voices while offline.

If a saved download disappears, its preference remains in the selector. Choose **Automatic** to clear it, even when no voices are installed. Otherwise, reinstalling the same voice lets Verbuzo use it again.

Automatic can use an online provider. With an online voice, the text goes to that provider, including words from **My texts**. The app relies on the engine's voice identifiers and network labels. It cannot verify audio quality or guarantee offline processing. If the native voice lookup fails or takes over 1.5 seconds, tap again. Verbuzo discards the old playback index. Engines that return an empty list can still play ordinary lessons if they confirm language support. In that case the engine chooses the voice.

After a failed online attempt, the mobile app checks the voice list again before retrying locally. If this check fails, the retry stays silent. The sound check and Settings stop showing the previous voice as ready until the device reports its voices again.

The iPhone playback checks in [iphone-speech.test.js](../tests/iphone-speech.test.js) simulate Compact, Enhanced and Premium voices with the same display name. They check Automatic, an explicit choice, playback settings, a reordered list and removal during comparison. Run `node --test tests/iphone-speech.test.js`. The bridge reports identifiers and names but omits some OS quality metadata. A voice label alone cannot establish naturalness. Listen on each phone with the installed voices, including after changing downloads and returning to the app.

Each course keeps its own speed. Read & Listen uses the same setting. The two Arabic varieties share the speed and have separate voice selectors. Automatic selection gives a small preference to the following voices when the device exposes them alongside comparable voices. The device may offer entirely different names.

| Course | Azure stock voice to audition | What a fluent listener should check |
| --- | --- | --- |
| Turkish | tr-TR-EmelNeural | Length and transition around ğ in ağaç |
| Ukrainian | uk-UA-PolinaNeural | Final stress in молоко, then compare the stress switch in the app |
| Japanese | ja-JP-NanamiNeural | 二人です。 should start with ふたり |
| Standard Arabic | ar-SA-ZariyahNeural | مِنْ فَضْلِكْ should end without an extra vowel |
| Egyptian Arabic | ar-EG-SalmaNeural | Listen for the Egyptian vowel in إيه and the question melody |

## Compare recordings offline

Run `npm run voices` with Node 22 or newer. Open `dist/voice-trial/review.html` in a browser. Choose a language and tap A or B, or use **Play both** to hear the same line twice in sequence. Tapping the active control stops playback. The **Speed** buttons apply to both clips and stay selected across languages until the page closes. Choose **1×** for the original pace, **0.85×** to slow it down or **1.15×** to hear a faster reading. The player asks the browser to preserve pitch. Switching windows stops playback. The comparison speed never changes lesson preferences. The page embeds ten MP3s and works offline. Source links and additional provider demos open online. Those demos use different sentences.

The Turkish, Ukrainian, Japanese and Standard Arabic pairs are recordings of people reading aloud. Each pair uses the same wording. The Standard Arabic sentence was read in Egypt. The app's `ar-SA` course key does not identify the recording's accent. These are fixed listening references. They cannot speak other course text.

For a listening check, compare A and B without opening the credits. Note the course, clip, syllable or phrase and what sounds flat or unnatural. Try the same sentence in a lesson or **My texts** using the device voice. Record the system voice name and speed separately. A preferred recording on the comparison page cannot change the system voice. Use only public course text and leave personal recordings out of feedback.

### Credits

The recordings and original transcripts come from [Google FLEURS](https://huggingface.co/datasets/google/fleurs/blob/70bb2e84b976b7e960aa89f1c648e09c59f894dd/README.md), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Alexis Conneau, Min Ma, Simran Khanuja, Yu Zhang, Vera Axelrod, Siddharth Dalmia, Jason Riesa, Clara Rivera and Ankur Bapna published [FLEURS](https://arxiv.org/abs/2205.12446) in 2022. The dataset does not give individual speaker names. We selected excerpts, filtered low frequencies, faded the edges, adjusted loudness, encoded MP3s and added English translations. Pitch and speaking speed are unchanged.

| Course | Source transcript | Sentence | Excerpt |
| --- | --- | --- | --- |
| Turkish | [tr_tr dev](https://huggingface.co/datasets/google/fleurs/blob/main/data/tr_tr/dev.tsv) | 1577 | Both sentences |
| Ukrainian | [uk_ua train](https://huggingface.co/datasets/google/fleurs/blob/main/data/uk_ua/train.tsv) | 213 | Whole sentence |
| Japanese | [ja_jp test](https://huggingface.co/datasets/google/fleurs/blob/main/data/ja_jp/test.tsv) | 1906 | Opening sentence |
| Standard Arabic | [ar_eg dev](https://huggingface.co/datasets/google/fleurs/blob/main/data/ar_eg/dev.tsv) | 1577 | Last clause |

Only the Egyptian Arabic pair uses AI. Both clips retain the original F5 and M1 presets of [Supertone Supertonic 3](https://huggingface.co/Supertone/supertonic-3/tree/3cadd1ee6394adea1bd021217a0e650ede09a323) under the [BigScience Open RAIL-M license](https://huggingface.co/Supertone/supertonic-3/blob/3cadd1ee6394adea1bd021217a0e650ede09a323/LICENSE). They use the model's general `ar` setting. A fluent listener should review accent and delivery. Transcription alone cannot establish naturalness.

### Check playback in Chromium and WebKit

With [Playwright and Chromium installed](../README.md#running-it), run `node scripts/voice-smoke.cjs`. With WebKit installed, repeat with `MOBILE_BROWSER=webkit node scripts/voice-smoke.cjs`. The test renders the offline page in memory, disables browser speech, blocks requests and uses a 320 px touch viewport. It checks held keys, focus loss, speed changes, language changes, expanded credits and A then B playback in all five groups. It uses the bundled MP3s even if you previously ran the Azure trial. No server, API key or generated file is needed.

The check establishes that the selected browser plays the clips in sequence. Listen separately for accent, clarity and naturalness. Check Settings > Audio on a real device for the voices used in lessons.

### Maintaining the samples

The checked-in MP3s are sufficient for `npm run voices`. The page generator checks the phrase and clip hashes. The following maintenance operations use Python with NumPy and FFmpeg with libmp3lame.

- Run `python scripts/voice-samples/render.py` to rebuild just the waveform and hash index from the MP3s.
- To re-encode the human readings, place the original eight WAV files named in [phrases.json](../scripts/voice-samples/phrases.json) in one directory. Get them from the corresponding FLEURS audio archives or the original WAV bytes in the dataset. Use `python scripts/voice-samples/render.py --recordings /path/to/wavs`. It verifies the source hashes and uses the listed start and end times in seconds. Keep source credits with any copies.
- Only to replace the Egyptian pair, install `supertonic==1.3.1` and pass `--model-dir /path/to/supertonic-3` with a local copy containing `onnx` and `voice_styles`. The tests pin the approved files. Review any intentional change before updating the hashes.

## Optional Azure trial

The same offline command also prints the five Azure trial inputs and counts unique course headword readings per locale. One reading can serve multiple entries. Counts exclude markup, example sentences, alternate speakers and slow playback. Provider billing counts may differ.

Only after approving provider terms, text transfer and costs, use a dedicated Azure Speech resource with a small spending limit. Set SPEECH_KEY and SPEECH_REGION in the local process environment. Run `npm run voices -- --render` from the repository root. The command sends the five fixed course samples to the named Azure region, one at a time, and saves WAV files under ignored dist/voice-trial. It reuses files with the same voice and input. These extra players are labelled with the Azure voice and word. Keep their WAV files beside the HTML file. No credentials, trial script or generated audio ship in the app. No user text, recording, personal voice or cloned voice is involved.

Before distributing audio, check redistribution rights, review samples with fluent speakers, and compare on speakers and headphones. A locale label alone cannot establish a dialect or pronunciation. For a larger pilot, start with a small reviewed set of difficult readings. Key each recording by voice and exact spoken input so an edited spelling, alternate reading or slower phrase still uses the learner's device. Keep downloads optional and check the package size and offline behaviour on both phones.

The web and native apps still use their platform speech engines. A voice marked online sends the spoken text to its provider. No Azure API request or subscription is required to use Verbuzo.

[Microsoft voice catalogue](https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts) · [REST speech synthesis](https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech)
