"""Pass counting, without loading Demucs."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import jobs
from passes import PASSES_TOTAL, PassWatch, finished_passes


class FinishedPassesTest(unittest.TestCase):
    def test_a_new_shift_index_means_the_previous_one_finished(self):
        self.assertEqual(finished_passes(0), 0)
        self.assertEqual(finished_passes(1), 1)
        self.assertEqual(finished_passes(9), 9)
        self.assertEqual(finished_passes(10), 10)
        self.assertEqual(finished_passes(None), 0)
        self.assertEqual(finished_passes(True), 0)

    def test_repeated_chunks_of_one_shift_do_not_count_again(self):
        seen = []
        watch = PassWatch(seen.append)
        for _ in range(4):
            watch.observe({"shift_idx": 0, "state": "start"})
            watch.observe({"shift_idx": 0, "state": "end"})
        self.assertEqual(seen, [])
        watch.observe({"shift_idx": 1, "state": "start"})
        watch.observe({"shift_idx": 1, "state": "end"})
        watch.observe({"shift_idx": 2, "state": "start"})
        self.assertEqual(seen, [1, 2])
        watch.complete()
        self.assertEqual(seen, [1, 2, PASSES_TOTAL])
        watch.complete()
        self.assertEqual(seen, [1, 2, PASSES_TOTAL])

    def test_without_a_listener_nothing_is_stored(self):
        watch = PassWatch(None)
        watch.observe({"shift_idx": 3})
        watch.complete()
        self.assertEqual(watch.done, 0)


class JobPassesTest(unittest.TestCase):
    def setUp(self):
        self._root = tempfile.TemporaryDirectory()
        self._old = jobs.JOB_ROOT
        jobs.JOB_ROOT = Path(self._root.name)

    def tearDown(self):
        jobs.JOB_ROOT = self._old
        self._root.cleanup()

    def test_a_new_job_starts_at_zero_of_ten_and_only_grows(self):
        job_id = jobs.create(".wav", b"abc")
        view = jobs.public_view(job_id)
        self.assertEqual(view["passes_total"], 10)
        self.assertEqual(view["passes_done"], 0)

        jobs.mark_passes(job_id, 1)
        jobs.mark_passes(job_id, 1)
        text_after_repeat = (jobs.jobs_dir() / f"{job_id}.json").read_text()
        jobs.mark_passes(job_id, 1)
        self.assertEqual((jobs.jobs_dir() / f"{job_id}.json").read_text(), text_after_repeat)

        jobs.mark_passes(job_id, 2)
        view = jobs.public_view(job_id)
        self.assertEqual(view["passes_done"], 2)
        self.assertEqual(view["passes_total"], 10)


if __name__ == "__main__":
    unittest.main()
