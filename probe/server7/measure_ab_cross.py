"""Leak against one shared voice, using stems already written by measure_ab.py."""

from __future__ import annotations

import sys
from pathlib import Path

from measure_ab import find_stem, leaked, midi_notes
from notes import notes_from_audio


def shared(left: list[dict], right: list[dict]) -> list[dict]:
    return [note for note in left if any(
        note["midi"] == other["midi"]
        and note["start"] < other["end"]
        and other["start"] < note["end"]
        for other in right
    )]


def main() -> None:
    out = Path(sys.argv[1])
    demucs = out / "demucs"
    roformer = out / "roformer"
    voice = {
        "demucs": notes_from_audio(str(find_stem(demucs, "vocals"))),
        "roformer": notes_from_audio(str(find_stem(roformer, "vocals"))),
    }
    common = shared(voice["demucs"], voice["roformer"])
    print(f"vocal notes demucs {len(voice['demucs'])} roformer {len(voice['roformer'])} shared {len(common)}", flush=True)
    pianos = {
        ("demucs", "basic"): notes_from_audio(str(find_stem(demucs, "piano"))),
        ("demucs", "transkun"): midi_notes(out / "demucs-transkun.mid"),
        ("demucs", "bytedance"): midi_notes(out / "demucs-bytedance.mid"),
        ("roformer", "basic"): notes_from_audio(str(find_stem(roformer, "piano"))),
        ("roformer", "transkun"): midi_notes(out / "roformer-transkun.mid"),
        ("roformer", "bytedance"): midi_notes(out / "roformer-bytedance.mid"),
    }
    for (name, reader), notes in pianos.items():
        print(
            f"{name} {reader} own {leaked(notes, voice[name])} "
            f"demucs_voice {leaked(notes, voice['demucs'])} "
            f"shared_voice {leaked(notes, common)}",
            flush=True,
        )


if __name__ == "__main__":
    main()
