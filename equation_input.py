"""Normalize arithmetic notation without evaluating a user's equation.

Juxtaposition denotes multiplication. A juxtaposed product immediately after
``/`` is one denominator, so ``a/x(x+1)^2`` becomes ``a/(x*(x+1)**2)``.
Explicit operators keep their usual meaning: ``a/x*(x+1)**2`` is unchanged.
The caller can display the normalized equation whenever this grouping is used.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation


_TOKEN = re.compile(
    r"\s*(?:(?P<number>(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)"
    r"|(?P<name>[A-Za-z_][A-Za-z_0-9]*)|(?P<operator>\*\*|//|[+*/%(),=\-]))"
)
_VARIABLES = {"n", "x", "y"}


def checked_decimal_literal(text: str, *, max_digits: int = 4096) -> Decimal:
    """Check exact decimal size before constructing any large power of ten."""
    try:
        value = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError("Invalid decimal or scientific-notation number.") from exc
    if not value.is_finite():
        raise ValueError("A finite number is required.")
    if value == 0:
        return value
    # Decimal.normalize() rounds to the active precision. Trim coefficient
    # zeros explicitly so the size calculation, like the value, stays exact.
    _, coefficient_digits, exponent = value.as_tuple()
    digits = list(coefficient_digits)
    while digits[-1] == 0:
        digits.pop()
        exponent += 1
    numerator_digits = len(digits) + max(exponent, 0)
    denominator_digits = max(1, 1 - exponent)
    if max(numerator_digits, denominator_digits) > max_digits:
        raise ValueError(
            f"Number exceeds the {max_digits:,}-digit exact numerator/denominator safety limit."
        )
    return value


@dataclass(frozen=True)
class NormalizedEquation:
    equation: str
    grouped_denominator: bool = False

    @property
    def note(self) -> str | None:
        return (
            "Juxtaposed factors after / are grouped into a single denominator."
            if self.grouped_denominator else None
        )


class _ArithmeticInput:
    """A small syntax-only parser; SymPy still validates the mathematics."""

    def __init__(self, source: str):
        self.tokens: list[tuple[str, str]] = []
        position = 0
        while position < len(source):
            match = _TOKEN.match(source, position)
            if match is None:
                if not source[position:].strip():
                    break
                raise ValueError(
                    f"Cannot parse equation near {source[position:position + 20]!r}. "
                    "Use numbers, n, x, y, parentheses, and arithmetic operators."
                )
            kind, value = match.lastgroup, match.group(match.lastgroup)
            if kind == "number":
                if self.tokens and self.tokens[-1][0] == "number":
                    raise ValueError(
                        "Malformed number or adjacent numeric literals. "
                        "Use one decimal point per number and * between numeric factors."
                    )
                checked = checked_decimal_literal(value)
                # Even zero with an enormous exponent must not reach SymPy's
                # decimal-to-rational converter, which may allocate that power.
                if checked == 0:
                    value = "0"
            self.tokens.append((kind, value))
            position = match.end()
        self.index = 0
        self.grouped_denominator = False

    def peek(self) -> str | None:
        return self.tokens[self.index][1] if self.index < len(self.tokens) else None

    def consume(self, value: str) -> None:
        if self.peek() != value:
            raise ValueError(f"Expected {value!r} in the equation.")
        self.index += 1

    def equation(self) -> NormalizedEquation:
        if not self.tokens:
            raise ValueError("No equation provided.")
        left = self.sum()
        if self.peek() == "=":
            self.consume("=")
            right = self.sum()
            text = f"{left} = {right}"
        else:
            text = left
        if self.peek() is not None:
            raise ValueError(
                f"Unexpected {self.peek()!r} in the equation. "
                "Use one equation with a single '=' sign and balanced parentheses."
            )
        return NormalizedEquation(text, self.grouped_denominator)

    def sum(self) -> str:
        text = self.product()
        while self.peek() in {"+", "-"}:
            operator = self.peek()
            self.consume(operator)
            text += operator + self.product()
        return text

    def product(self) -> str:
        text, _ = self.implicit_product()
        while self.peek() in {"*", "/", "//", "%"}:
            operator = self.peek()
            self.consume(operator)
            right, factor_count = self.implicit_product()
            if operator in {"/", "//", "%"} and factor_count > 1:
                right = f"({right})"
                if operator == "/":
                    self.grouped_denominator = True
            text += operator + right
        return text

    def implicit_product(self) -> tuple[str, int]:
        factors = [self.unary()]
        while self.index < len(self.tokens):
            kind, value = self.tokens[self.index]
            if kind not in {"number", "name"} and value != "(":
                break
            factors.append(self.unary())
        return "*".join(factors), len(factors)

    def unary(self) -> str:
        if self.peek() in {"+", "-"}:
            operator = self.peek()
            self.consume(operator)
            return operator + self.unary()
        return self.power()

    def power(self) -> str:
        text = self.atom()
        if self.peek() == "**":
            self.consume("**")
            text += "**" + self.unary()
        return text

    def atom(self) -> str:
        if self.index >= len(self.tokens):
            raise ValueError("The equation is incomplete; a number or variable is missing.")
        kind, value = self.tokens[self.index]
        if value == "(":
            self.consume("(")
            inner = self.sum()
            self.consume(")")
            return f"({inner})"
        if kind not in {"number", "name"}:
            raise ValueError(f"Expected a number or variable, received {value!r}.")
        self.index += 1
        # n(...), x(...), and y(...) are multiplication, never function calls.
        # Other names retain existing function notation such as sin(x).
        if kind == "name" and value not in _VARIABLES and self.peek() == "(":
            self.consume("(")
            arguments = []
            if self.peek() != ")":
                arguments.append(self.sum())
                while self.peek() == ",":
                    self.consume(",")
                    arguments.append(self.sum())
            self.consume(")")
            return value + "(" + ",".join(arguments) + ")"
        return value


def normalize_arithmetic_equation(source: str) -> NormalizedEquation:
    """Insert explicit products and make implicit denominator grouping visible."""
    try:
        return _ArithmeticInput(source.replace("^", "**")).equation()
    except RecursionError as exc:
        raise ValueError("The equation is nested too deeply. Simplify its parentheses.") from exc
