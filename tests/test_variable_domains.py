"""Endpoint regressions for independently selected coordinate domains."""

from __future__ import annotations

import json
import unittest
from fractions import Fraction
from math import gcd
from unittest.mock import patch

from app import app


USER_EQUATION = (
    "y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)"
    "/(x*(6*n+3+x)^2)"
)
SCALED_EQUATION = (
    "y^2 = (6*n+3+x)^2 + (36*n^3 + 54*n^2 + 27*n - 58)/x"
)


def read_sse(response) -> list[dict]:
    return [
        json.loads(line.removeprefix("data: "))
        for frame in response.get_data(as_text=True).split("\n\n")
        for line in frame.splitlines()
        if line.startswith("data: ")
    ]


def solution_points(events) -> set[tuple[Fraction, Fraction, Fraction]]:
    return {
        tuple(Fraction(str(solution[name])) for name in ("n", "x", "y"))
        for event in events
        if event["type"] == "solutions"
        for solution in event["data"]
    }


class VariableDomainEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def search(self, **parameters):
        query = {
            "eq": USER_EQUATION,
            "n_min": "2",
            "n_max": "2",
            "x_min": "16",
            "x_max": "16",
            "y_min": "-2",
            "y_max": "2",
            "n_domain": "integer",
            "x_domain": "integer",
            "y_domain": "rational",
            "rational_height": "12",
            "solution_limit": "100",
            "deep_engine": "off",
        }
        query.update(parameters)
        return read_sse(self.client.get("/api/diophantine", query_string=query))

    def assert_successful(self, events):
        self.assertFalse(
            any(event["type"] == "error" for event in events), events
        )
        self.assertTrue(any(event["type"] == "done" for event in events), events)

    def test_integer_coordinates_are_not_truncated_by_rational_height(self):
        events = self.search(
            n_min="13", n_max="13", x_min="-144", x_max="-144",
            coprime_nx="1",
        )
        self.assert_successful(events)
        expected = {
            (Fraction(13), Fraction(-144), Fraction(sign * 695, 756))
            for sign in (-1, 1)
        }
        self.assertEqual(solution_points(events), expected)
        for event_type in ("start", "done"):
            event = next(item for item in events if item["type"] == event_type)
            self.assertEqual(event["variable_domains"], {
                "n": "integer", "x": "integer", "y": "rational",
            })
            self.assertTrue(event["coprime_nx"])
        for n_value, x_value, y_value in expected:
            numerator = 36*n_value**3 + 54*n_value**2 + 27*n_value - 58
            self.assertEqual(
                y_value**2,
                1 + numerator / (x_value * (6*n_value + 3 + x_value)**2),
            )
            self.assertEqual(gcd(n_value.numerator, x_value.numerator), 1)

    def test_coprime_filter_is_optional_and_applies_to_rational_roots(self):
        unrestricted = self.search(coprime_nx="0")
        restricted = self.search(coprime_nx="1")
        self.assert_successful(unrestricted)
        self.assert_successful(restricted)
        self.assertEqual(
            solution_points(unrestricted),
            {
                (Fraction(2), Fraction(16), Fraction(63, 62)),
                (Fraction(2), Fraction(16), Fraction(-63, 62)),
            },
        )
        self.assertEqual(solution_points(restricted), set())

    def test_excluded_assignments_still_observe_server_time_limit(self):
        # All pairs are excluded by gcd(0, x) != 1. The timeout must be
        # checked even if no assignment reaches polynomial root finding.
        with patch("app._SOFT_TIMEOUT", -1):
            events = self.search(
                eq="y = n^2+x^2",
                n_min="0", n_max="0", x_min="2", x_max="100",
                coprime_nx="1",
            )
        self.assert_successful(events)
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertEqual(done["stop_reason"], "time_limit")

    def test_rational_noninteger_excludes_zero_and_all_includes_it(self):
        noninteger = self.search(x_min="-5", x_max="-5", coprime_nx="1")
        inclusive = self.search(
            x_min="-5", x_max="-5", coprime_nx="1", y_domain="all"
        )
        self.assert_successful(noninteger)
        self.assert_successful(inclusive)
        self.assertEqual(solution_points(noninteger), set())
        self.assertEqual(
            solution_points(inclusive), {(Fraction(2), Fraction(-5), Fraction(0))}
        )

    def test_original_denominator_poles_are_excluded(self):
        for x_value in ("0", "-15"):
            with self.subTest(x=x_value):
                events = self.search(x_min=x_value, x_max=x_value)
                self.assert_successful(events)
                self.assertEqual(solution_points(events), set())

        # Clearing this denominator yields an identically-zero fiber at
        # n=-1, x=1; it still cannot furnish an admissible witness.
        events = self.search(
            eq="y = (x-1)/(n+1)",
            n_min="-1", n_max="-1", x_min="1", x_max="1",
        )
        self.assert_successful(events)
        self.assertEqual(solution_points(events), set())
        done = next(event for event in events if event["type"] == "done")
        self.assertEqual(done["infinite_fibers"], 0)

    def test_each_invalid_domain_is_a_structured_error(self):
        for name in ("n_domain", "x_domain", "y_domain"):
            with self.subTest(parameter=name):
                events = self.search(**{name: "complex"})
                self.assertEqual(len(events), 1, events)
                self.assertEqual(events[0]["type"], "error")
                self.assertIn(name, events[0]["message"])

    def test_coprime_requires_integer_n_and_x_domains(self):
        for name in ("n_domain", "x_domain"):
            for domain in ("rational", "all"):
                with self.subTest(parameter=name, domain=domain):
                    events = self.search(coprime_nx="1", **{name: domain})
                    self.assertEqual(len(events), 1, events)
                    self.assertEqual(events[0]["type"], "error")
                    self.assertRegex(events[0]["message"].lower(), "coprime|gcd")

    def test_explicit_domains_override_legacy_point_type(self):
        for point_type in ("integer", "rational", "all"):
            with self.subTest(point_type=point_type):
                events = self.search(point_type=point_type)
                self.assert_successful(events)
                self.assertEqual(
                    {point[2] for point in solution_points(events)},
                    {Fraction(63, 62), Fraction(-63, 62)},
                )

    def test_omitted_domains_default_to_all_in_explicit_mode(self):
        events = read_sse(self.client.get(
            "/api/diophantine",
            query_string={
                "eq": "y = n + x",
                "n_min": "0", "n_max": "0",
                "x_min": "0", "x_max": "1",
                "y_min": "0", "y_max": "1",
                "n_domain": "integer",
                "point_type": "integer",
                "rational_height": "2",
            },
        ))
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events),
            {
                (Fraction(0), Fraction(0), Fraction(0)),
                (Fraction(0), Fraction(1, 2), Fraction(1, 2)),
                (Fraction(0), Fraction(1), Fraction(1)),
            },
        )

    def test_explicit_integers_ignore_legacy_n_denominator(self):
        events = self.search(
            eq="y = 2*n + x",
            n_min="0", n_max="1", x_min="0", x_max="0",
            y_domain="integer", n_denom="2", point_type="rational",
        )
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events),
            {
                (Fraction(0), Fraction(0), Fraction(0)),
                (Fraction(1), Fraction(0), Fraction(2)),
            },
        )

    def test_coprime_filter_also_applies_to_integer_fast_path(self):
        events = self.search(
            eq="y = n + x",
            n_min="2", n_max="2", x_min="2", x_max="3",
            y_domain="integer", coprime_nx="1",
        )
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events), {(Fraction(2), Fraction(3), Fraction(5))}
        )

    def test_two_variable_equation_can_solve_for_noninteger_x(self):
        events = self.search(
            eq="2*x = n",
            n_min="1", n_max="1", x_min="0", x_max="1",
            x_domain="rational", y_domain="integer",
        )
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events), {(Fraction(1), Fraction(1, 2), Fraction(0))}
        )

    def test_free_coordinate_representative_respects_noninteger_domain(self):
        events = self.search(
            eq="2*y = x",
            n_min="0", n_max="1", x_min="1", x_max="1",
            n_domain="rational",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertEqual(len(points), 1)
        n_value, x_value, y_value = points.pop()
        self.assertNotEqual(n_value.denominator, 1)
        self.assertTrue(0 <= n_value <= 1)
        self.assertEqual((x_value, y_value), (Fraction(1), Fraction(1, 2)))

    def test_infinite_fiber_witness_respects_noninteger_domain(self):
        events = self.search(
            eq="n*y = x",
            n_min="0", n_max="0", x_min="0", x_max="0",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertEqual(len(points), 1)
        n_value, x_value, y_value = points.pop()
        self.assertEqual((n_value, x_value), (Fraction(0), Fraction(0)))
        self.assertNotEqual(y_value.denominator, 1)
        self.assertTrue(any(
            "family" in solution
            for event in events if event["type"] == "solutions"
            for solution in event["data"]
        ))

    def test_infinite_fiber_selects_a_witness_away_from_denominator_poles(self):
        events = self.search(
            eq="n/(2*y-1) = x",
            n_min="0", n_max="0", x_min="0", x_max="0",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertEqual(len(points), 1)
        n_value, x_value, y_value = points.pop()
        self.assertNotEqual(y_value.denominator, 1)
        self.assertNotEqual(y_value, Fraction(1, 2))
        self.assertEqual(n_value/(2*y_value-1), x_value)

    def test_free_integer_coordinate_gets_a_coprime_representative(self):
        events = self.search(
            eq="2*y = x+1",
            n_min="0", n_max="1", x_min="2", x_max="2",
            coprime_nx="1",
        )
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events), {(Fraction(1), Fraction(2), Fraction(3, 2))}
        )

    def test_both_free_coordinates_choose_a_jointly_coprime_pair(self):
        # Neither the first n nor the first x has a coprime partner in the
        # other interval. Both representatives must be allowed to change.
        events = self.search(
            eq="2*y = 1",
            n_min="14", n_max="15", x_min="6", x_max="8",
            coprime_nx="1",
        )
        self.assert_successful(events)
        self.assertEqual(
            solution_points(events), {(Fraction(15), Fraction(7), Fraction(1, 2))}
        )

    def test_free_coordinate_against_zero_only_accepts_plus_or_minus_one(self):
        events = self.search(
            eq="2*y = 2*x+1",
            n_min="2", n_max="1000000000000", x_min="0", x_max="0",
            coprime_nx="1",
        )
        self.assert_successful(events)
        self.assertEqual(solution_points(events), set())

    def test_all_projections_filter_each_solved_coordinate(self):
        events = self.search(
            eq="2*y = n + x",
            n_min="0", n_max="1", x_min="0", x_max="1",
            projection_mode="all", rational_height="3",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertTrue(points)
        for n_value, x_value, y_value in points:
            self.assertEqual(n_value.denominator, 1)
            self.assertEqual(x_value.denominator, 1)
            self.assertNotEqual(y_value.denominator, 1)
            self.assertEqual(2*y_value, n_value + x_value)

    def test_projection_sweep_keeps_feasible_projection_at_height_one(self):
        events = self.search(
            eq="2*y = n+x",
            n_min="0", n_max="1", x_min="0", x_max="1",
            projection_mode="all", rational_height="1",
        )
        self.assert_successful(events)
        self.assertEqual(solution_points(events), {
            (Fraction(0), Fraction(1), Fraction(1, 2)),
            (Fraction(1), Fraction(0), Fraction(1, 2)),
        })

    def test_normalized_route_preserves_coordinate_domains(self):
        events = self.search(
            eq=SCALED_EQUATION,
            x_min="-36", x_max="16",
            deep_engine="native", descent_depth="2", rational_height="6",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertIn((Fraction(2), Fraction(16), Fraction(63, 2)), points)
        self.assertIn((Fraction(2), Fraction(-36), Fraction(62, 3)), points)
        for n_value, x_value, y_value in points:
            self.assertEqual(n_value.denominator, 1)
            self.assertEqual(x_value.denominator, 1)
            self.assertNotEqual(y_value.denominator, 1)
            self.assertNotEqual(x_value, 0)
            numerator = 36*n_value**3 + 54*n_value**2 + 27*n_value - 58
            self.assertEqual(
                y_value**2, (6*n_value + 3 + x_value)**2 + numerator/x_value
            )

    def test_native_expansion_preserves_mixed_domains(self):
        events = self.search(
            eq=("y^2 = (2*x+3+6*(5*n+1))^2"
                "+(36*(5*n+1)^3-19)/(2*x+3)"),
            n_min="0", n_max="0", x_min="-1000", x_max="1000",
            y_min="-1000", y_max="1000", x_domain="all",
            deep_engine="native", descent_depth="4",
        )
        self.assert_successful(events)
        self.assertTrue(any(
            solution.get("deep_engine") == "native_mordell_weil"
            for event in events if event["type"] == "solutions"
            for solution in event["data"]
        ))
        for n_value, x_value, y_value in solution_points(events):
            self.assertEqual(n_value.denominator, 1)
            self.assertNotEqual(y_value.denominator, 1)
            hidden = 5*n_value + 1
            transformed_x = 2*x_value + 3
            self.assertNotEqual(transformed_x, 0)
            self.assertEqual(
                y_value**2,
                (transformed_x + 6*hidden)**2 + (36*hidden**3-19)/transformed_x,
            )

    def test_recognized_family_applies_small_limit_after_constraints(self):
        events = self.search(
            eq="y^2 = (36*n^3-19-12*x*n)^2-(2*x)^3",
            n_min="15", n_max="15", x_min="-1207", x_max="0",
            y_min="-1", y_max="1", y_domain="integer",
            coprime_nx="1", rational_height="15", solution_limit="1",
        )
        self.assert_successful(events)
        points = solution_points(events)
        self.assertEqual(len(points), 1)
        n_value, x_value, y_value = points.pop()
        self.assertEqual((n_value, x_value), (Fraction(15), Fraction(-1207)))
        self.assertEqual(abs(y_value), Fraction(358905))
        done = next(event for event in events if event["type"] == "done")
        self.assertFalse(done["complete"])
        self.assertEqual(done["stop_reason"], "solution_limit")


if __name__ == "__main__":
    unittest.main()
