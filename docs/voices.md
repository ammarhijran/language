# Verbuzo voice trials

Settings > Audio plays a sample from the current course. Each course keeps its own speed. Read & Listen uses the same setting. The two Arabic varieties share the speed and have separate voice selectors. A saved choice wins while available. Automatic selection gives a small preference to the following voices when the device exposes them alongside comparable voices. For Standard Arabic it favours ar-SA and ar-001. The device may offer entirely different names.

| Course | Azure stock voice to audition | What a fluent listener should check |
| --- | --- | --- |
| Turkish | tr-TR-EmelNeural | Length and transition around ğ in ağaç |
| Ukrainian | uk-UA-PolinaNeural | Final stress in молоко, then compare the stress switch in the app |
| Japanese | ja-JP-NanamiNeural | 二人です。 should start with ふたり |
| Standard Arabic | ar-SA-ZariyahNeural | مِنْ فَضْلِكْ should end without an extra vowel |
| Egyptian Arabic | ar-EG-SalmaNeural | Listen for the Egyptian vowel in إيه and the question melody |

## Compare neural voices offline

Run `npm run voices` with Node 22 or newer and open `dist/voice-trial/review.html` in a browser. The page embeds ten MP3s. Select a language and switch between A and B to hear two preset voices read the same phrase. Both buttons start at the beginning. Press the active button to stop. The page plays the same clips on every device without calling the browser speech engine. Only the separate Microsoft and Google links require a connection. Those demos use different sentences.

These are AI-generated review samples from [Supertone Supertonic 3](https://huggingface.co/Supertone/supertonic-3/tree/3cadd1ee6394adea1bd021217a0e650ede09a323) using its stock voices under the [BigScience Open RAIL-M license](https://huggingface.co/Supertone/supertonic-3/blob/3cadd1ee6394adea1bd021217a0e650ede09a323/LICENSE). Both Arabic examples use the model's general `ar` setting. The course labels describe the text. A fluent Egyptian listener still needs to assess the accent. Transcription checks can flag missing words but cannot establish that a voice sounds natural.

### Regenerating the samples

The reviewed inputs, preset IDs and settings are in `scripts/voice-samples/phrases.json`. To replace a clip, use a Python environment with `supertonic==1.3.1`, NumPy and FFmpeg with libmp3lame. Run `python scripts/voice-samples/render.py /path/to/supertonic-3` with a local copy of the linked model containing `onnx` and `voice_styles`. The script runs locally, matches loudness and measures each waveform. It updates the MP3s and `index.json`. Regenerate the page, check every changed clip with a fluent speaker, and keep the manifest with the audio. The page generator checks input and clip hashes before embedding anything.

## Optional Azure trial

The same offline command also prints the five Azure trial inputs and counts unique course headword readings per locale. One reading can serve multiple entries. Counts exclude markup, example sentences, alternate speakers and slow playback. Provider billing counts may differ.

Only after approving provider terms, text transfer and costs, use a dedicated Azure Speech resource with a small spending limit. Set SPEECH_KEY and SPEECH_REGION in the local process environment. Run `npm run voices -- --render` from the repository root. The command sends the five fixed course samples to the named Azure region, one at a time, and saves WAV files under ignored dist/voice-trial. It reuses files with the same voice and input. These extra players are labelled with the Azure voice and word. Keep their WAV files beside the HTML file. No credentials, trial script or generated audio ship in the app. No user text, recording, personal voice or cloned voice is involved.

Before distributing audio, check redistribution rights, review samples with fluent speakers, and compare on speakers and headphones. A locale label alone cannot establish a dialect or pronunciation. For a larger pilot, start with a small reviewed set of difficult readings. Key each recording by voice and exact spoken input so an edited spelling, alternate reading or slower phrase still uses the learner's device. Keep downloads optional and check the package size and offline behaviour on both phones.

The web and native apps still use their platform speech engines. A voice marked online sends the spoken text to its provider. No Azure API request or subscription is required to use Verbuzo.

[Microsoft voice catalogue](https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts) · [REST speech synthesis](https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech)
