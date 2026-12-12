# Verbuzo voice trials

Settings > Audio plays a sample from the current course. Each course keeps its own speed. Read & Listen uses the same setting. The two Arabic varieties share the speed and have separate voice selectors. A saved choice wins while available. Automatic selection gives a small preference to the following voices when the device exposes them alongside comparable voices. For Standard Arabic it favours ar-SA and ar-001. The device may offer entirely different names.

| Course | Azure stock voice to audition | What a fluent listener should check |
| --- | --- | --- |
| Turkish | tr-TR-EmelNeural | Length and transition around ğ in ağaç |
| Ukrainian | uk-UA-PolinaNeural | Final stress in молоко, then compare the stress switch in the app |
| Japanese | ja-JP-NanamiNeural | 二人です。 should start with ふたり |
| Standard Arabic | ar-SA-ZariyahNeural | مِنْ فَضْلِكْ should end without an extra vowel |
| Egyptian Arabic | ar-EG-SalmaNeural | Listen for the Egyptian vowel in إيه and the question melody |

## Offline preview and optional audition

Run `npm run voices` with Node 22 or newer. It prints the five script inputs and counts unique course headword readings in each locale. Open dist/voice-trial/review.html in a browser to audition the device voices. The file works on its own. The optional render also adds players for the five WAV files beside it. One reading can serve multiple entries. The character counts exclude markup, example sentences, alternate speakers and slow playback. Use them to plan coverage. Provider billing counts may differ.

Only after approving provider terms, text transfer and costs, use a dedicated Azure Speech resource with a small spending limit. Set SPEECH_KEY and SPEECH_REGION in the local process environment. Run `npm run voices -- --render` from the repository root. The command sends the five fixed course samples to the named Azure region, one at a time, and saves WAV files under ignored dist/voice-trial. It reuses files with the same voice and input. No credentials, trial script or generated audio ship in the app. No user text, recording, personal voice or cloned voice is involved.

Before distributing audio, check redistribution rights, review samples with fluent speakers, and compare on speakers and headphones. A locale label alone cannot establish a dialect or pronunciation. For a larger pilot, start with a small reviewed set of difficult readings. Key each recording by voice and exact spoken input so an edited spelling, alternate reading or slower phrase still uses the learner's device. Keep downloads optional and check the package size and offline behaviour on both phones.

The web and native apps still use their platform speech engines. A voice marked online sends the spoken text to its provider. No Azure API request or subscription is required to use Verbuzo.

[Microsoft voice catalogue](https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts) · [REST speech synthesis](https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech)
