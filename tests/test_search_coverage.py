"""Independent coverage checks for the bounded coordinate search."""

from __future__ import annotations

import json
import unittest
from fractions import Fraction
from math import gcd, isqrt
from unittest.mock import patch

from app import app


USER_EQUATION = (
    "y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)"
    "/(x*(6*n+3+x)^2)"
)


def original_equation_oracle(n_bounds, x_bounds, y_bounds, *, coprime=True,
                             noninteger=True):
    """Use integer square tests, independently of the symbolic solver.

    With D=x(6n+3+x)^2 and A=36n^3+54n^2+27n-58, y^2=(D+A)/D.
    For D != 0 this is a rational square exactly when D(D+A) is a
    nonnegative integer square; its square roots are +/-sqrt(D(D+A))/|D|.
    """
    points = set()
    for n_value in range(n_bounds[0], n_bounds[1] + 1):
        numerator = 36*n_value**3 + 54*n_value**2 + 27*n_value - 58
        for x_value in range(x_bounds[0], x_bounds[1] + 1):
            if coprime and gcd(n_value, x_value) != 1:
                continue
            denominator = x_value * (6*n_value + 3 + x_value)**2
            if denominator == 0:
                continue
            product = denominator * (denominator + numerator)
            if product < 0:
                continue
            square_root = isqrt(product)
            if square_root*square_root != product:
                continue
            positive_root = Fraction(square_root, abs(denominator))
            for y_value in {positive_root, -positive_root}:
                if noninteger and y_value.denominator == 1:
                    continue
                if y_bounds[0] <= y_value <= y_bounds[1]:
                    points.add((Fraction(n_value), Fraction(x_value), y_value))
    return points


def read_sse(response):
    return [
        json.loads(line.removeprefix("data: "))
        for frame in response.get_data(as_text=True).split("\n\n")
        for line in frame.splitlines()
        if line.startswith("data: ")
    ]


def solution_points(events):
    return {
        tuple(Fraction(str(solution[name])) for name in ("n", "x", "y"))
        for event in events if event["type"] == "solutions"
        for solution in event["data"]
    }


class BoundedSearchCoverageTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def search(self, **parameters):
        query = {
            "eq": USER_EQUATION,
            "search_scope": "bounded",
            "n_min": "0", "n_max": "15",
            "x_min": "-150", "x_max": "20",
            "y_min": "-1", "y_max": "1",
            "n_domain": "integer", "x_domain": "integer",
            "y_domain": "rational",
            "coprime_nx": "1",
            "rational_height": "1",
            "solution_limit": "1000",
            "deep_engine": "off",
        }
        query.update(parameters)
        return read_sse(self.client.get("/api/diophantine", query_string=query))

    def assert_completed(self, events, *, full_box=True):
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        start = next(event for event in events if event["type"] == "start")
        done = next(event for event in events if event["type"] == "done")
        self.assertEqual(start["search_scope"], "bounded")
        self.assertEqual(done["search_scope"], "bounded")
        self.assertTrue(done["complete"], done)
        self.assertEqual(done["full_box_complete"], full_box, done)
        self.assertEqual(done["candidate_pairs_checked"], done["candidate_pairs"])
        return done

    def test_original_equation_matches_independent_full_box_oracle(self):
        events = self.search()
        done = self.assert_completed(events)
        expected = original_equation_oracle((0, 15), (-150, 20), (-1, 1))
        self.assertEqual(expected, {
            (Fraction(13), Fraction(-144), Fraction(695, 756)),
            (Fraction(13), Fraction(-144), Fraction(-695, 756)),
        })
        self.assertEqual(solution_points(events), expected)
        self.assertEqual(done["candidate_pairs"], 16 * 171)
        self.assertEqual(done["rational_height_variables"], [])

    def test_original_equation_without_coprimality_matches_oracle(self):
        events = self.search(coprime_nx="0", y_min="-2", y_max="2")
        self.assert_completed(events)
        expected = original_equation_oracle(
            (0, 15), (-150, 20), (-2, 2), coprime=False,
        )
        self.assertEqual(solution_points(events), expected)
        self.assertIn((Fraction(2), Fraction(16), Fraction(63, 62)), expected)

    def test_huge_box_reaches_known_small_solution_without_height_truncation(self):
        # The independent radius-144 oracle has only this signed pair. A large
        # negative interval endpoint must not postpone it until that row ends.
        events = self.search(
            n_min="-1e13", n_max="1e13", x_min="-1e13", x_max="1e13",
            y_min="-1e13", y_max="1e13", solution_limit="2",
        )
        self.assertEqual(solution_points(events), {
            (Fraction(13), Fraction(-144), Fraction(695, 756)),
            (Fraction(13), Fraction(-144), Fraction(-695, 756)),
        })
        done = next(event for event in events if event["type"] == "done")
        self.assertLessEqual(done["assignments_checked"], 289**2)
        self.assertEqual(done["candidate_pairs"], (2 * 10**13 + 1)**2)
        self.assertEqual(done["rational_height_variables"], [])
        self.assertFalse(done["complete"])
        self.assertFalse(done["full_box_complete"])
        self.assertEqual(done["stop_reason"], "solution_limit")

    def test_solved_rational_roots_obey_inclusive_y_interval(self):
        for lower, upper in ((0, 1), (-1, 0), (1, 2), (-2, -1)):
            with self.subTest(y_bounds=(lower, upper)):
                events = self.search(
                    n_min="13", n_max="13", x_min="-144", x_max="-144",
                    y_min=str(lower), y_max=str(upper),
                )
                self.assert_completed(events)
                self.assertEqual(
                    solution_points(events),
                    original_equation_oracle((13, 13), (-144, -144), (lower, upper)),
                )

    def test_higher_degree_rational_coordinate_is_solved_without_height_cap(self):
        events = self.search(
            eq="8*y^3 = n+x",
            n_min="1", n_max="1", x_min="0", x_max="0",
            y_min="0", y_max="1",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(1), Fraction(0), Fraction(1, 2)),
        })
        self.assertEqual(done["rational_height_variables"], [])

    def test_non_y_solved_coordinate_also_obeys_its_interval(self):
        events = self.search(
            eq="4*n = 3*y",
            n_min="0", n_max="1", n_domain="rational",
            x_min="0", x_max="0",
            y_min="2", y_max="2", y_domain="integer",
            coprime_nx="0",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), set())

    def test_known_family_shortcuts_do_not_replace_the_bounded_grid(self):
        # n=13 lies outside H=1 and is absent from the family seed catalog.
        events = self.search(
            eq="y^2 = (36*n^3-19-12*x*n)^2-(2*x)^3",
            n_min="13", n_max="13", x_min="0", x_max="0",
            y_min="-80000", y_max="80000", y_domain="integer",
            coprime_nx="0", projection_mode="all", deep_engine="native",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(13), Fraction(0), Fraction(79073)),
            (Fraction(13), Fraction(0), Fraction(-79073)),
        })
        self.assertEqual(done["candidate_pairs"], 1)

    def test_integer_coordinates_and_roots_remain_exact_above_float_precision(self):
        huge = 2**53 + 1
        events = self.search(
            eq=f"y = {huge}*n+x",
            n_min="1", n_max="1", x_min="0", x_max="0",
            y_min=str(huge), y_max=str(huge), y_domain="integer",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(1), Fraction(0), Fraction(huge)),
        })

    def test_near_square_large_integer_does_not_create_false_root(self):
        huge = 10**32
        events = self.search(
            eq="y^2 = n+x",
            n_min=str(huge), n_max=str(huge), x_min="1", x_max="1",
            y_min=str(10**16), y_max=str(10**16), y_domain="integer",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), set())

    def test_absent_integer_coordinates_are_enumerated_fully(self):
        events = self.search(
            eq="2*y = 1",
            n_min="1", n_max="2", x_min="3", x_max="4",
            y_min="0", y_max="1",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(1), Fraction(3), Fraction(1, 2)),
            (Fraction(1), Fraction(4), Fraction(1, 2)),
            (Fraction(2), Fraction(3), Fraction(1, 2)),
        })
        self.assertEqual(done["candidate_pairs"], 4)

    def test_absent_rational_coordinate_reports_height_restricted_coverage(self):
        events = self.search(
            eq="y = 1",
            n_min="0", n_max="1", n_domain="rational",
            x_min="0", x_max="0", y_min="1", y_max="1",
            y_domain="integer", rational_height="2", coprime_nx="0",
        )
        done = self.assert_completed(events, full_box=False)
        self.assertEqual(solution_points(events), {
            (Fraction(1, 2), Fraction(0), Fraction(1)),
        })
        self.assertIn("n", done["rational_height_variables"])

    def test_infinite_rational_fiber_is_not_claimed_as_a_complete_box(self):
        events = self.search(
            eq="n*y = x",
            n_min="0", n_max="0", x_min="0", x_max="0",
            rational_height="2", coprime_nx="0",
        )
        done = self.assert_completed(events, full_box=False)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(0), Fraction(1, 2)),
            (Fraction(0), Fraction(0), Fraction(-1, 2)),
        })
        self.assertIn("y", done["rational_height_variables"])

    def test_infinite_integer_fiber_is_finite_and_complete_inside_bounds(self):
        events = self.search(
            eq="n*y = x",
            n_min="0", n_max="0", x_min="0", x_max="0",
            y_min="-2", y_max="2", y_domain="integer", coprime_nx="0",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(0), Fraction(value)) for value in range(-2, 3)
        })

    def test_identically_zero_denominator_is_excluded_before_family_coverage(self):
        events = self.search(
            eq="y = (x-1)/(n+1)",
            n_min="-1", n_max="-1", x_min="1", x_max="1",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), set())
        self.assertEqual(done["rational_height_variables"], [])

    def test_cancelled_denominator_pole_survives_simplification(self):
        events = self.search(
            eq="y = (x-1)/(x-1)",
            n_min="0", n_max="0", x_min="0", x_max="2",
            y_min="1", y_max="1", y_domain="integer", coprime_nx="0",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(0), Fraction(1)),
            (Fraction(0), Fraction(2), Fraction(1)),
        })

    def test_nested_division_preserves_the_original_inner_pole(self):
        events = self.search(
            eq="y = 1/(1/x)",
            n_min="0", n_max="0", x_min="-1", x_max="1",
            y_min="-1", y_max="1", y_domain="integer", coprime_nx="0",
        )
        self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(-1), Fraction(-1)),
            (Fraction(0), Fraction(1), Fraction(1)),
        })

    def test_constant_identity_enumerates_integer_box_except_original_pole(self):
        events = self.search(
            eq="x/x = 1",
            n_min="0", n_max="1", x_min="-1", x_max="1",
            y_min="-1", y_max="1", y_domain="integer", coprime_nx="0",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(n_value), Fraction(x_value), Fraction(y_value))
            for n_value in (0, 1)
            for x_value in (-1, 1)
            for y_value in (-1, 0, 1)
        })
        self.assertEqual(done["candidate_pairs"], 18)

    def test_constant_contradiction_completes_without_enumerating_assignments(self):
        events = self.search(
            eq="1 = 2",
            n_min="0", n_max="1", x_min="-1", x_max="1",
            y_min="-1", y_max="1", y_domain="integer", coprime_nx="0",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), set())
        self.assertEqual(done["candidate_pairs"], 0)
        self.assertEqual(done["assignments_checked"], 0)

    def test_empty_height_one_rational_scan_reports_restricted_coverage(self):
        events = self.search(
            eq="y = n+x",
            n_min="-1", n_max="1", n_domain="rational",
            x_min="-1", x_max="1", x_domain="rational",
            y_min="-1", y_max="1", coprime_nx="0", rational_height="1",
        )
        done = self.assert_completed(events, full_box=False)
        self.assertEqual(solution_points(events), set())
        self.assertEqual(done["candidate_pairs"], 0)
        self.assertEqual(set(done["rational_height_variables"]), {"n", "x"})

    def test_decimal_literals_are_interpreted_as_exact_rationals(self):
        events = self.search(
            eq="0.1 + 0.2 = y",
            n_min="0", n_max="0", x_min="0", x_max="0",
            y_min="0", y_max="1", coprime_nx="0",
        )
        done = self.assert_completed(events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(0), Fraction(3, 10)),
        })
        self.assertEqual(done["rational_height_variables"], [])

    def test_solution_limit_reports_partial_coverage(self):
        events = self.search(
            n_min="13", n_max="13", x_min="-144", x_max="-144",
            solution_limit="1",
        )
        self.assertEqual(len(solution_points(events)), 1)
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertFalse(done["full_box_complete"])
        self.assertEqual(done["stop_reason"], "solution_limit")

    def test_enormous_pair_counts_remain_serializable_and_exact(self):
        # Each coordinate bound is within the accepted input size, but their
        # product exceeds both JS integer precision and Python's int->str cap.
        events = self.search(
            eq="2*y = 1", n_min="-1e2500", n_max="1e2500",
            x_min="-1e2500", x_max="1e2500", coprime_nx="0",
            solution_limit="1",
        )
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(0), Fraction(1, 2)),
        })
        expected = "4" + "0" * 2499 + "4" + "0" * 2499 + "1"
        for event_type in ("start", "done"):
            event = next(event for event in events if event["type"] == event_type)
            self.assertEqual(event["candidate_pairs_exact"], expected)
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertEqual(done["stop_reason"], "solution_limit")

    def test_server_timeout_reports_partial_coverage(self):
        with patch("app._SOFT_TIMEOUT", -1):
            events = self.search()
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertFalse(done["full_box_complete"])
        self.assertEqual(done["stop_reason"], "time_limit")

    def test_root_evaluation_failure_is_not_reported_as_complete(self):
        with patch(
            "rational_search.ExactRationalPlan.roots_for",
            side_effect=RuntimeError("Injected exact-root evaluation failure"),
        ):
            events = self.search(
                eq="8*y^3 = n+x",
                n_min="1", n_max="1", x_min="0", x_max="0",
                y_min="0", y_max="1",
            )
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertFalse(done["full_box_complete"])
        self.assertEqual(done["stop_reason"], "search_error")


if __name__ == "__main__":
    unittest.main()
