"""Exact search behavior for independently selected coordinate domains."""

import unittest
from fractions import Fraction
from itertools import islice, product

from sympy import symbols

from rational_search import (
    ExactRationalSearchError,
    build_exact_rational_plan,
    domain_product_count,
    domain_value_count,
    domain_values,
    iter_domain_product,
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

    def test_bounded_caller_can_complete_an_empty_fractional_scan_grid(self):
        arguments = (
            y - n - x,
            (n, x, y),
            {n: (-10**80, 10**80), x: (-1, 1), y: (-1, 1)},
            1,
        )
        domains = {n: "integer", x: "rational", y: "rational"}
        with self.assertRaisesRegex(ExactRationalSearchError, "no admissible value"):
            build_exact_rational_plan(*arguments, variable_domains=domains)
        plan = build_exact_rational_plan(
            *arguments, variable_domains=domains, allow_empty_scan=True,
        )
        self.assertEqual(plan.candidate_count, 0)
        self.assertEqual(list(plan.assignments()), [])

    def test_allowed_empty_scan_keeps_an_explicit_projection(self):
        plan = build_exact_rational_plan(
            y - x,
            (n, x, y),
            {n: (0, 0), x: (0, 0), y: (-1, 1)},
            2,
            preferred_solve_variable=y,
            variable_domains={x: "rational", y: "all"},
            allow_empty_scan=True,
        )
        self.assertEqual(plan.solve_variable, y)
        self.assertEqual(plan.candidate_count, 0)
        self.assertEqual(list(plan.assignments()), [])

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

    def test_huge_symmetric_intervals_expand_both_integer_coordinates(self):
        bound = 10**13
        plan = build_exact_rational_plan(
            2 * y - n - x,
            (n, x, y),
            {n: (-bound, bound), x: (-bound, bound), y: (-bound, bound)},
            1,
            variable_domains={n: "integer", x: "integer", y: "rational"},
        )
        self.assertEqual(plan.solve_variable, y)
        self.assertEqual(plan.candidate_count, (2 * bound + 1)**2)
        first = list(islice(plan.assignments(), 9))
        self.assertEqual(
            {(point[n], point[x]) for point in first},
            set(product(map(Fraction, (-1, 0, 1)), repeat=2)),
        )

    def test_known_coprime_solution_is_reached_in_large_box_prefix(self):
        expression = y**2 - 1 - (
            36 * n**3 + 54 * n**2 + 27 * n - 58
        ) / (x * (6 * n + 3 + x)**2)
        bound = 10**13
        plan = build_exact_rational_plan(
            expression,
            (n, x, y),
            {variable: (-bound, bound) for variable in (n, x, y)},
            1,
            variable_domains={n: "integer", x: "integer", y: "rational"},
        )
        assignment = next(
            (
                point for point in islice(plan.assignments(), 83_000)
                if point[n] == 13 and point[x] == -144
            ),
            None,
        )
        self.assertIsNotNone(assignment)
        roots, infinite = plan.roots_for(assignment)
        self.assertFalse(infinite)
        self.assertEqual(roots, [Fraction(-695, 756), Fraction(695, 756)])
        self.assertTrue(all(plan.verifies({**assignment, y: root}) for root in roots))

    def test_adaptive_mixed_plan_solves_sole_fractional_variable_even_at_high_degree(self):
        plan = build_exact_rational_plan(
            8 * x**3 - n,
            (n, x, y),
            {n: (1, 1), x: (-1, 1), y: (0, 0)},
            1,
            variable_domains={n: "integer", x: "rational", y: "integer"},
        )
        self.assertEqual(plan.solve_variable, x)
        self.assertEqual(plan.roots_for({n: Fraction(1)}), ([Fraction(1, 2)], False))

    def test_requested_projection_overrides_mixed_adaptive_preference(self):
        plan = build_exact_rational_plan(
            8 * x**3 - n,
            (n, x, y),
            {n: (0, 2), x: (-1, 1), y: (0, 0)},
            2,
            preferred_solve_variable=n,
            variable_domains={n: "integer", x: "rational", y: "integer"},
        )
        self.assertEqual(plan.solve_variable, n)
        self.assertEqual(plan.roots_for({x: Fraction(1, 2)}), ([Fraction(1)], False))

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


class FairDomainProductTests(unittest.TestCase):
    def test_finite_grids_are_complete_without_duplicates(self):
        grids = (
            (),
            (range(-5, -2),),
            (range(3, 6),),
            (range(-3, 2), range(4, 6)),
            (range(-1, 4), range(-4, 1)),
            (range(-2, 2), range(1, 4), (Fraction(1, 2), Fraction(-2, 3))),
        )
        for values in grids:
            with self.subTest(values=values):
                points = list(iter_domain_product(values))
                expected = set(product(*values))
                self.assertEqual(set(points), expected)
                self.assertEqual(len(points), len(expected))
                self.assertEqual(len(points), domain_product_count(values))

    def test_integer_coordinates_start_nearest_zero_even_for_one_sided_intervals(self):
        for bounds, expected in (
            ((-5, -2), [-2, -3, -4, -5]),
            ((2, 5), [2, 3, 4, 5]),
            ((-3, 1), [0, -1, 1, -2, -3]),
            ((-1, 3), [0, -1, 1, 2, 3]),
        ):
            with self.subTest(bounds=bounds):
                values = domain_values(*bounds, 1, "integer")
                self.assertEqual(
                    [point[0] for point in iter_domain_product((values,))],
                    list(map(Fraction, expected)),
                )

    def test_three_large_axes_expand_jointly_without_machine_integer_limits(self):
        bound = 10**80
        values = (range(-bound, bound + 1),) * 3
        self.assertEqual(domain_product_count(values), (2 * bound + 1)**3)
        first = list(islice(iter_domain_product(values), 27))
        self.assertEqual(set(first), set(product(map(Fraction, (-1, 0, 1)), repeat=3)))

    def test_fraction_height_order_and_integer_magnitudes_both_advance(self):
        fractions = domain_values(-1, 1, 3, "rational")
        values = (range(-10**13, 10**13 + 1), fractions)
        first = list(islice(iter_domain_product(values), 4))
        self.assertEqual(
            set(first),
            set(product((Fraction(0), Fraction(-1)), fractions[:2])),
        )

    def test_empty_axis_finishes_immediately_even_with_huge_other_axes(self):
        values = (range(-10**80, 10**80), ())
        self.assertEqual(domain_product_count(values), 0)
        self.assertEqual(list(iter_domain_product(values)), [])


if __name__ == "__main__":
    unittest.main()
