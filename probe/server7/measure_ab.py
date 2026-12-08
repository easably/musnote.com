"""Compare two separators and three piano note-takers on one song.

Not used by the server. Leaves port 8096 alone. Prints loudness, note
counts, short piano notes, and piano notes that share pitch and time
with the voice.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import time
from pathlib import Path

import audio_in
from notes import notes_from_audio
from stems import NOTE_STEM_IDS, STEM_IDS, is_quiet, parse_mean_volume_db


def mean_volume_db(path: Path) -> float | None:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
    )
    return parse_mean_volume_db(proc.stderr)


def overlaps(left: dict, right: dict) -> bool:
    return (
        left["midi"] == right["midi"]
        and left["start"] < right["end"]
        and right["start"] < left["end"]
    )


def leaked(piano: list[dict], vocals: list[dict]) -> int:
    return sum(1 for note in piano if any(overlaps(note, other) for other in vocals))


def short_notes(notes: list[dict]) -> int:
    return sum(1 for note in notes if note["end"] - note["start"] < 0.12)


def midi_notes(path: Path) -> list[dict]:
    import pretty_midi

    song = pretty_midi.PrettyMIDI(str(path))
    notes = []
    for instrument in song.instruments:
        if instrument.is_drum:
            continue
        for note in instrument.notes:
            midi = int(note.pitch)
            notes.append(
                {
                    "midi": midi,
                    "start": float(note.start),
                    "end": float(note.end),
                }
            )
    notes.sort(key=lambda item: (item["start"], item["midi"]))
    return notes


def find_stem(folder: Path, stem_id: str) -> Path:
    matches = [
        path
        for path in folder.rglob("*.wav")
        if stem_id in path.stem.lower() and "instrumental" not in path.stem.lower()
    ]
    if len(matches) != 1:
        names = ", ".join(path.name for path in folder.rglob("*.wav"))
        raise SystemExit(f"expected one {stem_id} wav in {folder}, found {names}")
    return matches[0]


def separate_demucs(wav: Path, dest: Path) -> float:
    from demucs.api import Separator, save_audio

    dest.mkdir(parents=True, exist_ok=True)
    separator = Separator(model="htdemucs_6s", shifts=10, progress=False)
    started = time.perf_counter()
    _origin, sources = separator.separate_audio_file(wav)
    elapsed = time.perf_counter() - started
    for stem_id in STEM_IDS:
        save_audio(sources[stem_id], str(dest / f"{stem_id}.wav"), samplerate=separator.samplerate)
    del separator
    import torch

    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return elapsed


def separate_roformer(wav: Path, dest: Path) -> float:
    from bs_roformer import BSRoformerSession

    inbox = dest.parent / "roformer-in"
    inbox.mkdir(parents=True, exist_ok=True)
    staged = inbox / "song.wav"
    if staged.resolve() != wav.resolve():
        shutil.copyfile(wav, staged)
    dest.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    with BSRoformerSession(device="cuda") as session:
        session.infer(str(inbox), store_dir=str(dest))
    return time.perf_counter() - started


def piano_basic(path: Path) -> tuple[list[dict], float]:
    started = time.perf_counter()
    notes = notes_from_audio(str(path))
    return notes, time.perf_counter() - started


def piano_transkun(path: Path, mid: Path) -> tuple[list[dict], float]:
    started = time.perf_counter()
    proc = subprocess.run(
        ["transkun", str(path), str(mid), "--device", "cuda"],
        capture_output=True,
        text=True,
        check=False,
    )
    elapsed = time.perf_counter() - started
    if proc.returncode != 0:
        raise SystemExit(proc.stderr[-2000:] or proc.stdout[-2000:])
    return midi_notes(mid), elapsed


def piano_bytedance(path: Path, mid: Path) -> tuple[list[dict], float]:
    import librosa
    from piano_transcription_inference import PianoTranscription, sample_rate

    # The package's own loader calls librosa.resample with the old argument order.
    audio, _ = librosa.load(str(path), sr=sample_rate, mono=True)
    weight = Path("/work/note_F1=0.9677_pedal_F1=0.9186.pth")
    model = PianoTranscription(device="cuda", checkpoint_path=str(weight))
    started = time.perf_counter()
    model.transcribe(audio, str(mid))
    elapsed = time.perf_counter() - started
    return midi_notes(mid), elapsed


def main() -> None:
    notes_only = len(sys.argv) == 3 and sys.argv[1] == "--notes-only"
    if notes_only:
        out = Path(sys.argv[2])
        demucs_dir = out / "demucs"
        roformer_dir = out / "roformer"
    elif len(sys.argv) == 3:
        src = Path(sys.argv[1])
        out = Path(sys.argv[2])
        out.mkdir(parents=True, exist_ok=True)
        wav = out / "input.wav"
        audio_in.to_wav(src, wav)
        demucs_dir = out / "demucs"
        roformer_dir = out / "roformer"
        print("separating demucs", flush=True)
        demucs_seconds = separate_demucs(wav, demucs_dir)
        print(f"demucs_seconds {demucs_seconds:.1f}", flush=True)
        print("separating roformer", flush=True)
        roformer_seconds = separate_roformer(wav, roformer_dir)
        print(f"roformer_seconds {roformer_seconds:.1f}", flush=True)
    else:
        raise SystemExit("usage: measure_ab.py SONG OUT | measure_ab.py --notes-only OUT")

    bundles = {"demucs": demucs_dir, "roformer": roformer_dir}
    vocal_notes = {}
    loudness = {}
    basic_counts = {}
    for name, folder in bundles.items():
        loudness[name] = {}
        basic_counts[name] = {}
        for stem_id in STEM_IDS:
            path = find_stem(folder, stem_id)
            loudness[name][stem_id] = mean_volume_db(path)
            count = 0
            if stem_id in NOTE_STEM_IDS and not is_quiet(loudness[name][stem_id]):
                count = len(notes_from_audio(str(path)))
            basic_counts[name][stem_id] = count
            print(f"{name} {stem_id} {loudness[name][stem_id]} dB {count} basic", flush=True)
        vocal_notes[name] = notes_from_audio(str(find_stem(folder, "vocals")))

    readers = (
        ("basic", piano_basic),
        ("transkun", piano_transkun),
        ("bytedance", piano_bytedance),
    )
    best_leak = None
    best_name = None
    for name, folder in bundles.items():
        piano = find_stem(folder, "piano")
        for reader_name, reader in readers:
            mid = out / f"{name}-{reader_name}.mid"
            if reader_name == "basic":
                notes, seconds = reader(piano)
            else:
                notes, seconds = reader(piano, mid)
            leak = leaked(notes, vocal_notes[name])
            short = short_notes(notes)
            print(
                f"{name} piano {reader_name} notes {len(notes)} "
                f"short {short} leak {leak} seconds {seconds:.1f}",
                flush=True,
            )
            if best_leak is None or leak < best_leak:
                best_leak = leak
                best_name = (name, reader_name, piano, find_stem(folder, "vocals"))

    if best_name is not None:
        chosen, reader_name, piano, vocals = best_name
        best = out / "best"
        best.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(piano, best / "piano.wav")
        shutil.copyfile(vocals, best / "vocals.wav")
        print(f"best {chosen} {reader_name} leak {best_leak}", flush=True)


if __name__ == "__main__":
    main()
