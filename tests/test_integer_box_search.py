"""Tests for the integer-box quadratic sieve (no SymPy required)."""

from __future__ import annotations

import unittest
from fractions import Fraction
from math import gcd, isqrt

from integer_box_search import (
    IntegerScanValues,
    QuadraticIntegerBoxSearch,
    _ordered_chunk_int64,
    integer_at,
    integer_count,
    iter_scan_product,
    ordered_integers,
    quadratic_rational_roots,
    scan_size,
)


def _mul(p: dict, q: dict) -> dict:
    out: dict = {}
    for a, c in p.items():
        for b, d in q.items():
            key = tuple(i + j for i, j in zip(a, b))
            out[key] = out.get(key, 0) + c * d
    return {k: v for k, v in out.items() if v}


def _add(p: dict, q: dict, sign: int = 1) -> dict:
    out = dict(p)
    for k, v in q.items():
        out[k] = out.get(k, 0) + sign * v
    return {k: v for k, v in out.items() if v}


# y^2 = 1 + (36n^3 + 54n^2 + 27n - 58) / (x (6n + 3 + x)^2), coordinates (n, x):
#   A y^2 + C = 0 with A = x (6n+3+x)^2 and C = -(A + N).
X = {(0, 1): 1}
SHIFT = {(1, 0): 6, (0, 0): 3, (0, 1): 1}
A_POLY = _mul(X, _mul(SHIFT, SHIFT))
N_POLY = {(3, 0): 36, (2, 0): 54, (1, 0): 27, (0, 0): -58}
C_POLY = {k: -v for k, v in _add(A_POLY, N_POLY).items()}


def brute_force(n_bounds, x_bounds, coprime=True):
    found = set()
    for n in range(n_bounds[0], n_bounds[1] + 1):
        numerator = 36 * n**3 + 54 * n**2 + 27 * n - 58
        for x in range(x_bounds[0], x_bounds[1] + 1):
            if coprime and gcd(n, x) != 1:
                continue
            denominator = x * (6 * n + 3 + x) ** 2
            if denominator == 0:
                continue
            value = 1 + Fraction(numerator, denominator)
            if value < 0:
                continue
            p, q = isqrt(value.numerator), isqrt(value.denominator)
            if p * p == value.numerator and q * q == value.denominator:
                found.add((n, x, Fraction(p, q)))
                found.add((n, x, -Fraction(p, q)))
    return found


def sieve(n_bounds, x_bounds, coprime=True, chunk_size=1 << 15):
    search = QuadraticIntegerBoxSearch(
        bounds=(n_bounds, x_bounds),
        coefficients=(tuple(A_POLY.items()), (), tuple(C_POLY.items())),
        coprime_pairs=((0, 1),) if coprime else (),
        chunk_size=chunk_size,
    )
    found, examined = set(), 0
    for count, hits in search.batches():
        examined += count
        for hit in hits:
            n, x = hit.scan_values
            if x * (6 * n + 3 + x) ** 2 == 0:  # pole: callers verify exactly
                continue
            for root in hit.roots:
                found.add((n, x, root))
    return found, examined, search.candidate_count


class IntegerOrderingTests(unittest.TestCase):
    def test_small_first_order_covers_interval(self):
        for lower, upper in [(-3, 5), (-6, 2), (2, 7), (-9, -4), (0, 0), (-1, 1)]:
            sequence = list(ordered_integers(lower, upper))
            self.assertEqual(sorted(sequence), list(range(lower, upper + 1)))
            self.assertEqual(
                [abs(v) for v in sequence],
                sorted(abs(v) for v in sequence),
            )
            vectorised = _ordered_chunk_int64(
                lower, upper, 0, integer_count(lower, upper)
            ).tolist()
            self.assertEqual(vectorised, sequence)

    def test_huge_interval_is_lazy(self):
        values = IntegerScanValues(-(10**40), 10**40)
        self.assertEqual(scan_size(values), 2 * 10**40 + 1)
        self.assertEqual(integer_at(-(10**40), 10**40, 3), -2)
        first = []
        for value in values:
            first.append(value)
            if len(first) == 5:
                break
        self.assertEqual(first, [0, -1, 1, -2, 2])

    def test_lazy_product(self):
        product = list(iter_scan_product([IntegerScanValues(-1, 1), (Fraction(1, 2),)]))
        self.assertEqual(len(product), 3)


class QuadraticRootTests(unittest.TestCase):
    def test_roots(self):
        self.assertEqual(quadratic_rational_roots(4, 0, -9), ([Fraction(-3, 2), Fraction(3, 2)], False))
        self.assertEqual(quadratic_rational_roots(1, 0, 2), ([], False))
        self.assertEqual(quadratic_rational_roots(0, 2, -3), ([Fraction(3, 2)], False))
        self.assertEqual(quadratic_rational_roots(0, 0, 0), ([], True))


class QuadraticSieveTests(unittest.TestCase):
    def test_matches_brute_force_with_coprimality(self):
        for n_bounds, x_bounds in [
            ((-60, 60), (-600, 600)),
            ((-5, 200), (-300, 7)),
            ((3, 90), (-100, -2)),
        ]:
            expected = brute_force(n_bounds, x_bounds)
            found, examined, total = sieve(n_bounds, x_bounds, chunk_size=997)
            self.assertEqual(found, expected)
            self.assertEqual(examined, total)

    def test_known_points_and_gcd_filter(self):
        found, _, _ = sieve((-60, 60), (-600, 600))
        self.assertEqual(
            found,
            {
                (2, -5, Fraction(0)),
                (13, -144, Fraction(695, 756)),
                (13, -144, Fraction(-695, 756)),
                (-58, 531, Fraction(221, 279)),
                (-58, 531, Fraction(-221, 279)),
            },
        )
        unrestricted, _, _ = sieve((-60, 60), (-600, 600), coprime=False)
        self.assertIn((2, 16, Fraction(63, 62)), unrestricted)  # gcd(2, 16) = 2
        self.assertEqual(unrestricted, brute_force((-60, 60), (-600, 600), coprime=False))


if __name__ == "__main__":
    unittest.main()
