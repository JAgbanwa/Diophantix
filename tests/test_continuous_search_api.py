"""Public API checks for contiguous, exact searches across request boundaries."""

import unittest
from fractions import Fraction
from unittest.mock import patch

from app import app
from test_search_coverage import USER_EQUATION, read_sse, solution_points


class ContinuousSearchApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.query = {
            "eq": "2*y=n+x", "search_scope": "bounded", "resumable": "1",
            "n_min": "-2", "n_max": "2", "x_min": "-3", "x_max": "3",
            "y_min": "-3", "y_max": "3", "n_domain": "integer",
            "x_domain": "integer", "y_domain": "rational", "coprime_nx": "0",
            "rational_height": "1", "solution_limit": "2", "batch_assignments": "3",
        }

    def search(self, **overrides):
        return read_sse(self.client.get("/api/diophantine", query_string={**self.query, **overrides}))

    def test_continuous_batches_finish_beyond_each_individual_result_and_assignment_budget(self):
        cursor = None
        points = []
        checked = "0"
        batches = 0
        while batches < 100:
            events = self.search(**({"resume_cursor": cursor} if cursor else {}))
            self.assertFalse(any(event["type"] == "error" for event in events), events)
            done = events[-1]
            self.assertEqual(done["type"], "done")
            self.assertEqual(done["chunk_start_cursor"], cursor)
            self.assertEqual(done["chunk_start_assignment_exact"], checked)
            self.assertEqual(done["variable_domains"], {"n": "integer", "x": "integer", "y": "rational"})
            self.assertFalse(done["coprime_nx"])
            chunk = solution_points(events)
            self.assertEqual(done["chunk_solutions"], len(chunk))
            points.extend(chunk)
            checked = done["assignments_checked_exact"]
            batches += 1
            if done["scope_exhausted"]:
                # A server cannot attest to a client's earlier chunks. It must
                # report suffix exhaustion separately from full-scope completion.
                self.assertFalse(done["complete"])
                self.assertFalse(done["full_box_complete"])
                self.assertIsNone(done["next_cursor"])
                break
            self.assertIn(done["stop_reason"], {"chunk_assignments", "chunk_results"})
            self.assertIsInstance(done["next_cursor"], str)
            self.assertNotEqual(done["next_cursor"], cursor)
            cursor = done["next_cursor"]
        else:
            self.fail("The finite search failed to finish through continuation.")
        expected = {
            (Fraction(n), Fraction(x), Fraction(n+x, 2))
            for n in range(-2, 3) for x in range(-3, 4) if (n+x) % 2
        }
        self.assertGreater(batches, 2)
        self.assertEqual(checked, "35")
        self.assertEqual(len(points), len(set(points)))
        self.assertEqual(set(points), expected)

    def test_original_huge_box_advances_from_saved_position_with_adjustable_y(self):
        settings = {
            "eq": USER_EQUATION, "n_min": "-1e20", "n_max": "1e20",
            "x_min": "-1e20", "x_max": "1e20", "y_min": "1", "y_max": "1.10",
            "coprime_nx": "1", "batch_assignments": "1000", "solution_limit": "2000",
        }
        first = self.search(**settings)
        second = self.search(**settings, resume_cursor=first[-1]["next_cursor"])
        expected_count = str((2*10**20+1)**2)
        self.assertEqual(first[-1]["assignments_checked_exact"], "1000")
        self.assertEqual(second[-1]["assignments_checked_exact"], "2000")
        self.assertEqual(second[-1]["candidate_pairs_exact"], expected_count)
        self.assertFalse(second[-1]["scope_exhausted"])
        self.assertFalse(second[-1]["complete"])
        changed = self.search(**{**settings, "y_max": "1.20"}, resume_cursor=first[-1]["next_cursor"])
        self.assertEqual(changed[-1]["type"], "error")

    def test_continuous_mode_does_not_inherit_the_old_total_request_stop(self):
        with patch("app._SOFT_TIMEOUT", -1):
            events = self.search()
        self.assertIn(events[-1]["stop_reason"], {"chunk_assignments", "chunk_results"})
        self.assertIsInstance(events[-1]["next_cursor"], str)

    def test_invalid_continuation_options_are_structured_errors(self):
        for overrides in (
            {"resumable": "yes"}, {"batch_seconds": "0"}, {"batch_seconds": "31"},
            {"batch_seconds": "nan"}, {"batch_assignments": "0"},
            {"batch_assignments": "1000001"}, {"search_scope": "discovery"},
            {"resumable": "0", "resume_cursor": "abc"}, {"resume_cursor": "bad-cursor"},
            {"resume_cursor": "x"*65_537},
        ):
            with self.subTest(overrides={key: value[:50] for key, value in overrides.items()}):
                events = self.search(**overrides)
                self.assertEqual(events[-1]["type"], "error")
                self.assertFalse(any(event["type"] == "solutions" for event in events))


if __name__ == "__main__":
    unittest.main()
