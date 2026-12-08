"""Exact arithmetic input and preview validation before a search starts."""

from __future__ import annotations

import unittest
from decimal import localcontext
from fractions import Fraction
from unittest.mock import patch

from sympy import Float, Rational, cancel, sin

from app import (
    _MAX_BOUND_DECIMAL_DIGITS,
    _parse_rational_bound,
    app,
    n_sym as n,
    normalize_general_equation_input,
    parse_general_eq,
    x_sym as x,
    y_sym as y,
)
from bounded_search import bounded_search_events


USER_EQUATION = (
    "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2"
)


class ArithmeticEquationInputTests(unittest.TestCase):
    def assert_expression(self, source, expected):
        expression = parse_general_eq(source, preserve_structure=True)
        self.assertEqual(cancel(expression - expected), 0)
        self.assertFalse(expression.atoms(Float))

    def test_user_equation_groups_the_juxtaposed_denominator_visibly(self):
        normalized = normalize_general_equation_input(USER_EQUATION)
        self.assertEqual(
            normalized.equation,
            "y**2 = 1+(36*n**3+54*n**2+27*n-58)/(x*(6*n+3+x)**2)",
        )
        self.assertTrue(normalized.grouped_denominator)
        self.assertIn("denominator", normalized.note)
        numerator = 36*n**3 + 54*n**2 + 27*n - 58
        self.assert_expression(
            USER_EQUATION,
            y**2 - 1 - numerator/(x*(6*n + 3 + x)**2),
        )

    def test_explicit_multiplication_after_division_keeps_its_meaning(self):
        source = "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x*(6n+3+x)^2"
        normalized = normalize_general_equation_input(source)
        self.assertFalse(normalized.grouped_denominator)
        self.assertIsNone(normalized.note)
        numerator = 36*n**3 + 54*n**2 + 27*n - 58
        self.assert_expression(
            source,
            y**2 - 1 - numerator/x*(6*n + 3 + x)**2,
        )

    def test_coordinate_names_followed_by_groups_mean_multiplication(self):
        self.assert_expression(
            "n(x+1)+x(y+1)+y(n+1)=0",
            n*(x + 1) + x*(y + 1) + y*(n + 1),
        )

    def test_named_function_calls_remain_function_calls(self):
        normalized = normalize_general_equation_input("2sin(x)+sin(n+y)=0")
        self.assertEqual(normalized.equation, "2*sin(x)+sin(n+y) = 0")
        expression = parse_general_eq(normalized.equation)
        self.assertEqual(expression, 2*sin(x) + sin(n + y))
        # Commas remain function-argument separators instead of multiplication.
        normalized = normalize_general_equation_input("atan2(y,n)+Max(x,y)=0")
        self.assertEqual(normalized.equation, "atan2(y,n)+Max(x,y) = 0")
        parse_general_eq(normalized.equation)

    def test_scientific_literals_stay_whole_and_exact(self):
        source = "1e-3n+.5E+2x+2.5e+1(y+1)=0"
        normalized = normalize_general_equation_input(source)
        self.assertEqual(
            normalized.equation,
            "1e-3*n+.5E+2*x+2.5e+1*(y+1) = 0",
        )
        self.assert_expression(source, n/1000 + 50*x + 25*(y + 1))
        self.assert_expression("y=0.1", y - Rational(1, 10))

    def test_powers_associate_to_the_right_and_unary_minus_stays_outside(self):
        for source, value in (
            ("2^3^2=y", 512),
            ("-2^2=y", -4),
            ("(-2)^2=y", 4),
            ("2^-3^2=y", Rational(1, 512)),
            ("2^(-3)^2=y", 512),
            ("-(-2)^2=y", -4),
        ):
            with self.subTest(source=source):
                self.assert_expression(source, value - y)

    def test_unary_denominator_and_chained_division(self):
        self.assert_expression("n/-2(x+1)=y", n/(-2*(x + 1)) - y)
        self.assert_expression("n/x/2(y+1)=0", n/x/(2*(y + 1)))
        self.assert_expression("n/x*2(y+1)=0", n/x*2*(y + 1))

    def test_supported_latex_is_normalized_before_arithmetic(self):
        self.assert_expression(
            r"y^2 = 1 + \frac{36n^3+54n^2+27n-58}{x(6n+3+x)^2}",
            y**2 - 1 - (36*n**3 + 54*n**2 + 27*n - 58)/(x*(6*n + 3 + x)**2),
        )

    def test_malformed_arithmetic_is_rejected(self):
        for source in (
            "", "y=", "=1", "x=x=1", "x+", "()", "x(1", "x)",
            "x***2", "x^^2", "x,y", "x//", "x[1]", "x!",
        ):
            with self.subTest(source=source), self.assertRaises(ValueError):
                normalize_general_equation_input(source)

    def test_malformed_number_tokens_are_not_silently_multiplied(self):
        for source in ("1.2.3=y", "1e2.3=y", "1..2=y", ".1.2x=y"):
            with self.subTest(source=source), self.assertRaises(ValueError):
                normalize_general_equation_input(source)

    def test_oversized_scientific_literals_are_rejected_before_sympy(self):
        for source in ("y=1e1000000000", "y=1e-1000000000", "y=1e5000"):
            with self.subTest(source=source), patch("app.sympify") as sympify:
                with self.assertRaises(ValueError):
                    parse_general_eq(source, preserve_structure=True)
                sympify.assert_not_called()

    def test_zero_scientific_literals_are_normalized_before_sympy(self):
        for source, expected in (
            ("y=0e1000000000", "y = 0"),
            ("y=-0e-1000000000", "y = -0"),
            ("y=0.000e1000000000", "y = 0"),
        ):
            with self.subTest(source=source):
                # The assertion comes first so a regression cannot allocate a
                # huge power of ten when the real SymPy parser runs afterward.
                self.assertEqual(normalize_general_equation_input(source).equation, expected)
                self.assert_expression(source, y)

    def test_original_canceled_and_nested_denominator_poles_survive_parsing(self):
        for source, n_value, x_value, y_value, count in (
            ("x(x-1)/(x-1)=y", 0, 1, 1, 0),
            ("x(x-1)/(x-1)=y", 0, 2, 2, 1),
            ("1/(1/(n-x))=y", 1, 1, 0, 0),
            ("1/(1/(n-x))=y", 2, 1, 1, 1),
            ("0/n(x+1)=y", 0, 0, 0, 0),
            ("0/n(x+1)=y", 1, -1, 0, 0),
            ("0/n(x+1)=y", 1, 0, 0, 1),
        ):
            with self.subTest(source=source, n=n_value, x=x_value, y=y_value):
                events = list(bounded_search_events(
                    parse_general_eq(source, preserve_structure=True),
                    (n, x, y),
                    {n: (n_value, n_value), x: (x_value, x_value), y: (y_value, y_value)},
                    {n: "integer", x: "integer", y: "integer"},
                    height=1, solution_limit=10,
                ))
                done = next(event for event in events if event["type"] == "done")
                self.assertTrue(done["full_box_complete"], events)
                self.assertEqual(done["total_solutions"], count, events)


