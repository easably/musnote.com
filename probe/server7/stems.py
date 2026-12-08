"""What one separated recording looks like in the probe response.

A stem is one instrument (or the voice) after Demucs. drums are kept in the
list so the caller can see them, but they are not turned into piano notes.
"""

from __future__ import annotations

import re

# Mean volume at or below this is "nothing to show".
QUIET_MEAN_DB = -45.0
MAX_NOTES = 4000
STEM_IDS = ("vocals", "piano", "guitar", "bass", "other", "drums")
NOTE_STEM_IDS = ("vocals", "piano", "guitar", "bass", "other")


def parse_mean_volume_db(ffmpeg_log: str) -> float | None:
    match = re.search(r"mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB", ffmpeg_log)
    if not match:
        return None
    return float(match.group(1))


def is_quiet(mean_db: float | None) -> bool:
    return mean_db is not None and mean_db <= QUIET_MEAN_DB


def clip_notes(notes: list[dict]) -> tuple[list[dict], bool]:
    clipped = len(notes) > MAX_NOTES
    return notes[:MAX_NOTES], clipped


def stem_payload(
    stem_id: str,
    mean_db: float | None,
    notes: list[dict],
    variants: list[dict] | None = None,
) -> dict:
    quiet = is_quiet(mean_db)
    if stem_id == "drums" or quiet:
        notes = []
    notes, clipped = clip_notes(notes)
    payload = {
        "id": stem_id,
        "loudness_db": mean_db,
        "empty": quiet,
        "clipped": clipped,
        "notes": notes,
    }
    if variants:
        packed = []
        for variant in variants:
            variant_notes, variant_clipped = clip_notes(list(variant.get("notes") or []))
            if stem_id == "drums" or quiet:
                variant_notes = []
                variant_clipped = False
            packed.append(
                {
                    "id": variant["id"],
                    "separator": variant["separator"],
                    "reader": variant["reader"],
                    "notes": variant_notes,
                    "clipped": variant_clipped,
                }
            )
        payload["variants"] = packed
    return payload
