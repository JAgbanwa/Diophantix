"""Equation import must preserve solver semantics and always answer with JSON."""

from __future__ import annotations

import json
import unittest
from fractions import Fraction
from unittest.mock import patch

from sympy import Rational, cancel

from app import app, n_sym, parse_expr, parse_general_eq, x_sym, y_sym


RAW_EQUATION = "y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2"
LATEX_EQUATION = r"y^2 = 1 + \frac{36n^3 + 54n^2 + 27n - 58}{x(6n+3+x)^2}"


class LatexConversionEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def convert(self, equation, mode="gen"):
        response = self.client.post("/api/from_latex", json={"latex": equation, "mode": mode})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        payload = response.get_json()
        self.assertIsInstance(payload, dict)
        self.assertTrue(payload["ok"], payload)
        return payload

    def search(self, equation, **parameters):
        query = {
            "eq": equation, "search_scope": "bounded",
            "n_min": "2", "n_max": "2", "x_min": "16", "x_max": "16",
            "y_min": "1", "y_max": "1.10",
            "n_domain": "integer", "x_domain": "integer", "y_domain": "rational",
            "rational_height": "1", "solution_limit": "100", "deep_engine": "off",
        }
        query.update(parameters)
        response = self.client.get("/api/diophantine", query_string=query)
        events = [
            json.loads(line.removeprefix("data: "))
            for line in response.get_data(as_text=True).splitlines()
            if line.startswith("data: ")
        ]
        self.assertFalse(any(event["type"] == "error" for event in events), events)
        done = next(event for event in events if event["type"] == "done")
        self.assertTrue(done["complete"], done)
        return [row for event in events if event["type"] == "solutions" for row in event["data"]]

    def test_user_equation_converts_correctly_in_both_editors(self):
        expected = 1 + (36*n_sym**3 + 54*n_sym**2 + 27*n_sym - 58) / (
            x_sym * (6*n_sym + 3 + x_sym)**2
        )
        for equation in (RAW_EQUATION, LATEX_EQUATION):
            for mode in ("ec", "gen"):
                with self.subTest(equation=equation, mode=mode):
                    payload = self.convert(equation, mode)
                    if mode == "ec":
                        converted = parse_expr(payload["expr"])
                        self.assertEqual(cancel(converted - expected), 0)
                        self.assertTrue(payload["latex"])
                    else:
                        converted = parse_general_eq(payload["eq"], preserve_structure=True)
                        self.assertEqual(cancel(converted - (y_sym**2 - expected)), 0)
                    self.assertIn("x*(6*n+3+x)**2", payload.get("eq", payload.get("expr")))

    def test_converted_user_equation_runs_with_exact_decimal_y_bounds(self):
        for mode in ("ec", "gen"):
            payload = self.convert(LATEX_EQUATION, mode)
            equation = payload["eq"] if mode == "gen" else f"y^2 = {payload['expr']}"
            rows = self.search(equation)
            self.assertEqual(
                {(Fraction(row["n"]), Fraction(row["x"]), Fraction(row["y"])) for row in rows},
                {(Fraction(2), Fraction(16), Fraction(63, 62))},
            )
            self.assertEqual(self.search(equation, coprime_nx="1"), [])

    def test_conversion_preserves_denominator_holes(self):
        payload = self.convert(r"y^2 = \frac{x-1}{x-1}")
        parameters = {
            "n_min": "0", "n_max": "0", "x_min": "1", "x_max": "1",
            "y_min": "-1", "y_max": "1", "y_domain": "integer",
        }
        self.assertEqual(self.search(payload["eq"], **parameters), [])
        rows = self.search(payload["eq"], **{**parameters, "x_min": "2", "x_max": "2"})
        self.assertEqual({row["y"] for row in rows}, {"-1", "1"})

    def test_conversion_preserves_nested_denominator_exclusions(self):
        payload = self.convert(r"y = \frac{1}{\frac{1}{x}}")
        rows = self.search(
            payload["eq"], n_min="0", n_max="0", x_min="0", x_max="0",
            y_min="0", y_max="0", y_domain="integer",
        )
        self.assertEqual(rows, [])

    def test_scientific_and_decimal_input_keeps_exact_values(self):
        decimal = "1.0500000000000000000000000000000001"
        payload = self.convert(f"y = 1e-2*x+{decimal}")
        expression = parse_general_eq(payload["eq"], preserve_structure=True)
        self.assertEqual(cancel(expression - (y_sym - x_sym/100 - Rational(decimal))), 0)
        self.assertIn(decimal, payload["eq"])

    def test_full_equations_and_y_expressions_auto_select_general_mode(self):
        for equation in ("y^3-y=x^4-2x-2", "x=n+1", "y^3-y"):
            with self.subTest(equation=equation):
                payload = self.convert(equation, "ec")
                self.assertTrue(payload["auto_gen"])
                self.assertIn("=", payload["eq"])
                self.assertNotIn("expr", payload)

    def test_reversed_y_squared_equation_stays_in_ec_mode(self):
        payload = self.convert("x^3+1 = y^2", "ec")
        self.assertEqual(cancel(parse_expr(payload["expr"]) - (x_sym**3 + 1)), 0)
        self.assertNotIn("auto_gen", payload)

    def test_math_delimiters_and_existing_coordinate_aliases(self):
        payload = self.convert(r"\(y^{2}=\frac{k_1+1}{k_2}\)")
        self.assertEqual(cancel(parse_general_eq(payload["eq"]) - (y_sym**2-(n_sym+1)/x_sym)), 0)

    def test_supported_arithmetic_does_not_require_full_latex_parser(self):
        with patch("app._normalize_full_latex", side_effect=ImportError) as fallback:
            payload = self.convert(LATEX_EQUATION)
        fallback.assert_not_called()
        self.assertIn("x*(6*n+3+x)**2", payload["eq"])

    def test_broader_latex_commands_still_convert(self):
        for mode in ("ec", "gen"):
            with self.subTest(mode=mode):
                payload = self.convert(r"y^2 = \sqrt{x}+1", mode)
                self.assertIn("sqrt(x)", payload.get("eq", payload.get("expr")))

    def test_full_latex_parser_rejects_incomplete_input_instead_of_truncating(self):
        response = self.client.post("/api/from_latex", json={"latex": r"\sqrt{x}+1+", "mode": "gen"})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.get_json()["ok"])

    def test_unavailable_optional_parser_returns_a_json_service_error(self):
        with patch("app._normalize_full_latex", side_effect=ImportError):
            response = self.client.post("/api/from_latex", json={"latex": r"\sqrt{x}", "mode": "ec"})
        self.assertEqual(response.status_code, 503)
        self.assertFalse(response.get_json()["ok"])
        self.assertIn("arithmetic notation", response.get_json()["error"])

    def test_malformed_payloads_return_json_input_errors(self):
        for payload in (
            None, [], ["x"], 7, True, {}, {"latex": None}, {"latex": 17},
            {"latex": {}}, {"latex": ""}, {"latex": "x", "mode": []},
            {"latex": "x", "mode": {}}, {"latex": "x", "mode": "other"},
        ):
            with self.subTest(payload=payload):
                response = self.client.post("/api/from_latex", json=payload)
                self.assertEqual(response.status_code, 400)
                self.assertIsInstance(response.get_json(), dict)
                self.assertFalse(response.get_json()["ok"])
                self.assertTrue(response.get_json()["error"])

    def test_malformed_and_oversized_input_returns_json_errors(self):
        for equation in ("y=", "=x", "x=y=1", "y=x+", "y=@", "y=z", "y=1e999999999", "x+"*2501):
            with self.subTest(equation=equation[:50]):
                response = self.client.post("/api/from_latex", json={"latex": equation, "mode": "gen"})
                self.assertEqual(response.status_code, 400)
                self.assertFalse(response.get_json()["ok"])

    def test_ec_preview_accepts_implicit_variable_products(self):
        response = self.client.post("/api/latex", json={"expr": RAW_EQUATION})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["ok"])
        self.assertIn(r"\frac", response.get_json()["latex"])

    def test_ec_preview_handles_invalid_payloads_and_syntax_as_json(self):
        for payload in (None, [], {"expr": 17}, {"expr": "x+"}, {"expr": "x(z)"}):
            with self.subTest(payload=payload):
                response = self.client.post("/api/latex", json=payload)
                self.assertLess(response.status_code, 500)
                self.assertFalse(response.get_json()["ok"])


if __name__ == "__main__":
    unittest.main()
