"""Prepare the review clips from local files, or just rebuild the index. See docs/voices.md."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
FLEURS = "Google FLEURS (Conneau et al., 2022)"
LICENSE = "https://creativecommons.org/licenses/by/4.0/"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def encode(wave, path, filters="", tags=()):
    subprocess.run([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(wave),
        "-map_metadata", "-1", "-af", filters + "loudnorm=I=-18:TP=-2:LRA=11",
        "-ar", "44100", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "112k", *tags, str(path),
    ], check=True)


def excerpt(wave, path, row, source):
    if digest(wave) != source["sha256"]:
        raise ValueError(f"Unexpected source audio for {wave.name}")
    start, end = source["start"], source["end"]
    # Fade only the edges in the pauses. Keep the original pitch and timing.
    filters = (f"atrim=start={start}:end={end},asetpts=PTS-STARTPTS,highpass=f=70,"
               f"afade=t=in:d=0.015,afade=t=out:st={end - start - 0.04:.3f}:d=0.04,")
    data = row["fleurs"]
    link = f"https://huggingface.co/datasets/google/fleurs/blob/main/data/{data['locale']}/{data['split']}.tsv"
    credit = (f"{FLEURS}, sentence {data['id']}, {wave.name} ({start}-{end}s). {link} "
              f"CC BY 4.0 {LICENSE} Excerpt, filtering, fades, loudness adjustment and MP3 encoding.")
    encode(wave, path, filters, [
        "-metadata", f"title={row['title']} | {row['text']}",
        "-metadata", f"artist={FLEURS}", "-metadata", f"comment={credit}",
    ])


def measure(path):
    pcm = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "f32le", "-",
    ])
    audio = np.frombuffer(pcm, dtype="<f4")
    if not 16000 < audio.size < 160000 or not 0.02 < np.max(np.abs(audio)) < 1:
        raise ValueError(f"Check duration or level of {path.name}")
    bins = np.array([np.sqrt(np.mean(chunk**2)) for chunk in np.array_split(audio, 64)])
    return {
        "digest": digest(path),
        "seconds": round(audio.size / 16000, 2),
        "levels": np.rint(100 * (bins / bins.max())**0.6).astype(int).tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recordings", type=Path, help="Directory with the original Google FLEURS WAV files")
    parser.add_argument("--model-dir", type=Path, help="Recreate only the Egyptian clips using local Supertonic 3")
    args = parser.parse_args()
    if args.model_dir:
        from supertonic import TTS
        model = TTS(model="supertonic-3", model_dir=args.model_dir, auto_download=False,
                    intra_op_num_threads=2, inter_op_num_threads=1)

    phrases = ROOT / "phrases.json"
    manifest = {"source": digest(phrases), "clips": {}}
    with tempfile.TemporaryDirectory() as tmp:
        for row in json.loads(phrases.read_text(encoding="utf8")):
            for i, style in enumerate(row.get("styles", ["A", "B"])):
                name = f"{row['lang']}-{style}.mp3"
                output = Path(tmp) / name
                if "fleurs" in row and args.recordings:
                    source = row["fleurs"]["recordings"][i]
                    excerpt(args.recordings / source["file"], output, row, source)
                elif row["lang"] == "ar-EG" and args.model_dir:
                    wave = Path(tmp) / "source.wav"
                    np.random.seed(row["seed"])
                    audio, _ = model.synthesize(
                        row["text"], voice_style=model.get_voice_style(voice_name=style),
                        lang="ar", total_steps=12, speed=row["speed"],
                    )
                    model.save_audio(audio, str(wave))
                    encode(wave, output)
                manifest["clips"][name] = measure(output if output.exists() else ROOT / name)
                print(name, flush=True)
        for output in Path(tmp).glob("*.mp3"):
            (ROOT / output.name).write_bytes(output.read_bytes())
    (ROOT / "index.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
