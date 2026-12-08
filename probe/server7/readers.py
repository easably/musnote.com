"""Note lists for one already-separated stem.

Basic Pitch is the default. Piano can also be read by Transkun and by the
ByteDance model. Vocals and the other stems stay on Basic Pitch.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from notes import notes_from_audio

PIANO_CHECKPOINT = os.environ.get(
    "PIANO_CHECKPOINT",
    "/var/cache/piano/note_F1=0.9677_pedal_F1=0.9186.pth",
)

# Piano is the only stem with three readers. The other stems use Basic Pitch.
PIANO_VARIANTS = (
    ("demucs-basic", "demucs", "basic"),
    ("demucs-transkun", "demucs", "transkun"),
    ("demucs-bytedance", "demucs", "bytedance"),
    ("roformer-basic", "roformer", "basic"),
    ("roformer-transkun", "roformer", "transkun"),
    ("roformer-bytedance", "roformer", "bytedance"),
)
VARIANTS_TOTAL = len(PIANO_VARIANTS)


def midi_notes(path: Path) -> list[dict]:
    import pretty_midi

    from notes import note_name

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
                    "name": note_name(midi),
                    "start": round(float(note.start), 3),
                    "end": round(float(note.end), 3),
                    "velocity": round(float(note.velocity) / 127, 3),
                }
            )
    notes.sort(key=lambda item: (item["start"], item["midi"]))
    return notes


def read_basic(path: Path) -> list[dict]:
    return notes_from_audio(str(path))


def read_transkun(path: Path, work: Path) -> list[dict]:
    mid = work / f"{path.stem}-transkun.mid"
    proc = subprocess.run(
        ["transkun", str(path), str(mid), "--device", "cuda"],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr[-2000:] or "transkun failed")
    return midi_notes(mid)


_bytedance = None


def bytedance_model():
    """One ByteDance reader for the life of the process, same idea as Demucs."""
    global _bytedance
    if _bytedance is None:
        from piano_transcription_inference import PianoTranscription

        _bytedance = PianoTranscription(device="cuda", checkpoint_path=PIANO_CHECKPOINT)
    return _bytedance


def read_bytedance(path: Path, work: Path) -> list[dict]:
    import librosa
    from piano_transcription_inference import sample_rate

    audio, _ = librosa.load(str(path), sr=sample_rate, mono=True)
    mid = work / f"{path.stem}-bytedance.mid"
    bytedance_model().transcribe(audio, str(mid))
    return midi_notes(mid)


def read_piano(reader: str, path: Path, work: Path) -> list[dict]:
    if reader == "basic":
        return read_basic(path)
    if reader == "transkun":
        return read_transkun(path, work)
    if reader == "bytedance":
        return read_bytedance(path, work)
    raise RuntimeError(f"unknown reader {reader}")
