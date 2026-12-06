"""Exact search over integer-constrained coordinates.

This module adds two capabilities to the exact projection engine:

* coordinates that must be integers are scanned over *every* integer in their
  configured interval (no projective-height cap), smallest ``|value|`` first;
* when every scanned coordinate is an integer and the solved coordinate occurs
  quadratically, a vectorised quadratic-residue sieve discards almost every
  assignment before exact arithmetic is used.

The sieve is only a filter. A survivor is accepted only after its discriminant
is shown to be a perfect square with exact integer arithmetic, and callers then
substitute the point back into the original equation.

The module deliberately has no SymPy dependency: polynomials are passed in as
tuples of ``(exponents, integer coefficient)`` terms.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from fractions import Fraction
from math import gcd, isqrt
from typing import Iterator, Sequence

import numpy as np

IntPolynomial = tuple[tuple[tuple[int, ...], int], ...]

# Values whose magnitude stays below this bound are safe for int64 numpy work.
_INT64_SAFE = 1 << 62

# Square tables for the residue sieve. Moduli are chosen so that each one
# rejects a large share of non-squares; together they discard almost every
# non-square discriminant before any big-integer arithmetic.
_SIEVE_MODULI = (64, 63, 65, 11, 17, 19, 23, 29, 31, 37, 41, 43, 47)
_SQUARE_TABLES = {
    modulus: np.isin(
        np.arange(modulus),
        np.array(sorted({(r * r) % modulus for r in range(modulus)})),
    )
    for modulus in _SIEVE_MODULI
}


# ── Integer orderings ─────────────────────────────────────────────────────────
def integer_count(lower: int, upper: int) -> int:
    """Number of integers in [lower, upper]."""
    return max(0, upper - lower + 1)


def integer_at(lower: int, upper: int, index: int) -> int:
    """Return the ``index``-th integer of [lower, upper] in small-first order.

    The order is 0, -1, 1, -2, 2, ... restricted to the interval; when one side
    is exhausted the other side continues. Intervals that exclude zero start at
    the endpoint nearest zero.
    """
    if lower >= 0:
        return lower + index
    if upper <= 0:
        return upper - index
    if index == 0:
        return 0
    negatives, positives = -lower, upper
    paired = min(negatives, positives)
    if index <= 2 * paired:
        step = (index + 1) // 2
        return -step if index % 2 else step
    remaining = index - 2 * paired
    return -(paired + remaining) if negatives > positives else paired + remaining


def ordered_integers(lower: int, upper: int) -> Iterator[int]:
    """Iterate [lower, upper] in small-``|value|``-first order."""
    for index in range(integer_count(lower, upper)):
        yield integer_at(lower, upper, index)


def _ordered_chunk_int64(lower: int, upper: int, start: int, size: int) -> np.ndarray:
    """Vectorised ``integer_at`` for intervals that fit comfortably in int64."""
    index = np.arange(start, start + size, dtype=np.int64)
    if lower >= 0:
        return lower + index
    if upper <= 0:
        return upper - index
    negatives, positives = -lower, upper
    paired = min(negatives, positives)
    step = (index + 1) // 2
    alternating = np.where(index % 2 == 1, -step, step)
    remaining = index - 2 * paired
    tail = -(paired + remaining) if negatives > positives else paired + remaining
    return np.where(index <= 2 * paired, alternating, tail)


class IntegerScanValues:
    """Lazy, ordered collection of every integer in an interval as Fractions.

    ``len()`` is avoided by callers because intervals may hold more values than
    ``sys.maxsize``; use :attr:`size` instead.
    """

    __slots__ = ("lower", "upper")

    def __init__(self, lower: int, upper: int):
        self.lower = int(lower)
        self.upper = int(upper)

    @property
    def size(self) -> int:
        return integer_count(self.lower, self.upper)

    def __bool__(self) -> bool:
        return self.size > 0

    def __len__(self) -> int:  # pragma: no cover - only for small intervals
        return self.size

    def __iter__(self) -> Iterator[Fraction]:
        for value in ordered_integers(self.lower, self.upper):
            yield Fraction(value)

    def integers(self) -> Iterator[int]:
        return ordered_integers(self.lower, self.upper)

    def __repr__(self) -> str:
        return f"IntegerScanValues({self.lower}, {self.upper})"


def scan_size(values) -> int:
    """Size of a scan collection without relying on ``len``'s int limit."""
    if isinstance(values, IntegerScanValues):
        return values.size
    return len(values)


