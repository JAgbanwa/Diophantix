"""Exact search behavior for independently selected coordinate domains."""

import unittest
from fractions import Fraction
from itertools import islice

from sympy import symbols

from rational_search import (
    ExactRationalSearchError,
    build_exact_rational_plan,
    domain_value_count,
    domain_values,
    value_matches_domain,
)


n, x, y = symbols("n x y")


class VariableDomainPlanTests(unittest.TestCase):
    def test_user_equation_scans_integer_coordinates_beyond_rational_height(self):
        expression = y**2 - 1 - (
            36 * n**3 + 54 * n**2 + 27 * n - 58
        ) / (x * (6 * n + 3 + x)**2)
        plan = build_exact_rational_plan(
            expression,
            (n, x, y),
            {n: (13, 13), x: (-144, -144), y: (-1, 1)},
            12,
            variable_domains={n: "integer", x: "integer", y: "rational"},
        )

        self.assertEqual(plan.solve_variable, y)
        self.assertEqual(plan.candidate_count, 1)
        assignment = next(plan.assignments())
        self.assertEqual(assignment, {n: Fraction(13), x: Fraction(-144)})
        roots, infinite = plan.roots_for(assignment)
        self.assertFalse(infinite)
        self.assertEqual(roots, [Fraction(-695, 756), Fraction(695, 756)])
        for root in roots:
            self.assertTrue(plan.verifies({**assignment, y: root}))
        self.assertIn("every integer value of x in [-144, -144]", plan.scope())
        self.assertIn("every non-integer rational y-root", plan.scope())

    def test_noninteger_domain_excludes_integer_roots_including_zero(self):
        plan = build_exact_rational_plan(
            y * (y - 1) * (2 * y - 1),
            (n, x, y),
            {n: (0, 0), x: (0, 0), y: (0, 1)},
            2,
            variable_domains={y: "rational"},
        )
        self.assertEqual(plan.roots_for({}), ([Fraction(1, 2)], False))
        self.assertFalse(plan.verifies({y: Fraction(0)}))
        self.assertFalse(plan.verifies({y: Fraction(1)}))
        self.assertTrue(plan.verifies({y: Fraction(1, 2)}))

    def test_integer_domain_rejects_fractional_solved_coordinate(self):
        plan = build_exact_rational_plan(
            (2 * x - 1) * (x - 3),
            (n, x, y),
            {n: (0, 0), x: (0, 1), y: (0, 0)},
            2,
            variable_domains={x: "integer"},
        )
        # Solved coordinates retain the established unbounded-root behavior.
        self.assertEqual(plan.roots_for({}), ([Fraction(3)], False))
        self.assertTrue(plan.verifies({x: Fraction(3)}))
        self.assertFalse(plan.verifies({x: Fraction(1, 2)}))

    def test_noninteger_scanned_coordinate_never_enumerates_integers(self):
        plan = build_exact_rational_plan(
            y - n - x,
            (n, x, y),
            {n: (0, 0), x: (-1, 1), y: (-1, 1)},
            3,
            preferred_solve_variable=y,
            variable_domains={n: "integer", x: "rational", y: "all"},
        )
        assignments = list(plan.assignments())
        self.assertEqual(
            {assignment[x] for assignment in assignments},
            {
                Fraction(-2, 3), Fraction(-1, 2), Fraction(-1, 3),
                Fraction(1, 3), Fraction(1, 2), Fraction(2, 3),
            },
        )
        self.assertFalse(plan.verifies({n: Fraction(0), x: Fraction(1), y: Fraction(1)}))
        self.assertIn("max(|numerator|, denominator) <= 3", plan.scope())

    def test_noninteger_domain_at_a_single_integer_is_infeasible_for_scan(self):
        with self.assertRaisesRegex(ExactRationalSearchError, "scan intervals"):
            build_exact_rational_plan(
                y - x,
                (n, x, y),
                {n: (0, 0), x: (0, 0), y: (-1, 1)},
                3,
                preferred_solve_variable=y,
                variable_domains={x: "rational", y: "all"},
            )

    def test_large_integer_intervals_yield_without_materializing_the_grid(self):
        upper = 10**80
        plan = build_exact_rational_plan(
            y - n - x,
            (n, x, y),
            {n: (0, upper), x: (0, 1), y: (-1, 1)},
            2,
            preferred_solve_variable=y,
            variable_domains={n: "integer", x: "integer", y: "all"},
        )
        self.assertEqual(plan.candidate_count, 2 * (upper + 1))
        self.assertEqual(
            list(islice(plan.assignments(), 3)),
            [
                {n: Fraction(0), x: Fraction(0)},
                {n: Fraction(0), x: Fraction(1)},
                {n: Fraction(1), x: Fraction(0)},
            ],
        )

    def test_absent_domain_map_preserves_legacy_height_bounded_candidates(self):
        bounds = {n: (0, 20), x: (0, 0), y: (-1, 1)}
        legacy = build_exact_rational_plan(
            y - n - x, (n, x, y), bounds, 2, preferred_solve_variable=y,
        )
        selected = build_exact_rational_plan(
            y - n - x, (n, x, y), bounds, 2, preferred_solve_variable=y,
            variable_domains={n: "integer", x: "integer", y: "all"},
        )
        self.assertEqual(
            {assignment[n] for assignment in legacy.assignments()},
            {Fraction(0), Fraction(1, 2), Fraction(1), Fraction(2)},
        )
        self.assertEqual(selected.candidate_count, 21)

    def test_domains_are_exact_after_fraction_reduction(self):
        self.assertTrue(value_matches_domain(Fraction(6, 3), "integer"))
        self.assertFalse(value_matches_domain(Fraction(6, 3), "rational"))
        self.assertTrue(value_matches_domain(Fraction(2, 3), "rational"))
        self.assertTrue(value_matches_domain(Fraction(2), "all"))
        self.assertTrue(value_matches_domain(Fraction(2, 3), "all"))
        with self.assertRaisesRegex(ExactRationalSearchError, "Variable domains"):
            domain_values(0, 0, 2, "real")
        self.assertEqual(domain_value_count(domain_values(-2, 4, 1, "integer")), 7)


if __name__ == "__main__":
    unittest.main()
