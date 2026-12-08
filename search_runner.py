"""Run exact General searches continuously, with transactional disk checkpoints.

This worker executes the local solver, without a web server or HTTP connection.
It has no overall duration, assignment, or result cap. Short batches bound the
work that must be repeated after an interruption; SQLite commits each batch's
results and continuation cursor together. Run ``python search_runner.py --help``.
"""

from __future__ import annotations

import argparse
import csv
import json
import signal
import sqlite3
import sys
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterator


JOB_VERSION = 1
CHUNK_REASONS = {"chunk_time", "chunk_results", "chunk_assignments"}


class SearchJobError(ValueError):
    """The job cannot advance safely from its last committed checkpoint."""


def load_config(path: str | Path) -> dict[str, str]:
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or payload.get("version") != JOB_VERSION:
        raise SearchJobError("Expected a version 1 worker configuration.")
    query = payload.get("query")
    if not isinstance(query, dict) or not query or any(
        not isinstance(key, str) or not isinstance(value, str)
        for key, value in query.items()
    ):
        raise SearchJobError("Configuration query parameters must be strings, preserving exact bounds.")
    if "resume_cursor" in query:
        raise SearchJobError("A worker configuration starts at the origin. Resume an existing SQLite job instead.")
    if query.get("search_scope", "bounded") != "bounded":
        raise SearchJobError("Continuous jobs require Complete range search.")
    query = {**query, "search_scope": "bounded", "resumable": "1"}
    return query


def local_events(query: dict[str, str]) -> Iterator[dict]:
    """Use exactly the web API's validation/parser, entirely inside this process."""
    from app import app  # noqa: PLC0415

    response = app.test_client().get("/api/diophantine", query_string=query, buffered=False)
    pending = ""
    try:
        for part in response.response:
            pending += part.decode("utf-8") if isinstance(part, bytes) else part
            while "\n\n" in pending:
                frame, pending = pending.split("\n\n", 1)
                for line in frame.splitlines():
                    if line.startswith("data: "):
                        yield json.loads(line[6:])
        if pending.strip():
            raise SearchJobError("The local solver ended with an incomplete event.")
    finally:
        response.close()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _read_state(connection: sqlite3.Connection) -> dict:
    try:
        row = connection.execute("SELECT value FROM metadata WHERE key='checkpoint'").fetchone()
    except sqlite3.DatabaseError as exc:
        raise SearchJobError("This file is not a continuous-search database.") from exc
    if row is None:
        raise SearchJobError("The database has no committed search checkpoint.")
    state = json.loads(row[0])
    if state.get("version") != JOB_VERSION:
        raise SearchJobError("This worker does not support the database's checkpoint version.")
    return state


def _write_state(connection: sqlite3.Connection, state: dict) -> None:
    connection.execute(
        "INSERT OR REPLACE INTO metadata(key,value) VALUES ('checkpoint',?)",
        (json.dumps(state, ensure_ascii=False),),
    )


def _connect_existing(database: str | Path, *, readonly: bool = False) -> sqlite3.Connection:
    uri = Path(database).resolve().as_uri() + ("?mode=ro" if readonly else "?mode=rw")
    return sqlite3.connect(uri, uri=True, timeout=1)


def initialize_job(config: str | Path, database: str | Path) -> dict:
    query = load_config(config)
    # Validate/compile before creating a file; close at the start event, so init
    # never silently consumes the first batch or advances a cursor.
    with closing(local_events(query)) as events:
        first = next(events, None)
        if not first or first.get("type") != "start" or first.get("resumable") is not True:
            raise SearchJobError((first or {}).get("message", "The solver did not accept a resumable search."))
    database = Path(database)
    with database.open("xb"):
        pass  # An existing job must never be overwritten or silently reset.
    try:
        with closing(sqlite3.connect(database)) as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("PRAGMA synchronous=FULL")
            connection.execute("CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            connection.execute(
                "CREATE TABLE solutions(n TEXT NOT NULL,x TEXT NOT NULL,y TEXT NOT NULL,"
                "payload TEXT NOT NULL,UNIQUE(n,x,y))"
            )
            state = {
                "version": JOB_VERSION,
                "query": query,
                "cursor": None,
                "complete": False,
                "full_box_complete": False,
                "checked_exact": "0",
                "candidate_pairs_exact": first["candidate_pairs_exact"],
                "solution_count_exact": "0",
                "batches_exact": "0",
                "rational_height_variables": first.get("rational_height_variables", []),
                "free_solved_coordinate": False,
                "metadata": first,
                "updated_at": _now(),
            }
            _write_state(connection, state)
            connection.commit()
            connection.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        return state
    except BaseException:
        # Only the file just created by this invocation is removed on init failure.
        database.unlink(missing_ok=True)
        Path(str(database) + "-wal").unlink(missing_ok=True)
        Path(str(database) + "-shm").unlink(missing_ok=True)
        raise