def iter_scan_product(collections: Sequence) -> Iterator[tuple]:
    """Lazy Cartesian product (``itertools.product`` would materialise inputs)."""
    if not collections:
        yield ()
        return
    head, rest = collections[0], collections[1:]
    for value in head:
        for tail in iter_scan_product(rest):
            yield (value, *tail)


# ── Polynomial helpers ────────────────────────────────────────────────────────
def specialize_last(
    polynomial: IntPolynomial,
    outer_values: Sequence[int],
) -> list[int]:
    """Substitute all but the last variable; return coefficients by power.

    The result ``c`` satisfies ``P(outer..., t) = sum(c[k] * t**k)``.
    """
    degree = max((exponents[-1] for exponents, _ in polynomial), default=0)
    coefficients = [0] * (degree + 1)
    for exponents, coefficient in polynomial:
        value = coefficient
        for argument, exponent in zip(outer_values, exponents[:-1]):
            if exponent:
                value *= argument**exponent
        coefficients[exponents[-1]] += value
    return coefficients


def evaluate_univariate(coefficients: Sequence[int], value: int) -> int:
    total = 0
    for coefficient in reversed(coefficients):
        total = total * value + coefficient
    return total


def _univariate_mod(
    coefficients: Sequence[int],
    values_mod: np.ndarray,
    modulus: int,
) -> np.ndarray:
    total = np.zeros_like(values_mod)
    for coefficient in reversed(coefficients):
        total = (total * values_mod + (coefficient % modulus)) % modulus
    return total


def quadratic_rational_roots(a: int, b: int, c: int) -> tuple[list[Fraction], bool]:
    """All rational roots of a*t^2 + b*t + c with integer coefficients.

    Returns ``(roots, identically_zero)``.
    """
    if a == 0:
        if b == 0:
            return [], c == 0
        return [Fraction(-c, b)], False
    discriminant = b * b - 4 * a * c
    if discriminant < 0:
        return [], False
    root = isqrt(discriminant)
    if root * root != discriminant:
        return [], False
    return sorted({Fraction(-b + root, 2 * a), Fraction(-b - root, 2 * a)}), False


# ── Fast quadratic search ─────────────────────────────────────────────────────
@dataclass
class IntegerBoxHit:
    """A scanned integer assignment whose solved coordinate has rational roots."""

    scan_values: tuple[int, ...]
    roots: list[Fraction]
    infinite_fiber: bool = False


