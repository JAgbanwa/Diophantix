"""Transactional recovery and disk-backed accumulation, using the real solver."""

import csv
import json
import sqlite3
import tempfile
import unittest
from fractions import Fraction
from pathlib import Path
from unittest.mock import patch

from search_runner import (
    SearchJobError, backup_job, export_results, initialize_job, load_config,
    local_events, read_job, run_job,
)


class SearchRunnerTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.config = self.root / "job.json"
        self.database = self.root / "job.sqlite"
        self.query = {
            "eq": "2*y=n+x", "search_scope": "bounded",
            "n_min": "-2", "n_max": "2", "x_min": "-3", "x_max": "3",
            "y_min": "-3", "y_max": "3", "n_domain": "integer",
            "x_domain": "integer", "y_domain": "rational", "coprime_nx": "0",
            "rational_height": "1", "solution_limit": "2", "batch_assignments": "3",
        }
        self.config.write_text(json.dumps({"version": 1, "query": self.query}))

    def count_rows(self):
        with sqlite3.connect(self.database) as connection:
            return connection.execute("SELECT COUNT(*) FROM solutions").fetchone()[0]

    def test_resume_across_process_lifetimes_and_export_all_results(self):
        initial = initialize_job(self.config, self.database)
        self.assertEqual(initial["checked_exact"], "0")
        self.assertEqual(self.count_rows(), 0)
        first = run_job(self.database, max_batches=1)
        self.assertFalse(first["complete"])
        self.assertGreater(self.count_rows(), 0)
        complete = run_job(self.database)
        # Independently enumerate the small mixed-domain box, using Fraction only.
        expected = {(str(n), str(x), str(Fraction(n+x, 2)))
                    for n in range(-2, 3) for x in range(-3, 4) if (n+x) % 2}
        self.assertTrue(complete["complete"])
        self.assertTrue(complete["full_box_complete"])
        self.assertEqual(complete["checked_exact"], "35")
        self.assertEqual(int(complete["solution_count_exact"]), len(expected))
        self.assertGreater(int(complete["solution_count_exact"]), int(self.query["solution_limit"]))
        output = self.root / "solutions.csv"
        export_results(self.database, output)
        with output.open() as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual({(row["n"], row["x"], row["y"]) for row in rows}, expected)
        self.assertEqual(len(rows), len(expected))
        saved = json.loads(Path(str(output) + ".metadata.json").read_text())
        self.assertTrue(saved["complete"])
        self.assertEqual(saved["query"]["y_min"], "-3")
        def must_not_restart(_query):
            raise AssertionError("must not restart")
        self.assertEqual(run_job(self.database, event_source=must_not_restart), complete)

    def test_mid_batch_interruption_rolls_back_results_and_cursor_together(self):
        initialize_job(self.config, self.database)
        previous = run_job(self.database, max_batches=1)
        previous_rows = self.count_rows()
        def interrupted(query):
            for event in local_events(query):
                yield event
                if event["type"] == "solutions":
                    raise KeyboardInterrupt
        with self.assertRaises(KeyboardInterrupt):
            run_job(self.database, max_batches=1, event_source=interrupted)
        self.assertEqual(read_job(self.database), previous)
        self.assertEqual(self.count_rows(), previous_rows)
        finished = run_job(self.database)
        self.assertTrue(finished["complete"])
        self.assertEqual(int(finished["solution_count_exact"]), self.count_rows())

    def test_failure_to_save_checkpoint_does_not_commit_its_rows(self):
        previous = initialize_job(self.config, self.database)
        with patch("search_runner._write_state", side_effect=sqlite3.OperationalError("disk full")):
            with self.assertRaises(sqlite3.OperationalError):
                run_job(self.database, max_batches=1)
        self.assertEqual(read_job(self.database), previous)
        self.assertEqual(self.count_rows(), 0)

    def test_wrong_checkpoint_response_cannot_advance_job(self):
        previous = initialize_job(self.config, self.database)
        def wrong_done(query):
            for event in local_events(query):
                if event["type"] == "done":
                    event = {**event, "chunk_start_cursor": "unrelated"}
                yield event
        with self.assertRaises(SearchJobError):
            run_job(self.database, max_batches=1, event_source=wrong_done)
        self.assertEqual(read_job(self.database), previous)
        self.assertEqual(self.count_rows(), 0)

    def test_second_worker_cannot_race_the_current_checkpoint(self):
        initialize_job(self.config, self.database)
        with sqlite3.connect(self.database) as owner:
            owner.execute("BEGIN IMMEDIATE")
            with self.assertRaises(sqlite3.OperationalError):
                run_job(self.database, max_batches=1)
            owner.rollback()
        self.assertEqual(self.count_rows(), 0)
        self.assertEqual(read_job(self.database)["checked_exact"], "0")

    def test_database_backup_preserves_resume_position_and_results(self):
        initialize_job(self.config, self.database)
        previous = run_job(self.database, max_batches=1)
        backup = self.root / "backup.sqlite"
        backup_job(self.database, backup)
        self.assertEqual(read_job(backup), previous)
        complete = run_job(backup)
        self.assertTrue(complete["complete"])
        self.assertEqual(read_job(self.database), previous)
        with self.assertRaises(FileExistsError):
            backup_job(self.database, backup)

    def test_existing_job_is_never_overwritten_and_config_cannot_skip_prefix(self):
        previous = initialize_job(self.config, self.database)
        with self.assertRaises(FileExistsError):
            initialize_job(self.config, self.database)
        self.assertEqual(read_job(self.database), previous)
        self.query["resume_cursor"] = "foreign-prefix"
        self.config.write_text(json.dumps({"version": 1, "query": self.query}))
        with self.assertRaises(SearchJobError):
            load_config(self.config)

    def test_numeric_json_bounds_are_rejected_instead_of_rounded(self):
        self.query["n_min"] = -(10**20)  # JSON export must use exact strings.
        self.config.write_text(json.dumps({"version": 1, "query": self.query}))
        with self.assertRaises(SearchJobError):
            load_config(self.config)

    def test_rational_height_cutoff_survives_multi_batch_completion(self):
        self.query.update({
            "eq": "n*y=x", "n_min": "0", "n_max": "0", "x_min": "0", "x_max": "0",
            "y_min": "-2", "y_max": "2", "rational_height": "3", "solution_limit": "1",
        })
        self.config.write_text(json.dumps({"version": 1, "query": self.query}))
        initialize_job(self.config, self.database)
        complete = run_job(self.database)
        self.assertTrue(complete["complete"])
        self.assertFalse(complete["full_box_complete"])
        self.assertEqual(complete["rational_height_variables"], ["y"])
        self.assertTrue(complete["free_solved_coordinate"])


if __name__ == "__main__":
    unittest.main()
