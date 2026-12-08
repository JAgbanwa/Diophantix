"""Exact chunk concatenation and direct checkpoint seeking regression tests."""

from __future__ import annotations

import base64
import json
import unittest
from fractions import Fraction
from decimal import Decimal
from itertools import islice, product
from unittest.mock import patch

from app import n_sym, parse_general_eq, x_sym, y_sym
from bounded_search import bounded_search_events
from rational_search import ExactRationalPlan, ExactRationalSearchError, iter_domain_product


VARIABLES = (n_sym, x_sym, y_sym)


def point_rows(events):
    return [
        (row["n"], row["x"], row["y"])
        for event in events if event["type"] == "solutions"
        for row in event["data"]
    ]


def final_event(events):
    return next(event for event in events if event["type"] == "done")


def alter_cursor(cursor, **changes):
    payload = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
    payload.update(changes)
    return base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=").decode()


class DirectSeekTests(unittest.TestCase):
    def test_every_suffix_matches_the_original_shell_face_order(self):
        # This independent shell oracle specifies ordering, not just set equality.
        grids = (
            (), (range(0),), (range(-5, -2),),
            (range(-3, 2), range(4, 6)),
            (range(2), range(1, 4), (Fraction(1, 2), Fraction(-2, 3))),
        )
        for axes in grids:
            ranked = [
                sorted(axis, key=lambda value: (abs(value), value))
                if isinstance(axis, range) else list(axis)
                for axis in axes
            ]
            indices = list(product(*(range(len(axis)) for axis in ranked)))
            indices.sort(key=lambda point: (
                max(point, default=-1),
                -next((i for i, value in enumerate(point) if value == max(point)), -1),
                point,
            ))
            expected = [tuple(Fraction(ranked[i][index]) for i, index in enumerate(point))
                        for point in indices]
            for start in range(len(expected) + 1):
                with self.subTest(axes=axes, start=start):
                    self.assertEqual(list(iter_domain_product(axes, start_index=start)), expected[start:])

    def test_huge_offsets_seek_without_visiting_the_prefix(self):
        radius = 10**80
        axes = (range(radius + 2), range(radius + 2), range(radius + 2))
        # Shell r begins at r^3 with its last-axis face, then lexicographic axes.
        self.assertEqual(list(islice(iter_domain_product(axes, start_index=radius**3), 3)), [
            (Fraction(0), Fraction(0), Fraction(radius)),
            (Fraction(0), Fraction(1), Fraction(radius)),
            (Fraction(0), Fraction(2), Fraction(radius)),
        ])
        # Asymmetric axes saturate; the last point still has a direct address.
        self.assertEqual(list(iter_domain_product(
            (range(1), range(radius + 1)), start_index=radius,
        )), [(Fraction(0), Fraction(radius))])

    def test_invalid_start_indices_are_rejected(self):
        for index in (-1, 1.5, True, 5):
            with self.subTest(index=index), self.assertRaises(ExactRationalSearchError):
                list(iter_domain_product((range(4),), start_index=index))


