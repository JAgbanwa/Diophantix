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

import base64
import hashlib
import json
import re
import time
from decimal import Decimal
from fractions import Fraction
from math import gcd
from typing import Iterator, Mapping, Sequence

from sympy import Function, Poly, Pow, QQ, Symbol, cancel, srepr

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


CURSOR_VERSION = 1
_MAX_CURSOR_LENGTH = 32_768
_CURSOR_INTEGER = re.compile(r"(?:0|[1-9][0-9]*)\Z")


class _SearchTimeLimit(Exception):
    """Cooperative budget boundary, distinct from an evaluator failure."""


def _integer_text(value: int) -> str:
    """Serialize exact positions even beyond Python's decimal string limit."""
    return format(Decimal(value), "f")


def _json_integer(value: int) -> int | str:
    return value if value.bit_length() <= 13_000 else _integer_text(value)


def _search_fingerprint(expression, variables, bounds, variable_domains, *, height,
                        coprime_nx, skip_zero_n, skip_zero_x) -> str:
    # The original expression retains denominator holes that cancel() removes.
    # Bump CURSOR_VERSION whenever search/root ordering or admissibility changes.
    payload = {
        "version": CURSOR_VERSION,
        "expression": srepr(expression),
        "variables": [srepr(variable) for variable in variables],
        "bounds": [
            [format_fraction(Fraction(value)) for value in bounds[variable]]
            for variable in variables
        ],
        "domains": [variable_domains[variable] for variable in variables],
        "height": height,
        "coprime_nx": bool(coprime_nx),
        "skip_zero_n": bool(skip_zero_n),
        "skip_zero_x": bool(skip_zero_x),
    }
    return hashlib.sha256(json.dumps(
        payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True,
    ).encode("ascii")).hexdigest()


def _encode_cursor(fingerprint: str, assignment: int, root: int) -> str:
    payload = json.dumps({
        "v": CURSOR_VERSION, "id": fingerprint,
        "a": _integer_text(assignment), "r": _integer_text(root),
    }, separators=(",", ":")).encode("ascii")
    return base64.urlsafe_b64encode(payload).rstrip(b"=").decode("ascii")


