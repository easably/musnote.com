"""Compare one Demucs shift with ten on one song. Not used by the server.

Prints loudness, note counts, short piano notes, and piano notes that
share pitch and time with the voice.
"""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

import audio_in
from notes import notes_from_audio
from stems import NOTE_STEM_IDS, STEM_IDS, is_quiet, parse_mean_volume_db


def mean_volume_db(path: str) -> float | None:
    import subprocess

    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", path, "-af", "volumedetect", "-f", "null", "-"],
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


def separate_once(separator, wav: Path, shifts: int, work: Path) -> dict:
    from demucs.api import save_audio

    separator.update_parameter(shifts=shifts, callback=None, progress=False)
    _origin, sources = separator.separate_audio_file(wav)
    song_dir = work / f"shifts-{shifts}"
    song_dir.mkdir(parents=True, exist_ok=True)
    rows = {}
    for stem_id in STEM_IDS:
        source = sources[stem_id]
        path = song_dir / f"{stem_id}.wav"
        save_audio(source, str(path), samplerate=separator.samplerate)
        mean_db = mean_volume_db(str(path))
        notes: list[dict] = []
        if stem_id in NOTE_STEM_IDS and not is_quiet(mean_db):
            notes = notes_from_audio(str(path))
        rows[stem_id] = {"db": mean_db, "notes": notes}
    return rows


def cell(row: dict) -> str:
    db = row["db"]
    loud = "—" if db is None else f"{db:.1f}"
    return f"{loud} dB, {len(row['notes'])} notes"


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: measure_passes.py SONG")
    src = Path(sys.argv[1])
    from demucs.api import Separator

    separator = Separator(model="htdemucs_6s", shifts=1, progress=False)
    print(type(separator.model).__name__, len(getattr(separator.model, "models", [separator.model])))
    with tempfile.TemporaryDirectory(prefix="musnote-measure-") as work:
        root = Path(work)
        wav = root / "input.wav"
        audio_in.to_wav(src, wav)
        one = separate_once(separator, wav, 1, root)
        ten = separate_once(separator, wav, 10, root)
    print("| stem | 1 pass | 10 passes |")
    print("|---|---|---|")
    for stem_id in STEM_IDS:
        print(f"| {stem_id} | {cell(one[stem_id])} | {cell(ten[stem_id])} |")
    print(
        "| piano shorter than 120 ms | "
        f"{short_notes(one['piano']['notes'])} | {short_notes(ten['piano']['notes'])} |"
    )
    print(
        "| piano notes also in the voice | "
        f"{leaked(one['piano']['notes'], one['vocals']['notes'])} | "
        f"{leaked(ten['piano']['notes'], ten['vocals']['notes'])} |"
    )


if __name__ == "__main__":
    main()
