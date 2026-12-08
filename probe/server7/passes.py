"""How many Demucs shifts have finished.

The library reports the shift it is running, from zero, and repeats that
number on every chunk of the same shift. A new number means the previous
shift has finished: seeing 1 means 1 of 10 is done. The running shift is
not done until the next number, or until separation returns.
"""

from __future__ import annotations

PASSES_TOTAL = 10


def finished_passes(shift_idx: object, total: int = PASSES_TOTAL) -> int:
    """Shifts already finished when this shift index is the one now running."""
    if isinstance(shift_idx, bool) or not isinstance(shift_idx, int):
        return 0
    if shift_idx <= 0:
        return 0
    return min(shift_idx, total)


class PassWatch:
    """Tell the caller only when the finished-pass count grows."""

    def __init__(self, on_pass, total: int = PASSES_TOTAL) -> None:
        self._on_pass = on_pass
        self.total = total
        self.done = 0

    def observe(self, info: dict) -> None:
        if self._on_pass is None:
            return
        finished = finished_passes(info.get("shift_idx"), self.total)
        if finished <= self.done:
            return
        self.done = finished
        self._on_pass(finished)

    def complete(self) -> None:
        if self._on_pass is None or self.done >= self.total:
            return
        self.done = self.total
        self._on_pass(self.total)
