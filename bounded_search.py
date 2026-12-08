"""Exact, explicitly bounded searches for independently selected domains.

A projection scans every integer coordinate in its interval (or every reduced
fraction within the stated height bound), then finds *all* rational roots of
the remaining coordinate. Finite roots have no height restriction. All three
value intervals apply, including the solved coordinate's interval.

This module deliberately does not substitute a catalog or an elliptic-curve
heuristic for the advertised enumeration. Completion describes that finite
scope; ``full_box_complete`` additionally rules out rational-height omissions.
"""

from __future__ import annotations

import time
from decimal import Decimal
from fractions import Fraction
from math import gcd
from typing import Iterator, Mapping, Sequence

from sympy import Function, Poly, Pow, QQ, Symbol, cancel

from rational_search import (
    ExactRationalSearchError,
    _compile_rational_polynomial,
    build_exact_rational_plan,
    domain_product_count,
    domain_value_count,
    domain_values,
    format_fraction,
    iter_domain_product,
    value_matches_domain,
)


def bounded_search_events(
    expression,
    variables: Sequence[Symbol],
    bounds: Mapping[Symbol, tuple[Fraction | int, Fraction | int]],
    variable_domains: Mapping[Symbol, str],
    *,
    height: int,
    solution_limit: int,
    coprime_nx: bool = False,
    skip_zero_n: bool = False,
    skip_zero_x: bool = False,
    timeout_seconds: float = 245,
    heartbeat_seconds: float = 5,
) -> Iterator[dict]:
    """Stream a bounded search, preserving exact coverage and stop reasons."""
    started = time.monotonic()
    n_variable, x_variable, _ = variables
    try:
        # Reject operations outside Q(n,x,y), even if cancellation could hide
        # them. The discovery engine retains its broader integer input syntax.
        if expression.atoms(Function) or any(
            not power.exp.is_Integer for power in expression.atoms(Pow)
        ):
            raise ExactRationalSearchError(
                "Complete range search requires a polynomial or rational-polynomial "
                "equation with rational coefficients. Use Discovery search for "
                "other supported integer equations."
            )
        normalized = cancel(expression)
        numerator, denominator = normalized.as_numer_denom()
        Poly(numerator, *variables, domain=QQ)
        Poly(denominator, *variables, domain=QQ)

        # Keep denominators from the original, unevaluated expression. Merely
        # checking cancel(expression) loses holes such as (x-1)/(x-1) at x=1
        # and the inner denominator in 1/(1/x) at x=0.
        denominator_expressions = {expression.as_numer_denom()[1]}
        denominator_expressions.update(
            power.base.as_numer_denom()[0]
            for power in expression.atoms(Pow)
            if power.exp.is_negative
        )
        denominator_guards = tuple(
            _compile_rational_polynomial(guard, variables)
            for guard in denominator_expressions
        )
        constant_nonzero = not numerator.free_symbols and numerator != 0
        plan = (
            build_exact_rational_plan(
                normalized, variables, bounds, height,
                variable_domains=variable_domains,
                allow_empty_scan=True,
            )
            if numerator.free_symbols else None
        )
        solve_variable = plan.solve_variable if plan is not None else None
        scan_variables = tuple(
            variable for variable in variables if variable != solve_variable
        )
        plan_values = (
            dict(zip(plan.scan_variables, plan.scan_values)) if plan else {}
        )
        scan_values = tuple(
            plan_values[variable] if variable in plan_values else domain_values(
                *bounds[variable], height, variable_domains[variable],
            )
            for variable in scan_variables
        ) if not constant_nonzero else ()
        candidate_count = (
            domain_product_count(scan_values) if not constant_nonzero else 0
        )
        n_count = (
            domain_value_count(scan_values[scan_variables.index(n_variable)])
            if not constant_nonzero and n_variable in scan_variables else 0
        )
        # A denominator can vanish identically on a fiber. Detect this before
        # enumerating a free solved coordinate or claiming a rational family.
        fiber_denominators = tuple(
            tuple(
                _compile_rational_polynomial(coefficient, scan_variables)
                for coefficient in Poly(guard, solve_variable, domain="EX").all_coeffs()
            )
            for guard in denominator_expressions
        ) if solve_variable is not None else ()
    except Exception as exc:  # noqa: BLE001
        yield {
            "type": "error",
            "message": str(exc) if isinstance(exc, ExactRationalSearchError) else (
                "Cannot compile complete range search. Use a polynomial or "
                f"rational-polynomial equation with rational coefficients: {exc}"
            ),
        }
        return

    # Browsers cannot represent large integer counts exactly as JSON numbers.
    # Decimal's integer conversion also avoids Python's decimal-string limit
    # when the product of two valid coordinate ranges exceeds that limit.
    candidate_count_text = format(Decimal(candidate_count), "f")
    candidate_count_json = (
        candidate_count if candidate_count.bit_length() <= 13_000
        else candidate_count_text
    )
    n_count_text = format(Decimal(n_count), "f")
    n_count_json = n_count if n_count.bit_length() <= 13_000 else n_count_text
    height_variables = {
        variable for variable in scan_variables
        if variable_domains[variable] != "integer"
    } if not constant_nonzero else set()
    free_solved_coordinate = False
    assignments_checked = 0
    solutions_found = 0
    infinite_fibers = 0
    n_seen: set[str] = set()
    n_with_solutions: list[str] = []
    batch: list[dict] = []
    last_progress = started
    progress_step = max(1, candidate_count // 200)
    domain_labels = {
        "integer": "integer",
        "rational": "non-integer rational",
        "all": "rational (including integer)",
    }

    def scope_text() -> str:
        intervals = "; ".join(
            f"{variable} in [{bounds[variable][0]}, {bounds[variable][1]}]"
            for variable in variables
        )
        scope = f"Complete range search. All value intervals are inclusive: {intervals}. "
        if constant_nonzero:
            scope += "The exact cleared numerator is a nonzero constant, so there are no solutions."
        else:
            scope += "Enumerates " + "; ".join(
                f"every {domain_labels[variable_domains[variable]]} {variable}"
                + (
                    f" with max(|numerator|, denominator) <= {height}"
                    if variable in height_variables else ""
                )
                for variable in scan_variables
            ) + ". "
            if solve_variable is not None:
                scope += (
                    f"For each assignment, all {domain_labels[variable_domains[solve_variable]]} "
                    f"{solve_variable}-roots inside its interval are found exactly, "
                    "with no numerator or denominator height limit on finite roots. "
                )
                scope += (
                    "If the solved coordinate is free on a fiber, its integer interval "
                    f"or rational height <= {height} is enumerated instead. "
                )
            scope += "Coordinates absent from the equation are also enumerated. "
        scope += " Original denominator poles are excluded."
        if coprime_nx:
            scope += " Every result satisfies gcd(n, x) = 1."
        if skip_zero_n or skip_zero_x:
            scope += " Zero is excluded for " + ", ".join(
                str(variable) for variable, excluded in (
                    (n_variable, skip_zero_n), (x_variable, skip_zero_x)
                ) if excluded
            ) + "."
        if height_variables:
            scope += (
                " Full coverage of the displayed finite scope does not include "
                "higher-height values of "
                + ", ".join(str(variable) for variable in variables if variable in height_variables)
                + "; increase H as well as the value intervals to extend that scope."
            )
        return scope

    def metadata() -> dict:
        return {
            "strategy": "exact_bounded",
            "search_scope": "bounded",
            "solve_variable": str(solve_variable) if solve_variable is not None else None,
            "projection_variables": [str(solve_variable)] if solve_variable is not None else [],
            "candidate_pairs": candidate_count_json,
            "candidate_pairs_exact": candidate_count_text,
            "candidate_pairs_checked": assignments_checked,
            "candidate_pairs_checked_exact": str(assignments_checked),
            "assignments_checked": assignments_checked,
            "assignments_checked_exact": str(assignments_checked),
            "rational_height": height,
            "rational_height_variables": [
                str(variable) for variable in variables if variable in height_variables
            ],
            "scope": scope_text(),
            "exact": True,
            "search_order": "small_values_first",
            "solution_limit": solution_limit,
            "time_limit_seconds": timeout_seconds,
            "global_complete": False,
        }

    def done(complete: bool, reason: str | None = None) -> dict:
        event = {
            **metadata(),
            "type": "done",
            "total_solutions": solutions_found,
            "n_with_solutions": n_with_solutions,
            "complete": complete,
            "full_box_complete": complete and not height_variables,
            "infinite_fibers": infinite_fibers,
            "free_solved_coordinate": free_solved_coordinate,
        }
        if reason is not None:
            event["stop_reason"] = reason
        return event

    def check_time() -> None:
        if time.monotonic() - started >= timeout_seconds:
            raise TimeoutError

    def assignment_allowed(assignment) -> bool:
        if skip_zero_n and assignment.get(n_variable) == 0:
            return False
        if skip_zero_x and assignment.get(x_variable) == 0:
            return False
        return not (
            coprime_nx and n_variable in assignment and x_variable in assignment
            and gcd(assignment[n_variable].numerator, assignment[x_variable].numerator) != 1
        )

    yield {
        **metadata(),
        "type": "start",
        "n_count": n_count_json,
        "n_count_exact": n_count_text,
        "x_count": candidate_count_json,
        "y_count": 0,
        "total_evals": candidate_count_json,
        "x_scale": 0,
        "rational_denominator": any(guard.free_symbols for guard in denominator_expressions),
        "polynomial_degree": plan.polynomial_degree if plan is not None else 0,
    }
    if candidate_count > 5_000_000:
        yield {
            "type": "warning",
            "message": (
                f"This finite scope contains {format(Decimal(candidate_count), ',f')} assignments. "
                "Small coordinates on every axis are searched first. The server "
                "time limit and result cap can stop the run before full coverage."
            ),
        }

    if not candidate_count:
        yield done(True)
        return

    try:
        for values in iter_domain_product(scan_values):
            check_time()
            assignment = dict(zip(scan_variables, values))
            if assignment_allowed(assignment):
                # Roots of a numerator over an identically-zero denominator
                # do not constitute a solution family.
                invalid_fiber = any(
                    all(function(*values) == 0 for function in coefficients)
                    for coefficients in fiber_denominators
                )
                roots, infinite = (
                    ([], False) if invalid_fiber else plan.roots_for(assignment)
                    if plan is not None else ([None], False)
                )
                if infinite:
                    infinite_fibers += 1
                    free_solved_coordinate = True
                    if variable_domains[solve_variable] != "integer":
                        height_variables.add(solve_variable)
                    roots = (
                        item[0] for item in iter_domain_product((domain_values(
                            *bounds[solve_variable], height, variable_domains[solve_variable],
                        ),))
                    )

                for root in roots:
                    check_time()
                    # A free integer coordinate can contain arbitrarily many
                    # values even in one projection assignment. Excluded roots
                    # must not suppress live progress or proxy keepalives.
                    if time.monotonic() - last_progress >= heartbeat_seconds:
                        if batch:
                            yield {"type": "solutions", "data": batch}
                            batch = []
                        yield {
                            "type": "progress",
                            "pct": min(99.9, (1000 * assignments_checked // candidate_count) / 10),
                            "solutions": solutions_found,
                            "assignments_checked": assignments_checked,
                            "candidate_pairs": candidate_count_json,
                            "candidate_pairs_exact": candidate_count_text,
                            "assignments_checked_exact": str(assignments_checked),
                        }
                        last_progress = time.monotonic()
                    point = dict(assignment)
                    if solve_variable is not None:
                        lower, upper = bounds[solve_variable]
                        if not lower <= root <= upper:
                            continue
                        point[solve_variable] = root
                    if not assignment_allowed(point) or not all(
                        value_matches_domain(point[variable], variable_domains[variable])
                        for variable in variables
                    ):
                        continue
                    arguments = [point[variable] for variable in variables]
                    if any(guard(*arguments) == 0 for guard in denominator_guards):
                        continue
                    if plan is not None and not plan.verifies(point):
                        # A rejected root is a correctness failure, not evidence
                        # that a searched assignment has no admissible solutions.
                        raise ExactRationalSearchError("Exact root verification failed.")
                    solution = {
                        **{str(variable): format_fraction(point[variable]) for variable in variables},
                        "exact": True,
                        "projection": str(solve_variable) if solve_variable is not None else "identity",
                        "y_integral": point[variables[2]].denominator == 1,
                    }
                    if infinite:
                        solution["family"] = f"{solve_variable} is free within the displayed finite scope"
                    batch.append(solution)
                    solutions_found += 1
                    n_display = solution[str(n_variable)]
                    if n_display not in n_seen:
                        n_seen.add(n_display)
                        n_with_solutions.append(n_display)
                    if len(batch) >= 100:
                        yield {"type": "solutions", "data": batch}
                        batch = []
                    if solutions_found >= solution_limit:
                        if batch:
                            yield {"type": "solutions", "data": batch}
                        yield done(False, "solution_limit")
                        return

            assignments_checked += 1
            now = time.monotonic()
            if (
                assignments_checked % progress_step == 0
                or now - last_progress >= heartbeat_seconds
            ):
                if batch:
                    yield {"type": "solutions", "data": batch}
                    batch = []
                yield {
                    "type": "progress",
                    "pct": min(99.9, (1000 * assignments_checked // candidate_count) / 10),
                    "n": format_fraction(assignment.get(n_variable, Fraction(0))),
                    "solutions": solutions_found,
                    "assignments_checked": assignments_checked,
                    "candidate_pairs": candidate_count_json,
                    "candidate_pairs_exact": candidate_count_text,
                    "assignments_checked_exact": str(assignments_checked),
                }
                last_progress = now
        check_time()
    except Exception as exc:  # noqa: BLE001
        if batch:
            yield {"type": "solutions", "data": batch}
        if isinstance(exc, TimeoutError):
            yield done(False, "time_limit")
        else:
            yield {
                "type": "warning",
                "message": (
                    "The exact search stopped because an assignment could not "
                    f"be evaluated. Results are partial: {exc}"
                ),
            }
            yield done(False, "search_error")
        return
    if batch:
        yield {"type": "solutions", "data": batch}
    yield done(True)