def _decode_cursor(cursor: str, fingerprint: str, candidate_count: int) -> tuple[int, int]:
    try:
        if (
            not isinstance(cursor, str) or not cursor
            or len(cursor) > _MAX_CURSOR_LENGTH
            or not re.fullmatch(r"[A-Za-z0-9_-]+", cursor)
        ):
            raise ValueError
        payload = json.loads(base64.b64decode(
            cursor + "=" * (-len(cursor) % 4), altchars=b"-_", validate=True,
        ))
        if (
            not isinstance(payload, dict) or set(payload) != {"v", "id", "a", "r"}
            or type(payload["v"]) is not int or payload["v"] != CURSOR_VERSION
            or payload["id"] != fingerprint
            or not all(isinstance(payload[key], str) and _CURSOR_INTEGER.fullmatch(payload[key])
                       for key in ("a", "r"))
        ):
            raise ValueError
        # Decimal -> int avoids Python's global decimal parsing limit without
        # changing that process-wide safety setting. The token size is bounded.
        assignment, root = (int(Decimal(payload[key])) for key in ("a", "r"))
        if assignment > candidate_count or (assignment == candidate_count and root):
            raise ValueError
        return assignment, root
    except (ValueError, TypeError, UnicodeError, KeyError) as exc:
        raise ExactRationalSearchError(
            "Invalid or incompatible resume cursor. Resume with the same equation, "
            "intervals, domains, height, and constraints, or start a new search."
        ) from exc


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
    resumable: bool = False,
    resume_cursor: str | None = None,
    assignment_limit: int | None = None,
) -> Iterator[dict]:
    """Stream an exact search, optionally as one resumable, bounded-work chunk.

    In resumable mode timeout, solution and assignment budgets end only this
    chunk. Its ``next_cursor`` identifies the next unexamined root/assignment.
    Cursors bind input and ordering, but are not signed attestations of work:
    ``assignments_checked_exact`` is the claimed position, and a suffix request
    never asserts full coverage. A client must commit each chunk's rows and
    cursor atomically, then validate a contiguous chain from the origin before
    reporting the whole scope complete. Results/counts other than assignment
    positions are local to the current chunk.
    """
    started = time.monotonic()
    n_variable, x_variable, _ = variables
    try:
        if resume_cursor is not None and not resumable:
            raise ExactRationalSearchError("A resume cursor requires resumable search mode.")
        if assignment_limit is not None and (
            not isinstance(assignment_limit, int) or isinstance(assignment_limit, bool)
            or assignment_limit < 1
        ):
            raise ExactRationalSearchError("Assignment batch size must be a positive integer.")
        if solution_limit < 1:
            raise ExactRationalSearchError("Solution batch size must be a positive integer.")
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
        fingerprint = _search_fingerprint(
            expression, variables, bounds, variable_domains, height=height,
            coprime_nx=coprime_nx, skip_zero_n=skip_zero_n, skip_zero_x=skip_zero_x,
        ) if resumable else None
        start_assignment, start_root = (
            _decode_cursor(resume_cursor, fingerprint, candidate_count)
            if resume_cursor is not None else (0, 0)
        )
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
    candidate_count_text = _integer_text(candidate_count)
    candidate_count_json = _json_integer(candidate_count)
    n_count_text = _integer_text(n_count)
    n_count_json = _json_integer(n_count)
    height_variables = {
        variable for variable in scan_variables
        if variable_domains[variable] != "integer"
    } if not constant_nonzero else set()
    free_solved_coordinate = False
    assignments_checked = start_assignment
    root_offset = start_root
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
        event = {
            "strategy": "exact_bounded",
            "search_scope": "bounded",
            "solve_variable": str(solve_variable) if solve_variable is not None else None,
            "projection_variables": [str(solve_variable)] if solve_variable is not None else [],
            "candidate_pairs": candidate_count_json,
            "candidate_pairs_exact": candidate_count_text,
            "candidate_pairs_checked": _json_integer(assignments_checked),
            "candidate_pairs_checked_exact": _integer_text(assignments_checked),
            "assignments_checked": _json_integer(assignments_checked),
            "assignments_checked_exact": _integer_text(assignments_checked),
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
        if resumable:
            event.update({
                "resumable": True,
                "cursor_version": CURSOR_VERSION,
                "chunk_start_cursor": resume_cursor,
                "chunk_start_assignment_exact": _integer_text(start_assignment),
                "chunk_assignments_checked_exact": _integer_text(assignments_checked - start_assignment),
                "coverage_from_origin": start_assignment == 0 and start_root == 0,
                "assignment_limit": assignment_limit,
            })
        return event

    def done(scope_exhausted: bool, reason: str | None = None) -> dict:
        complete = scope_exhausted and (
            not resumable or (start_assignment == 0 and start_root == 0)
        )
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
        if resumable:
            event.update({
                "scope_exhausted": scope_exhausted,
                "chunk_solutions": solutions_found,
                "chunk_made_progress": (
                    assignments_checked > start_assignment or root_offset > start_root
                ),
                "next_cursor": _encode_cursor(fingerprint, assignments_checked, root_offset)
                if reason in {"chunk_time", "chunk_results", "chunk_assignments"} else None,
            })
        if reason is not None:
            event["stop_reason"] = reason
        return event

    def check_time() -> None:
        if time.monotonic() - started >= timeout_seconds:
            raise _SearchTimeLimit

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
    if candidate_count > 5_000_000 and resumable and resume_cursor is None:
        yield {
            "type": "info",
            "message": (
                f"This finite scope contains {format(Decimal(candidate_count), ',f')} assignments. "
                "Small coordinates on every axis are searched first. Continuous searches "
                "continue in saved batches without an overall time or result cap; completing "
                "the entire scope still depends on the work required."
            ),
        }
    elif candidate_count > 5_000_000 and not resumable:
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
        for values in iter_domain_product(scan_values, start_index=start_assignment):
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
                    # The height restriction is reported in every chunk that
                    # visits this fiber, including resumed root offsets.
                    free_solved_coordinate = True
                    if variable_domains[solve_variable] != "integer":
                        height_variables.add(solve_variable)
                    free_values = domain_values(
                        *bounds[solve_variable], height, variable_domains[solve_variable],
                    )
                    root_count = domain_value_count(free_values)
                    roots = (
                        item[0] for item in iter_domain_product(
                            (free_values,), start_index=root_offset,
                        )
                    )
                else:
                    root_count = len(roots)
                    roots = roots[root_offset:]
                if root_offset and root_offset >= root_count:
                    raise ExactRationalSearchError(
                        "Resume cursor root offset is outside this assignment."
                    )

                for root_index, root in enumerate(roots, root_offset):
                    check_time()
                    # Count a split fiber once, when its first root is actually
                    # examined, so a no-progress timeout does not double-count
                    # it when resumed. Empty free domains are counted below.
                    if infinite and root_index == 0:
                        infinite_fibers += 1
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
                            "assignments_checked": _json_integer(assignments_checked),
                            "candidate_pairs": candidate_count_json,
                            "candidate_pairs_exact": candidate_count_text,
                            "assignments_checked_exact": _integer_text(assignments_checked),
                        }
                        last_progress = time.monotonic()
                    # All rejection paths below have examined this root. A
                    # time check occurs only before examination; resumable
                    # cursors therefore point to the next unexamined root.
                    root_offset = root_index + 1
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
                        if resumable and root_offset == root_count:
                            assignments_checked += 1
                            root_offset = 0
                        if resumable and assignments_checked == candidate_count:
                            yield done(True)
                        else:
                            yield done(False, "chunk_results" if resumable else "solution_limit")
                        return
                if infinite and root_count == 0:
                    infinite_fibers += 1
            elif root_offset:
                raise ExactRationalSearchError(
                    "Resume cursor root offset is outside an excluded assignment."
                )

            assignments_checked += 1
            root_offset = 0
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
                    "assignments_checked": _json_integer(assignments_checked),
                    "candidate_pairs": candidate_count_json,
                    "candidate_pairs_exact": candidate_count_text,
                    "assignments_checked_exact": _integer_text(assignments_checked),
                }
                last_progress = now
            if (
                resumable and assignment_limit is not None
                and assignments_checked - start_assignment >= assignment_limit
                and assignments_checked < candidate_count
            ):
                if batch:
                    yield {"type": "solutions", "data": batch}
                yield done(False, "chunk_assignments")
                return
        # A completed resumable chunk wins over a budget reached on its final
        # assignment. There is no remaining work to continue in that case.
        if not resumable:
            check_time()
    except Exception as exc:  # noqa: BLE001
        if batch:
            yield {"type": "solutions", "data": batch}
        if isinstance(exc, _SearchTimeLimit):
            yield done(False, "chunk_time" if resumable else "time_limit")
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
