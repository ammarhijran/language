"""Developer-only regeneration of the fixed, synthetic comparisons. See docs/voices.md."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from supertonic import TTS

ROOT = Path(__file__).resolve().parent


def encode(wave, path):
    # Match loudness across the pair, with headroom for MP3 playback.
    subprocess.run([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(wave),
        "-map_metadata", "-1", "-af", "loudnorm=I=-18:TP=-2:LRA=11",
        "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "112k", str(path),
    ], check=True)
    # Compute the display from the encoded file, including any encoder delay.
    pcm = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "f32le", "-",
    ])
    audio = np.frombuffer(pcm, dtype="<f4")
    if not 16000 < audio.size < 160000 or not 0.02 < np.max(np.abs(audio)) < 1:
        raise ValueError(f"Check duration or level of {path.name}")
    bins = np.array([np.sqrt(np.mean(chunk**2)) for chunk in np.array_split(audio, 64)])
    return {
        "digest": hashlib.sha256(path.read_bytes()).hexdigest(),
        "seconds": round(audio.size / 16000, 2),
        "levels": np.rint(100 * (bins / bins.max())**0.6).astype(int).tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path, help="Local copy of the Supertonic 3 model and preset voices")
    args = parser.parse_args()
    model = TTS(model="supertonic-3", model_dir=args.model_dir, auto_download=False,
                intra_op_num_threads=2, inter_op_num_threads=1)
    phrases = ROOT / "phrases.json"
    manifest = {"source": hashlib.sha256(phrases.read_bytes()).hexdigest(), "clips": {}}
    with tempfile.TemporaryDirectory() as tmp:
        wave = Path(tmp) / "source.wav"
        for item in json.loads(phrases.read_text(encoding="utf8")):
            for style in item["styles"]:
                name = f"{item['lang']}-{style}.mp3"
                np.random.seed(item.get("seed", 41))
                audio, _ = model.synthesize(
                    item["text"], voice_style=model.get_voice_style(voice_name=style),
                    lang=item["lang"].split("-")[0], total_steps=12, speed=item.get("speed", 1.03),
                )
                model.save_audio(audio, str(wave))
                manifest["clips"][name] = encode(wave, ROOT / name)
                print(name, flush=True)
    (ROOT / "index.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
