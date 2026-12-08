"""Exact decimal bounds and ordinary mathematical input at the API boundary."""

from __future__ import annotations

import json
import unittest
from fractions import Fraction
from unittest.mock import patch

from app import app


RAW_EQUATION = (
    "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2"
)
EXPLICIT_EQUATION = (
    "y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)/(x*(6*n+3+x)^2)"
)


def read_sse(response):
    return [
        json.loads(line.removeprefix("data: "))
        for frame in response.get_data(as_text=True).split("\n\n")
        for line in frame.splitlines()
        if line.startswith("data: ")
    ]


def points(events):
    return {
        tuple(Fraction(str(solution[name])) for name in ("n", "x", "y"))
        for event in events if event["type"] == "solutions"
        for solution in event["data"]
    }


class DecimalSearchBoundEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def search(self, **parameters):
        query = {
            "eq": EXPLICIT_EQUATION,
            "search_scope": "bounded",
            "n_min": "2", "n_max": "2",
            "x_min": "16", "x_max": "16",
            "y_min": "1", "y_max": "1.10",
            "n_domain": "integer", "x_domain": "integer",
            "y_domain": "rational",
            "coprime_nx": "0", "rational_height": "1",
            "solution_limit": "100", "deep_engine": "off",
        }
        query.update(parameters)
        return read_sse(self.client.get("/api/diophantine", query_string=query))

    def assert_completed(self, events, *, full_box=True):
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        done = next(event for event in events if event["type"] == "done")
        self.assertTrue(done["complete"], done)
        self.assertEqual(done["full_box_complete"], full_box, done)
        return done

    def test_raw_equation_at_huge_bounds_normalizes_and_returns_known_points(self):
        events = self.search(
            eq=RAW_EQUATION,
            n_min="-1e20", n_max="1e20", x_min="-1e20", x_max="1e20",
            y_min="-1", y_max="1", coprime_nx="1", solution_limit="2",
        )
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        self.assertEqual(points(events), {
            (Fraction(13), Fraction(-144), Fraction(-695, 756)),
            (Fraction(13), Fraction(-144), Fraction(695, 756)),
        })
        for event_type in ("start", "done"):
            event = next(item for item in events if item["type"] == event_type)
            self.assertTrue(event["normalized_equation"])
            self.assertTrue(event["input_normalization"])
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertEqual(done["stop_reason"], "solution_limit")

    def test_requested_positive_decimal_window_at_huge_bounds_stops_honestly(self):
        with patch("app._SOFT_TIMEOUT", 0):
            events = self.search(
                eq=RAW_EQUATION,
                n_min="-1e20", n_max="1e20", x_min="-1e20", x_max="1e20",
                y_min="1", y_max="1.10", coprime_nx="1",
            )
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertFalse(done["full_box_complete"])
        self.assertEqual(done["stop_reason"], "time_limit")

    def test_exact_positive_solution_inside_decimal_window(self):
        for upper in ("1.10", "11/10", "1.10e0"):
            with self.subTest(upper=upper):
                events = self.search(y_max=upper)
                self.assert_completed(events)
                self.assertEqual(points(events), {
                    (Fraction(2), Fraction(16), Fraction(63, 62)),
                })

    def test_coprimality_excludes_the_nonprimitive_positive_example(self):
        events = self.search(coprime_nx="1")
        self.assert_completed(events)
        self.assertEqual(points(events), set())

    def test_positive_window_excludes_known_solution_below_one(self):
        events = self.search(
            n_min="13", n_max="13", x_min="-144", x_max="-144",
            coprime_nx="1",
        )
        self.assert_completed(events)
        self.assertEqual(points(events), set())

    def test_decimal_endpoint_is_inclusive_without_float_rounding(self):
        parameters = {
            "eq": "10*y = 11",
            "n_min": "1", "n_max": "1", "x_min": "0", "x_max": "0",
            "coprime_nx": "1",
        }
        inclusive = self.search(**parameters, y_min="1.1", y_max="1.10")
        below = self.search(
            **parameters, y_min="1", y_max="1.099999999999999999999999999999999999",
        )
        above = self.search(
            **parameters, y_min="1.100000000000000000000000000000000001", y_max="1.2",
        )
        for events in (inclusive, below, above):
            self.assert_completed(events)
        self.assertEqual(points(inclusive), {(Fraction(1), Fraction(0), Fraction(11, 10))})
        self.assertEqual(points(below), set())
        self.assertEqual(points(above), set())

    def test_integer_domains_use_exact_ceiling_and_floor_of_decimal_bounds(self):
        events = self.search(
            eq="2*y = n+x",
            n_min="-1.9", n_max="-1/10", x_min="0.1", x_max="29/10",
            y_min="0", y_max="2", coprime_nx="1",
        )
        self.assert_completed(events)
        self.assertEqual(points(events), {(Fraction(-1), Fraction(2), Fraction(1, 2))})

    def test_integer_interval_with_no_integer_is_an_empty_complete_search(self):
        events = self.search(
            eq="2*y = n+x",
            n_min="0.1", n_max="0.9", x_min="0", x_max="0",
            y_min="0", y_max="1",
        )
        done = self.assert_completed(events)
        self.assertEqual(points(events), set())
        self.assertEqual(done["candidate_pairs"], 0)

    def test_absent_rational_coordinate_uses_exact_fractional_interval(self):
        events = self.search(
            eq="20*y = 21",
            n_min="0.1", n_max="1/5", n_domain="rational",
            x_min="0", x_max="0", rational_height="10",
        )
        done = self.assert_completed(events, full_box=False)
        self.assertEqual(points(events), {
            (Fraction(1, denominator), Fraction(0), Fraction(21, 20))
            for denominator in range(5, 11)
        })
        self.assertIn("n", done["rational_height_variables"])

    def test_explicit_multiplication_after_division_keeps_its_meaning(self):
        explicit = self.search(
            eq="y = 1/x*(x+1)",
            n_min="0", n_max="0", x_min="1", x_max="1",
            y_min="2", y_max="2", y_domain="integer",
        )
        juxtaposed = self.search(
            eq="y = 1/x(x+1)",
            n_min="0", n_max="0", x_min="1", x_max="1",
            y_min="0.5", y_max="1/2",
        )
        self.assert_completed(explicit)
        self.assert_completed(juxtaposed)
        self.assertEqual(points(explicit), {(Fraction(0), Fraction(1), Fraction(2))})
        self.assertEqual(points(juxtaposed), {(Fraction(0), Fraction(1), Fraction(1, 2))})

    def test_malformed_equations_return_a_structured_parse_error(self):
        for equation in ("y^2 = 1/(x+", "y = x = 1", "y =", "y = @"):
            with self.subTest(equation=equation):
                events = self.search(eq=equation)
                errors = [event for event in events if event["type"] == "error"]
                self.assertTrue(errors, events)
                self.assertTrue(errors[0]["message"])
                self.assertNotIn("internal error", errors[0]["message"].lower())
                self.assertFalse(any(
                    event["type"] == "done" and event.get("complete")
                    for event in events
                ))

    def test_invalid_or_reversed_exact_bounds_return_structured_errors(self):
        for changes in (
            {"y_max": "1/0"},
            {"y_max": "not-a-number"},
            {"y_min": "1.1000000000000000000001", "y_max": "1.1"},
        ):
            with self.subTest(changes=changes):
                events = self.search(**changes)
                self.assertEqual(len(events), 1, events)
                self.assertEqual(events[0]["type"], "error")
                self.assertNotIn("internal error", events[0]["message"].lower())

    def test_discovery_scope_retains_integer_bound_validation_for_n(self):
        events = self.search(search_scope="discovery", n_min="0.1")
        self.assertEqual(len(events), 1, events)
        self.assertEqual(events[0]["type"], "error")
        self.assertIn("integer", events[0]["message"].lower())

    def test_discovery_rational_route_accepts_decimal_y_interval(self):
        events = self.search(
            search_scope="discovery", eq="20*y = 21",
            n_min="1", n_max="1", x_min="0", x_max="0",
            y_min="1", y_max="1.10", coprime_nx="1",
        )
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        self.assertEqual(points(events), {(Fraction(1), Fraction(0), Fraction(21, 20))})
        done = next(event for event in events if event["type"] == "done")
        self.assertTrue(done["complete"])

    def test_integer_discovery_enumerates_only_integers_inside_decimal_y_bounds(self):
        for lower, expected in (
            ("1", {(Fraction(3), Fraction(3), Fraction(1))}),
            ("1.01", set()),
        ):
            with self.subTest(lower=lower):
                events = self.search(
                    search_scope="discovery", eq="x^y = n",
                    n_min="3", n_max="3", x_min="3", x_max="3",
                    y_min=lower, y_max="1.10", y_domain="integer",
                )
                self.assertFalse(any(event["type"] == "error" for event in events), events)
                self.assertTrue(any(event["type"] == "done" for event in events), events)
                self.assertEqual(points(events), expected)

    def test_bounded_api_defaults_y_interval_to_one_through_one_point_one(self):
        events = read_sse(self.client.get(
            "/api/diophantine",
            query_string={
                "eq": "(20*y-21)*(20*y-19) = 0",
                "search_scope": "bounded",
                "n_min": "1", "n_max": "1", "x_min": "0", "x_max": "0",
                "n_domain": "integer", "x_domain": "integer",
                "y_domain": "rational", "coprime_nx": "1",
                "rational_height": "1", "solution_limit": "100",
                "deep_engine": "off",
            },
        ))
        self.assert_completed(events)
        self.assertEqual(points(events), {(Fraction(1), Fraction(0), Fraction(21, 20))})


if __name__ == "__main__":
    unittest.main()