@dataclass
class QuadraticIntegerBoxSearch:
    """Exhaustive search of an integer box for A*s^2 + B*s + C = 0 over Q.

    ``A, B, C`` are integer polynomials in the scanned coordinates (scaled by a
    common denominator, which multiplies the discriminant by a square and so
    leaves rational solvability unchanged).
    """

    bounds: tuple[tuple[int, int], ...]
    coefficients: tuple[IntPolynomial, IntPolynomial, IntPolynomial]
    coprime_pairs: tuple[tuple[int, int], ...] = ()
    chunk_size: int = 1 << 15
    sieve_moduli: tuple[int, ...] = field(default=_SIEVE_MODULI)

    @property
    def candidate_count(self) -> int:
        count = 1
        for lower, upper in self.bounds:
            count *= integer_count(lower, upper)
        return count

    def _outer_coprime(self, outer: Sequence[int]) -> bool:
        last = len(self.bounds) - 1
        for first, second in self.coprime_pairs:
            if first != last and second != last:
                if gcd(outer[first], outer[second]) != 1:
                    return False
        return True

    def _inner_coprime_partners(self, outer: Sequence[int]) -> list[int]:
        last = len(self.bounds) - 1
        partners = []
        for first, second in self.coprime_pairs:
            if first == last and second == last:
                partners.append(None)  # gcd(t, t) = |t| must equal 1
            elif first == last:
                partners.append(outer[second])
            elif second == last:
                partners.append(outer[first])
        return partners

    def batches(self) -> Iterator[tuple[int, list[IntegerBoxHit]]]:
        """Yield ``(assignments_examined, hits)`` chunk by chunk."""
        outer_ranges = [
            IntegerScanValues(lower, upper).integers
            for lower, upper in self.bounds[:-1]
        ]
        inner_lower, inner_upper = self.bounds[-1]
        inner_total = integer_count(inner_lower, inner_upper)

        def outer_product(index: int = 0) -> Iterator[tuple[int, ...]]:
            if index == len(outer_ranges):
                yield ()
                return
            for value in outer_ranges[index]():
                for tail in outer_product(index + 1):
                    yield (value, *tail)

        inner_fits = max(abs(inner_lower), abs(inner_upper)) < _INT64_SAFE

        for outer in outer_product():
            if not self._outer_coprime(outer):
                yield inner_total, []
                continue
            a_coefficients = specialize_last(self.coefficients[0], outer)
            b_coefficients = specialize_last(self.coefficients[1], outer)
            c_coefficients = specialize_last(self.coefficients[2], outer)
            partners = self._inner_coprime_partners(outer)
            vector_ok = inner_fits and all(
                partner is None or abs(partner) < _INT64_SAFE
                for partner in partners
            )
            start = 0
            while start < inner_total:
                size = min(self.chunk_size, inner_total - start)
                if vector_ok:
                    candidates = self._sieve_chunk(
                        inner_lower,
                        inner_upper,
                        start,
                        size,
                        a_coefficients,
                        b_coefficients,
                        c_coefficients,
                        partners,
                    )
                else:
                    candidates = (
                        integer_at(inner_lower, inner_upper, index)
                        for index in range(start, start + size)
                    )
                hits: list[IntegerBoxHit] = []
                for value in candidates:
                    if not vector_ok and any(
                        gcd(value, value if partner is None else partner) != 1
                        for partner in partners
                    ):
                        continue
                    a_value = evaluate_univariate(a_coefficients, value)
                    b_value = evaluate_univariate(b_coefficients, value)
                    c_value = evaluate_univariate(c_coefficients, value)
                    roots, infinite = quadratic_rational_roots(
                        a_value, b_value, c_value
                    )
                    if roots or infinite:
                        hits.append(IntegerBoxHit((*outer, value), roots, infinite))
                yield size, hits
                start += size

    def _sieve_chunk(
        self,
        lower: int,
        upper: int,
        start: int,
        size: int,
        a_coefficients: list[int],
        b_coefficients: list[int],
        c_coefficients: list[int],
        partners: list,
    ) -> list[int]:
        values = _ordered_chunk_int64(lower, upper, start, size)
        alive = np.ones(values.shape[0], dtype=bool)
        for partner in partners:
            if partner is None:
                alive &= np.abs(values) == 1
            else:
                alive &= np.gcd(values, np.int64(partner)) == 1
        values = values[alive]
        if values.size == 0:
            return []

        # a == 0 drops the degree, so the discriminant test does not apply.
        # a == 0 implies a ≡ 0 modulo every sieve modulus; track that set.
        possibly_degenerate = np.ones(values.shape[0], dtype=bool)
        passes = np.ones(values.shape[0], dtype=bool)
        for modulus in self.sieve_moduli:
            values_mod = values % modulus
            a_mod = _univariate_mod(a_coefficients, values_mod, modulus)
            b_mod = _univariate_mod(b_coefficients, values_mod, modulus)
            c_mod = _univariate_mod(c_coefficients, values_mod, modulus)
            discriminant = (b_mod * b_mod - 4 * a_mod * c_mod) % modulus
            passes &= _SQUARE_TABLES[modulus][discriminant]
            possibly_degenerate &= a_mod == 0
            keep = passes | possibly_degenerate
            if not keep.all():
                values = values[keep]
                passes = passes[keep]
                possibly_degenerate = possibly_degenerate[keep]
            if values.size == 0:
                return []
        return [int(value) for value in values]