def read_job(database: str | Path) -> dict:
    with closing(_connect_existing(database, readonly=True)) as connection:
        return _read_state(connection)


def _validate_contract(event: dict, query: dict, cursor: str | None) -> None:
    if event.get("resumable") is not True or event.get("search_scope") != "bounded":
        raise SearchJobError("The solver did not confirm the resumable bounded-search contract.")
    if event.get("chunk_start_cursor") != cursor:
        raise SearchJobError("The solver returned a batch for a different checkpoint.")
    domains = {name: query.get(name + "_domain", "all") for name in ("n", "x", "y")}
    if event.get("variable_domains") != domains or event.get("coprime_nx") != (query.get("coprime_nx") == "1"):
        raise SearchJobError("The solver did not confirm the requested variable domains and coprimality.")


def run_job(
    database: str | Path,
    *,
    max_batches: int | None = None,
    batch_options: dict[str, str] | None = None,
    on_checkpoint: Callable[[dict], None] | None = None,
    event_source: Callable[[dict[str, str]], Iterator[dict]] = local_events,
) -> dict:
    """Continue until exhausted or interrupted; max_batches is an optional user stop."""
    if max_batches is not None and max_batches < 1:
        raise SearchJobError("max_batches must be positive when supplied.")
    options = batch_options or {}
    if set(options) - {"batch_seconds", "batch_assignments", "solution_limit"}:
        raise SearchJobError("Only per-batch budgets can change in an existing job.")
    committed = 0
    with closing(_connect_existing(database)) as connection:
        connection.execute("PRAGMA synchronous=FULL")
        while True:
            try:
                # The write lock covers computation as well as commit. A second
                # worker cannot race this cursor; WAL still permits status/export.
                connection.execute("BEGIN IMMEDIATE")
                state = _read_state(connection)
                if state["complete"] or (max_batches is not None and committed >= max_batches):
                    connection.rollback()
                    return state
                cursor = state["cursor"]
                query = {**state["query"], **options}
                if cursor is not None:
                    query["resume_cursor"] = cursor
                received = 0
                start = done = None
                with closing(event_source(query)) as events:
                    for event in events:
                        event_type = event.get("type")
                        if event_type == "start":
                            if start is not None:
                                raise SearchJobError("The solver sent more than one batch start.")
                            _validate_contract(event, query, cursor)
                            start = event
                        elif event_type == "error":
                            raise SearchJobError(event.get("message", "The solver could not continue."))
                        elif event_type == "solutions":
                            if start is None or done is not None:
                                raise SearchJobError("Solutions arrived outside a valid batch.")
                            for point in event["data"]:
                                connection.execute(
                                    "INSERT INTO solutions(n,x,y,payload) VALUES(?,?,?,?)",
                                    (point["n"], point["x"], point["y"], json.dumps(point)),
                                )
                                received += 1
                        elif event_type == "done":
                            if start is None or done is not None:
                                raise SearchJobError("The solver ended an invalid batch.")
                            _validate_contract(event, query, cursor)
                            done = event
                if done is None:
                    raise SearchJobError("The solver ended before committing a checkpoint; this batch can be retried.")
                exhausted = done.get("scope_exhausted") is True
                if (not exhausted and done.get("stop_reason") not in CHUNK_REASONS) or done.get("stop_reason") == "search_error":
                    raise SearchJobError("The exact solver could not finish this batch. The previous checkpoint is intact.")
                if not exhausted and done.get("chunk_made_progress") is not True:
                    raise SearchJobError("No assignment or root could be advanced in this batch. The previous checkpoint is intact.")
                next_cursor = done.get("next_cursor")
                if exhausted:
                    if next_cursor is not None:
                        raise SearchJobError("An exhausted batch unexpectedly supplied a continuation.")
                elif not isinstance(next_cursor, str) or not next_cursor or next_cursor == cursor:
                    raise SearchJobError("The solver made no resumable progress; the previous checkpoint is intact.")
                if done.get("chunk_solutions") != received:
                    raise SearchJobError("The batch's result count does not match its stored solutions.")
                if done.get("chunk_start_assignment_exact") != state["checked_exact"]:
                    raise SearchJobError("The batch does not continue the committed coverage.")
                if done.get("candidate_pairs_exact") != state["candidate_pairs_exact"]:
                    raise SearchJobError("The search scope changed; the previous checkpoint is intact.")
                height_variables = sorted(set(state["rational_height_variables"]) | set(done.get("rational_height_variables", [])))
                state = {
                    **state,
                    "cursor": next_cursor,
                    "complete": exhausted,
                    "full_box_complete": exhausted and not height_variables,
                    "checked_exact": done["assignments_checked_exact"],
                    "solution_count_exact": str(int(state["solution_count_exact"]) + received),
                    "batches_exact": str(int(state["batches_exact"]) + 1),
                    "rational_height_variables": height_variables,
                    "free_solved_coordinate": state["free_solved_coordinate"] or done.get("free_solved_coordinate", False),
                    "metadata": done,
                    "updated_at": _now(),
                }
                _write_state(connection, state)
                connection.commit()
                committed += 1
            except BaseException:
                connection.rollback()
                raise
            if on_checkpoint is not None:
                on_checkpoint(state)