class RationalBoundInputTests(unittest.TestCase):
    def test_decimal_fraction_and_scientific_bounds_are_exact(self):
        for source, expected in (
            ("1.10", Fraction(11, 10)),
            ("11/10", Fraction(11, 10)),
            ("-11 / -10", Fraction(11, 10)),
            ("−.125", Fraction(-1, 8)),
            ("1e20", Fraction(10**20)),
            ("-2.5E-20", Fraction(-25, 10**21)),
            ("1_000.00", Fraction(1000)),
        ):
            with self.subTest(source=source):
                self.assertEqual(_parse_rational_bound(source, "y minimum"), expected)

    def test_decimal_context_does_not_round_input_precision(self):
        source = "1.1234567890123456789012345678901234567890000"
        with localcontext() as context:
            context.prec = 3
            self.assertEqual(
                _parse_rational_bound(source, "y minimum"), Fraction(source),
            )
            self.assertEqual(
                _parse_rational_bound("123456789012345678901234567890.00", "n minimum"),
                Fraction(123456789012345678901234567890),
            )

    def test_invalid_bounds_are_rejected(self):
        for source in (
            "", "nan", "inf", "-Infinity", "1e-1e9", "1.2.3", "1/0",
            "1.2/3", "1/2/3", "x", "1+1", "1e", "1e+", "1,000", None,
        ):
            with self.subTest(source=source), self.assertRaises(ValueError):
                _parse_rational_bound(source, "y minimum")

    def test_huge_nonzero_exponents_are_rejected_before_fraction_construction(self):
        for source in ("1e1000000000", "1e-1000000000", "-2e1000000000"):
            with self.subTest(source=source), patch("app.Fraction") as constructor:
                with self.assertRaisesRegex(ValueError, "safety limit"):
                    _parse_rational_bound(source, "y minimum")
                constructor.assert_not_called()

    def test_zero_with_a_huge_exponent_needs_no_power_of_ten(self):
        for source in ("0e1000000000", "-0e-1000000000", "0.000e1000000000"):
            with self.subTest(source=source), patch("app.Fraction", wraps=Fraction) as constructor:
                self.assertEqual(_parse_rational_bound(source, "y minimum"), 0)
                constructor.assert_called_once_with(0)

    def test_digit_limit_checks_numerator_and_denominator(self):
        limit = _MAX_BOUND_DECIMAL_DIGITS
        self.assertEqual(_parse_rational_bound(f"1e{limit - 1}", "x maximum"), 10**(limit - 1))
        self.assertEqual(
            _parse_rational_bound(f"1e-{limit - 1}", "y minimum"),
            Fraction(1, 10**(limit - 1)),
        )
        for source in (f"1e{limit}", f"1e-{limit}"):
            with self.subTest(source=source), self.assertRaisesRegex(ValueError, "safety limit"):
                _parse_rational_bound(source, "y minimum")


class EquationPreviewTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_preview_reports_grouping_without_starting_a_search(self):
        with patch("app.bounded_search_events") as search:
            response = self.client.post("/api/normalize-equation", json={"eq": USER_EQUATION})
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertTrue(body["ok"])
        self.assertIn("/(x*(6*n+3+x)**2)", body["normalized_equation"])
        self.assertIn("denominator", body["input_normalization"])
        search.assert_not_called()

    def test_preview_rejects_malformed_requests_with_json_errors(self):
        for body in ([], None, {}, {"eq": "x="}, {"eq": "z=1"}, {"eq": [1, 2]}):
            with self.subTest(body=body):
                response = self.client.post("/api/normalize-equation", json=body)
                self.assertEqual(response.status_code, 400)
                self.assertFalse(response.get_json()["ok"])
                self.assertTrue(response.get_json()["error"])

    def test_preview_rejects_malformed_numbers(self):
        response = self.client.post("/api/normalize-equation", json={"eq": "1.2.3=y"})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.get_json()["ok"])

    def test_preview_rejects_an_oversized_literal_before_evaluating_it(self):
        for source in ("y=1e1000000000", "y=1e-1000000000", "y=1e5000"):
            with self.subTest(source=source), patch("app.sympify") as sympify:
                response = self.client.post("/api/normalize-equation", json={"eq": source})
                self.assertEqual(response.status_code, 400)
                self.assertFalse(response.get_json()["ok"])
                sympify.assert_not_called()

    def test_preview_passes_only_the_normalized_zero_to_sympy(self):
        with patch("app.sympify", return_value=Rational(0)) as sympify:
            response = self.client.post("/api/normalize-equation", json={"eq": "y=0e1000000000"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["normalized_equation"], "y = 0")
        self.assertEqual([call.args[0].strip() for call in sympify.call_args_list], ["y", "0"])


if __name__ == "__main__":
    unittest.main()