class ResumableSearchTests(unittest.TestCase):
    def run_search(self, equation="4*y^2 = 1", *, bounds=None, domains=None, **options):
        expression = parse_general_eq(equation, preserve_structure=True)
        effective = dict(height=3, solution_limit=1000, timeout_seconds=30, resumable=True)
        effective.update(options)
        return list(bounded_search_events(
            expression, VARIABLES,
            bounds or {n_sym: (0, 0), x_sym: (0, 0), y_sym: (-1, 1)},
            domains or {n_sym: "integer", x_sym: "integer", y_sym: "rational"},
            **effective,
        ))

    def whole_and_chunks(self, equation, **options):
        original = self.run_search(equation, **options)
        self.assertTrue(final_event(original)["complete"], original)
        cursor = None
        accumulated = []
        chunks = []
        # Tiny output/assignment budgets exercise both mid-fiber and between-
        # assignment checkpoints; no request is permitted to replay a prefix.
        for _ in range(1000):
            chunk = self.run_search(
                equation, **options, resume_cursor=cursor,
                solution_limit=1, assignment_limit=2,
            )
            done = final_event(chunk)
            self.assertEqual(done["chunk_start_cursor"], cursor)
            self.assertEqual(done["chunk_solutions"], len(point_rows(chunk)))
            chunks.append(done)
            accumulated.extend(point_rows(chunk))
            if done["scope_exhausted"]:
                self.assertIsNone(done["next_cursor"])
                if cursor is not None:
                    self.assertFalse(done["complete"])
                    self.assertFalse(done["full_box_complete"])
                break
            self.assertIn(done["stop_reason"], {"chunk_results", "chunk_assignments"})
            self.assertNotEqual(done["next_cursor"], cursor)
            cursor = done["next_cursor"]
        else:
            self.fail("Chunk sequence did not finish its small finite scope.")
        self.assertEqual(accumulated, point_rows(original))
        self.assertEqual(len(accumulated), len(set(accumulated)))
        self.assertEqual(chunks[-1]["assignments_checked_exact"], final_event(original)["candidate_pairs_exact"])
        return chunks

    def test_two_roots_resume_inside_one_assignment(self):
        first = self.run_search(solution_limit=1)
        first_done = final_event(first)
        self.assertEqual(point_rows(first), [("0", "0", "-1/2")])
        self.assertEqual(first_done["assignments_checked_exact"], "0")
        self.assertEqual(first_done["stop_reason"], "chunk_results")
        second = self.run_search(solution_limit=1, resume_cursor=first_done["next_cursor"])
        self.assertEqual(point_rows(second), [("0", "0", "1/2")])
        done = final_event(second)
        self.assertTrue(done["scope_exhausted"])
        self.assertFalse(done["coverage_from_origin"])
        self.assertFalse(done["complete"])
        self.assertIsNone(done["next_cursor"])
        self.assertEqual(done["assignments_checked_exact"], "1")

    def test_assignment_and_result_batches_equal_full_original_equation(self):
        self.whole_and_chunks(
            "y^2 = 1 + (36*n^3+54*n^2+27*n-58)/(x*(6*n+3+x)^2)",
            bounds={n_sym: (12, 14), x_sym: (-145, -142), y_sym: (-1, 1)},
            coprime_nx=True,
        )

    def test_free_integer_and_rational_fibers_are_exact_across_chunks(self):
        for domain in ("integer", "rational", "all"):
            with self.subTest(domain=domain):
                chunks = self.whole_and_chunks(
                    "n*y = x", bounds={n_sym: (0, 1), x_sym: (0, 1), y_sym: (-2, 2)},
                    domains={n_sym: "integer", x_sym: "integer", y_sym: domain},
                )
                if domain != "integer":
                    self.assertTrue(any("y" in done["rational_height_variables"] for done in chunks))

    def test_constant_identity_keeps_holes_across_assignment_chunks(self):
        self.whole_and_chunks(
            "x/x = 1", bounds={n_sym: (-1, 1), x_sym: (-1, 1), y_sym: (-1, 1)},
            domains={variable: "integer" for variable in VARIABLES},
        )

    def test_cancelled_and_nested_denominator_guards_survive_resume(self):
        for equation in ("y=(x-1)/(x-1)", "y=1/(1/x)"):
            with self.subTest(equation=equation):
                self.whole_and_chunks(
                    equation, bounds={n_sym: (-1, 1), x_sym: (-1, 2), y_sym: (-1, 2)},
                    domains={variable: "integer" for variable in VARIABLES},
                )

    def test_empty_and_contradictory_scopes_finish_without_cursor(self):
        for options in (
            {"equation": "1=2"},
            {"equation": "y=n+x", "domains": {variable: "rational" for variable in VARIABLES}, "height": 1},
        ):
            with self.subTest(options=options):
                done = final_event(self.run_search(**options))
                self.assertTrue(done["scope_exhausted"])
                self.assertTrue(done["complete"])
                self.assertIsNone(done["next_cursor"])

    def test_time_chunk_after_one_root_continues_at_next_root(self):
        now = [0.0]
        original_verifies = ExactRationalPlan.verifies

        def verify_then_expire(plan, point):
            result = original_verifies(plan, point)
            now[0] = 2.0
            return result

        with patch("bounded_search.time.monotonic", side_effect=lambda: now[0]), patch.object(
            ExactRationalPlan, "verifies", verify_then_expire,
        ):
            first = self.run_search(timeout_seconds=1)
        done = final_event(first)
        self.assertEqual(done["stop_reason"], "chunk_time")
        self.assertEqual(point_rows(first), [("0", "0", "-1/2")])
        second = self.run_search(resume_cursor=done["next_cursor"])
        self.assertEqual(point_rows(first) + point_rows(second), [("0", "0", "-1/2"), ("0", "0", "1/2")])
        self.assertTrue(final_event(second)["scope_exhausted"])

    def test_skipped_roots_are_not_repeated_after_time_checkpoint(self):
        # A noninteger y domain rejects +/-1. The clock expires after those
        # roots, and the next assignment must be the one resumed.
        first = self.run_search(
            "y^2=n", bounds={n_sym: (1, 2), x_sym: (0, 0), y_sym: (-2, 2)},
            assignment_limit=1,
        )
        self.assertEqual(point_rows(first), [])
        done = final_event(first)
        self.assertEqual(done["assignments_checked_exact"], "1")
        second = self.run_search(
            "y^2=n", bounds={n_sym: (1, 2), x_sym: (0, 0), y_sym: (-2, 2)},
            resume_cursor=done["next_cursor"],
        )
        self.assertEqual(point_rows(second), [])
        self.assertTrue(final_event(second)["scope_exhausted"])

    def test_fingerprint_rejects_changed_inputs_including_cancelled_holes(self):
        bounds = {n_sym: (0, 1), x_sym: (-1, 1), y_sym: (1, 1)}
        domains = {variable: "integer" for variable in VARIABLES}
        first = self.run_search("y=1", bounds=bounds, domains=domains, solution_limit=1)
        cursor = final_event(first)["next_cursor"]
        changes = (
            {"equation": "y=x/x"}, {"height": 4}, {"coprime_nx": True},
            {"skip_zero_n": True}, {"skip_zero_x": True},
            {"bounds": {**bounds, n_sym: (0, 2)}},
            {"domains": {**domains, y_sym: "all"}},
        )
        for change in changes:
            with self.subTest(change=change):
                options = {"equation": "y=1", "bounds": bounds, "domains": domains, "resume_cursor": cursor}
                options.update(change)
                events = self.run_search(**options)
                self.assertEqual(events[0]["type"], "error")
                self.assertIn("resume cursor", events[0]["message"])

    def test_invalid_cursor_tokens_and_positions_are_rejected(self):
        first = self.run_search(solution_limit=1)
        cursor = final_event(first)["next_cursor"]
        bad = (
            "", "bad!", "a" * 32769, alter_cursor(cursor, v=2), alter_cursor(cursor, v=True),
            alter_cursor(cursor, a="2"), alter_cursor(cursor, a="1", r="1"),
            alter_cursor(cursor, a="-1"), alter_cursor(cursor, a="01"),
            alter_cursor(cursor, a=0), alter_cursor(cursor, r="100"),
        )
        for token in bad:
            with self.subTest(token=token[:90]):
                events = self.run_search(resume_cursor=token)
                self.assertTrue(any(event["type"] == "error" or event.get("stop_reason") == "search_error" for event in events), events)
                self.assertFalse(any(event.get("complete") for event in events))
                self.assertFalse(any(event.get("next_cursor") for event in events))
        events = self.run_search(resume_cursor=cursor, resumable=False)
        self.assertEqual(events[0]["type"], "error")

    def test_cursor_seek_far_beyond_machine_integer_positions(self):
        bound = 10**80
        bounds = {n_sym: (0, 0), x_sym: (0, bound), y_sym: (Fraction(1, 2), Fraction(1, 2))}
        first = self.run_search("2*y=1", bounds=bounds, solution_limit=1)
        cursor = alter_cursor(final_event(first)["next_cursor"], a=str(bound), r="0")
        last = self.run_search("2*y=1", bounds=bounds, resume_cursor=cursor)
        self.assertEqual(point_rows(last), [("0", str(bound), "1/2")])
        done = final_event(last)
        self.assertEqual(done["chunk_start_assignment_exact"], str(bound))
        self.assertEqual(done["chunk_assignments_checked_exact"], "1")
        self.assertEqual(done["assignments_checked_exact"], str(bound + 1))
        self.assertTrue(done["scope_exhausted"])
        # An unsigned cursor cannot prove that the claimed prefix was searched.
        self.assertFalse(done["complete"])

    def test_positions_beyond_python_decimal_digit_limit_are_serializable(self):
        bound = 10**2200
        bounds = {n_sym: (0, bound), x_sym: (0, bound), y_sym: (Fraction(1, 2), Fraction(1, 2))}
        first = self.run_search("2*y=1", bounds=bounds, solution_limit=1)
        count = (bound + 1)**2
        cursor = alter_cursor(
            final_event(first)["next_cursor"], a=format(Decimal(count - 1), "f"), r="0",
        )
        last = self.run_search("2*y=1", bounds=bounds, resume_cursor=cursor)
        done = final_event(last)
        self.assertGreater(len(done["assignments_checked_exact"]), 4300)
        self.assertEqual(done["assignments_checked_exact"], format(Decimal(count), "f"))
        self.assertEqual(done["chunk_assignments_checked_exact"], "1")
        self.assertTrue(done["scope_exhausted"])
        json.dumps(last)  # No process-wide int string conversion override needed.

    def test_no_progress_time_chunk_is_explicit(self):
        done = final_event(self.run_search(timeout_seconds=0))
        self.assertEqual(done["stop_reason"], "chunk_time")
        self.assertFalse(done["chunk_made_progress"])
        self.assertIsNotNone(done["next_cursor"])
        self.assertFalse(done["scope_exhausted"])

    def test_fatal_evaluation_error_never_returns_advancing_cursor(self):
        with patch.object(ExactRationalPlan, "roots_for", side_effect=RuntimeError("failure")):
            events = self.run_search()
        done = final_event(events)
        self.assertFalse(done["scope_exhausted"])
        self.assertEqual(done["stop_reason"], "search_error")
        self.assertIsNone(done["next_cursor"])

    def test_evaluator_timeout_is_not_confused_with_safe_chunk_boundary(self):
        with patch.object(ExactRationalPlan, "verifies", side_effect=TimeoutError("external evaluator failed")):
            events = self.run_search()
        done = final_event(events)
        self.assertEqual(done["stop_reason"], "search_error")
        self.assertIsNone(done["next_cursor"])
        self.assertEqual(point_rows(events), [])

    def test_continuous_search_does_not_emit_obsolete_stop_warning(self):
        events = self.run_search(bounds={n_sym: (-10**20, 10**20), x_sym: (-10**20, 10**20), y_sym: (-1, 1)}, solution_limit=1)
        self.assertFalse(any(event["type"] == "warning" for event in events))
        self.assertEqual(final_event(events)["stop_reason"], "chunk_results")


if __name__ == "__main__":
    unittest.main()