def export_results(database: str | Path, output: str | Path) -> dict:
    """Export all committed rows incrementally, with an exact metadata sidecar."""
    output = Path(output)
    metadata_path = Path(str(output) + ".metadata.json")
    if output.exists() or metadata_path.exists():
        raise FileExistsError("Choose a new export filename; an existing export will not be overwritten.")
    with closing(_connect_existing(database, readonly=True)) as connection:
        connection.execute("BEGIN")  # The CSV and metadata describe one snapshot.
        state = _read_state(connection)
        with output.open("x", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(("n", "x", "y"))
            for row in connection.execute("SELECT n,x,y FROM solutions ORDER BY rowid"):
                writer.writerow(row)
        with metadata_path.open("x", encoding="utf-8") as handle:
            handle.write(json.dumps(state, indent=2, ensure_ascii=False) + "\n")
        return state


def backup_job(database: str | Path, output: str | Path) -> None:
    """Make a consistent, portable SQLite backup, including committed WAL data."""
    target = Path(output)
    with target.open("xb"):
        pass
    try:
        with closing(_connect_existing(database, readonly=True)) as source:
            _read_state(source)
            with closing(sqlite3.connect(target)) as destination:
                source.backup(destination, pages=256)
    except BaseException:
        target.unlink(missing_ok=True)
        raise


def _print_checkpoint(state: dict) -> None:
    label = "Complete finite scope" if state["complete"] else "Checkpoint saved"
    print(
        f"{label}: {state['checked_exact']} / {state['candidate_pairs_exact']} assignments; "
        f"{state['solution_count_exact']} solutions; {state['batches_exact']} batches.",
        flush=True,
    )
    if state["complete"] and not state["full_box_complete"]:
        print("Rational scan/free coordinates remain restricted by the configured height H.", flush=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    init_parser = commands.add_parser("init", help="Create a new job from a downloaded worker JSON configuration")
    init_parser.add_argument("--config", required=True)
    init_parser.add_argument("--database", required=True)
    run_parser = commands.add_parser("run", help="Continue a saved job without an overall time or result cap")
    run_parser.add_argument("--database", required=True)
    run_parser.add_argument("--batch-seconds", type=int, choices=range(1, 31), metavar="1..30")
    run_parser.add_argument("--batch-assignments", type=int)
    run_parser.add_argument("--batch-results", type=int)
    run_parser.add_argument("--max-batches", type=int, help="Optional user-requested stop after this many additional batches")
    status_parser = commands.add_parser("status", help="Read the last committed checkpoint while a worker runs")
    status_parser.add_argument("--database", required=True)
    export_parser = commands.add_parser("export", help="Stream every saved solution to CSV and save coverage metadata")
    export_parser.add_argument("--database", required=True)
    export_parser.add_argument("--output", required=True)
    backup_parser = commands.add_parser("backup", help="Create a consistent job backup, suitable for resuming on another machine")
    backup_parser.add_argument("--database", required=True)
    backup_parser.add_argument("--output", required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "init":
            _print_checkpoint(initialize_job(args.config, args.database))
        elif args.command == "run":
            options = {
                key: str(value) for key, value in (
                    ("batch_seconds", args.batch_seconds),
                    ("batch_assignments", args.batch_assignments),
                    ("solution_limit", args.batch_results),
                ) if value is not None
            }
            def terminate(_signal, _frame):
                raise KeyboardInterrupt
            signal.signal(signal.SIGTERM, terminate)
            state = run_job(args.database, max_batches=args.max_batches, batch_options=options, on_checkpoint=_print_checkpoint)
            if not state["complete"]:
                print("Paused at the requested batch count. Run this command again to continue.")
        elif args.command == "status":
            _print_checkpoint(read_job(args.database))
        elif args.command == "export":
            state = export_results(args.database, args.output)
            print(f"Exported {state['solution_count_exact']} solutions to {args.output} with coverage metadata.")
        else:
            backup_job(args.database, args.output)
            print(f"Saved resumable backup to {args.output}.")
        return 0
    except KeyboardInterrupt:
        print("Paused. The last committed checkpoint and its results are intact. Run again to resume.", file=sys.stderr)
        return 130
    except (OSError, sqlite3.Error, ValueError, KeyError) as exc:
        print(f"Search job error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
