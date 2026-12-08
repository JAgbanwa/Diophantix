# Diophantix ProofLab

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![ProofLab verification](https://github.com/JAgbanwa/Diophantix/actions/workflows/prooflab.yml/badge.svg)](https://github.com/JAgbanwa/Diophantix/actions/workflows/prooflab.yml)

**A deterministic proof firewall for mathematical AI.** GPT-5.6 extracts a small, typed mathematical obligation; exact code alone proves it, refutes it, or returns `UNKNOWN` rather than dressing evidence up as a theorem.

- **Try ProofLab:** <https://www.diophantix.com/prooflab>
- **Search integer and rational points:** <https://www.diophantix.com/app>
- **Judge in 90 seconds:** false claim → true theorem → modular proof → replay → attack
- Build Week category: **Education**
- Audience: number-theory students, mathematics educators, and researchers
- Source: <https://github.com/JAgbanwa/Diophantix>

## Three judge-ready examples

| Load this example | Exact outcome | What it teaches |
|---|---|---|
| [**False family**](https://www.diophantix.com/prooflab?demo=false-family) | `DISPROVED`, with residual `8*t^2` and an exact counterexample | One counterexample refutes a universal claim. |
| [**True identity**](https://www.diophantix.com/prooflab?demo=true-identity) | `PROVED`, with a replayable identity certificate | A symbolic zero residual is stronger than checking many values. |
| [**Modular impossibility**](https://www.diophantix.com/prooflab?demo=modular-impossibility) | `PROVED`, via complete residue enumeration modulo 4 | A local obstruction can prove global integer non-existence. |

The intended journey is deliberately linear:

```text
load example → interpret → verify → replay certificate → try to break it
```

For the fastest review, open **False family**, run the verdict, and then select **Try to break this argument**. The page exposes the GPT-5.6 interpretation, the exact residual, the replay boundary, the claim-aware attack plan, and every deterministic check in one path. Switch on **Educator mode** to make a prediction before the verdict is revealed.

If GPT-5.6 is unavailable, those three reviewed examples still run through the live deterministic verifier as a clearly labeled **offline replay**. The fallback never pretends that a model call occurred.

## Why ProofLab exists

Students increasingly see three very different things presented with the same confident tone:

1. a finite computation;
2. plausible AI-generated proof prose;
3. a globally valid mathematical proof.

ProofLab makes the evidence boundary visible. GPT-5.6 may interpret prose and propose attacks, but its schemas contain no proof-status field. Only deterministic, replayable verification can return `PROVED`.

> **Invariant:** model output cannot assign `PROVED`, even if the user prompt explicitly asks it to forge that status.

## Trust architecture

```text
Browser
  │
  ├── GPT-5.6 path
  │     natural-language claim
  │       → Zod-derived Structured Output
  │       → runtime contract validation
  │
  ├── reviewed fallback path
  │     one of three precompiled demo obligations
  │
  └── shared deterministic boundary
        authoritative user equation
          → safe polynomial parser
          → exact BigInt verifier
          → status policy
          → versioned certificate
          → independent replay

Source-backed context (advisory only)
  authoritative equation + submitted prose
    → dated, curated famous-problem registry
    → established / open / partially resolved label
    → never enters the verifier or certificate path
```

The user's equation is authoritative. A model cannot silently replace it. JSON Schema and TypeScript types come from the same Zod contracts, preventing the two representations from drifting.

### Supported obligations

| Obligation | Deterministic method | Global result available |
|---|---|---|
| Polynomial parameterization | Exact substitution and expansion over `ℤ` | `PROVED` or `DISPROVED` |
| Concrete integer assignment | Exact integer evaluation | `PROVED` or `DISPROVED` |
| Claimed non-existence | Complete residue enumeration modulo selected moduli | `PROVED` when an obstruction exists |
| Inconclusive modular/small search | Explicitly bounded evidence only | `UNKNOWN` |

### Status semantics

| Status | Meaning |
|---|---|
| `PROVED` | A supported global claim has a successfully replayed deterministic certificate. |
| `DISPROVED` | An exact contradiction or counterexample has a replayable certificate. |
| `VERIFIED_IN_RANGE` | A complete finite range was checked; no global theorem is claimed. |
| `EXPERIMENTAL_EVIDENCE` | Incomplete computational evidence was collected. |
| `CONJECTURAL` | A pattern was identified without proof. |
| `UNKNOWN` | The available verifier language does not settle the claim. This is a successful, honest outcome. |

### Research-status context

When a submission clearly names or matches a reviewed landmark problem, ProofLab displays a separate **source-backed mathematical context** card. The initial registry covers Fermat's Last Theorem, sums of three cubes, and the seven Millennium Prize Problems. It correctly distinguishes, for example, the solved Poincaré conjecture from the six Millennium problems that remain open, and labels sums of three cubes as a partially resolved family rather than giving every target the same status.

Each entry includes a review date, scope warning, and links to primary or authoritative institutional sources. These labels are advisory literature metadata: they do not change an exact verdict, create a certificate, or turn `UNKNOWN` into `PROVED`. In particular, `UNKNOWN` beside an established theorem means that ProofLab's current certificate language did not reproduce the known proof.

## Certificate contract

Version 2 certificates include:

- certificate, obligation-schema, and verifier-engine versions;
- the original equation and canonical normalized input;
- exact substitutions, assignments, residuals, or modular evidence;
- certificate scope and creation timestamp;
- a SHA-256 integrity checksum.

The SHA-256 value detects edits. It is **not** a digital signature, proof of authorship, or a substitute for replay. Judges can download a certificate and independently run:

```bash
cd frontend
npm run replay-certificate -- path/to/prooflab-certificate.json
```

## Exact rational search

### Choose each variable's domain before searching

Both General Diophantine interfaces expose an independent domain for `n`, `x`,
and `y` before **Run Search**:

| Choice | Allowed values |
| --- | --- |
| Integers (ℤ) | Reduced denominator equals 1, including zero and negative integers. |
| Rational non-integers (ℚ ∖ ℤ) | Exact reduced fractions with denominator greater than 1; integers and zero are excluded. |
| Rationals including integers (ℚ) | Both integers and non-integer rational numbers. |

For example, enter the following equation with explicit denominator parentheses:

```text
y^2 = 1 + (36*n^3 + 54*n^2 + 27*n - 58)/(x*(6*n+3+x)^2)
```

Choose integers for `n` and `x`, rational non-integers for `y`, and enable
**Require gcd(n, x) = 1**. The coprimality control is available when both `n`
and `x` are integers. A **Complete range search** with `n` in `[0, 15]`, `x`
in `[-150, 20]`, and `y` in `[-1, 1]` returns exactly `y = -695/756` and
`y = 695/756`, both at `n = 13, x = -144`. This works even at H = 1: the
solver finds every rational `y` root directly, so H does not limit its
numerator or denominator. Both signs satisfy
the original equation exactly. The denominator poles `x = 0` and
`6*n + 3 + x = 0` are excluded.

The API accepts `n_domain`, `x_domain`, and `y_domain`, each with the value
`integer`, `rational` (strictly non-integer), or `all`, plus optional
`coprime_nx=1`. Supplying any coordinate domain opts into this contract:
omitted coordinate domains default to `all`, and the old tuple-wide
`point_type` and `n_denom` no longer override the coordinate choices. Requests
with no coordinate-domain parameters retain the legacy behavior. Invalid
domains or incompatible coprimality choices return a structured error.

History, shared links, and exported reports retain the selections and search
coverage. Loading a General example or shared link lets the user review the
settings before running it.

### Adjustable y interval and exact value bounds

The General Diophantine interface starts with **y minimum = 1** and
**y maximum = 1.10**. Both endpoints remain editable. Loading an explicit
example, shared link, or saved search restores its own bounds; editing an
equation or rerunning a search preserves the user's current bounds.

In Complete range search, bounds constrain the **value of the coordinate**.
For example, `21/20 = 1.05` lies inside `[1, 1.10]`, regardless of the sizes
of its numerator and denominator. Decimal endpoints are converted to exact
rationals: `1.10` is exactly `11/10`, with no binary floating-point rounding.
All three bounded coordinate intervals accept integers, decimals, fractions,
and scientific notation such as `-1e20` and `1e20`. Integer domains enumerate
only integers inside the interval: `[0.1, 2.9]` contains integer candidates
1 and 2, while `[0.1, 0.9]` contains none. Endpoints are inclusive.

The default positive interval is an adjustable filter, not an assertion that
all solutions have y in that interval. The coprime example `695/756` above
is approximately `0.9193`, so finding it requires changing the y interval
to include that value, such as `[-1, 1]`. Coprimality and the chosen number
domains continue to apply after filtering by the exact value interval.

General Discovery mode also accepts exact decimal/fraction y endpoints for
the engines that use a y interval. Its n/x bounds retain their existing integer
input contract, and its solved-coordinate scope remains the discovery scope
described below. The default Complete range search enforces all entered bounds.

### Mathematical input and denominator interpretation

The general parser accepts juxtaposition such as `36n`, `x(n+1)`, and
`(n+1)(x+1)`. A juxtaposed product immediately after `/` is grouped as one
denominator. For example, the input

```text
y^2 = 1 + (36n^3 + 54n^2 + 27n - 58)/x(6n+3+x)^2
```

is interpreted as

```text
y**2 = 1+(36*n**3+54*n**2+27*n-58)/(x*(6*n+3+x)**2)
```

The interface shows **Interpreted equation** before searching when this
denominator grouping is used. It preserves the original input and records the
interpreted equation in the result metadata and exports. Explicit multiplication
keeps its existing arithmetic meaning: `1/x*(x+1)` means `(1/x)*(x+1)`, while
`1/x(x+1)` means `1/(x*(x+1))`. Explicit denominator parentheses remain a clear
way to specify the intended equation.

Both solver sections provide **Paste LaTeX**. In General Diophantine mode,
conversion loads the full equation into the equation field without starting
a search or changing the selected domains and coordinate bounds. Ordinary
arithmetic and supported LaTeX, including fractions such as
`\frac{36n^3 + 54n^2 + 27n - 58}{x(6n+3+x)^2}`, use the same multiplication
and denominator rules as directly typed equations. Conversion preserves
the original denominator exclusions and exact numeric literals.

`POST /api/from_latex` accepts a JSON object with a `latex` string and
`mode: "gen"` or `mode: "ec"`. Invalid input returns a structured JSON error.
The interface distinguishes invalid input, HTTP failures, malformed service
responses, and connection failures, while retaining the pasted text so it
can be corrected or retried.

`POST /api/normalize-equation` accepts `{"eq": "..."}` and returns
`normalized_equation` and `input_normalization` without starting a search.
The solver's `start` and `done` events include the same fields. Malformed input
produces a structured parse error. Scientific literals stay intact, and original
denominator poles are preserved through normalization and later cancellation.

Deploy the frontend and backend changes together. The main app requires the
solver's start event to confirm the requested domains, coprimality, and bounded
search mode before accepting results, so an older backend cannot silently
ignore the selections or the coordinate bounds.

### Complete range search (default)

This mode accepts polynomial and rational-polynomial equations with rational
coefficients. The API selects it with `search_scope=bounded` and explicit
variable domains. All three entered value intervals are inclusive and apply
to every returned point, including the coordinate solved by exact root finding.

For `n,x` integer and `y` rational, the engine enumerates **every integer n/x
pair in the chosen intervals** and finds every rational y root exactly. There
is no floating-point root approximation and no H restriction on n, x, or a
finite y root. If another coordinate is the only one that permits fractions,
the adaptive plan solves that coordinate instead. For each tested pair, finite
rational roots are complete, including roots with numerators or denominators
much larger than H. A completed search with no free rational fibers therefore
returns the whole solution set inside the entered box and selected domains.

Large ranges are lazy and searched in expanding shells: small absolute integer
values on **all** axes are visited first. Widening symmetric intervals does not
move the search to an enormous negative starting row or leave one coordinate
waiting for an entire inner interval to finish. For example, the pair
`n=13, x=-144` is reached within the first 83,000 assignments even with both
integer intervals set to `[-10^13, 10^13]`. This improves discovery order;
the full box still contains more than `4*10^26` integer pairs.

When two or more coordinates permit rational values, the scanned rational
coordinates use the displayed projective height bound `max(|p|,q) <= H` for
reduced `p/q`. A finite value interval alone contains infinitely many rational
numbers. Increase **H as well as the value intervals** to extend that finite
scope. Exact finite roots of the solved coordinate remain exempt from H.
Coordinates absent from the equation are enumerated too: every integer in
their interval, or every fraction in their interval at height <= H. A solved
coordinate that becomes free on an identically-zero fiber follows the same
finite enumeration rule. No representative is silently substituted for the
promised enumeration.

Every output satisfies the selected domains, exclusions, optional coprimality,
and the original equation exactly. Original denominator poles are retained
even through cancellation or nested division. For example, `(x-1)/(x-1)`
still excludes `x=1`, and `1/(1/x)` still excludes `x=0`. Recognized curve
families and elliptic seed catalogs do not replace the bounded grid.

The main app always continues bounded searches automatically in saved batches.
A request's time, assignment, or result budget ends that batch, and
the next batch resumes at its exact checkpoint. There is **no overall duration,
assignment, or result cap** in this mode. A partial set is never labeled
complete, including when a root evaluation fails or the browser stops the
stream. The API reports:

| Field | Meaning |
| --- | --- |
| `complete` | This request checked the entire advertised finite scope from its origin. A resumed suffix alone cannot certify its earlier prefix. |
| `full_box_complete` | The scope finished and no coordinate was restricted by a rational-height cutoff. |
| `rational_height_variables` | Coordinates whose scanned or free rational values are restricted by H. |
| `candidate_pairs`, `candidate_pairs_checked` | Total projection assignments and fully checked assignments, including any absent coordinates. In a resumed request, the checked count is the checkpoint position and includes the client's claimed prefix. |
| `candidate_pairs_exact`, `candidate_pairs_checked_exact` | The same counts as decimal strings, preserving exact integers beyond JavaScript's safe numeric range. |
| `stop_reason` | Continuous batches use `chunk_time`, `chunk_results`, or `chunk_assignments`; these request another batch. A solver failure uses `search_error`. Single-request mode retains `time_limit` / `solution_limit`. |
| `scope_exhausted` | A resumable request reached the end of the scope. The client must also have a contiguous saved chain from the origin to claim overall completion. |
| `next_cursor`, `chunk_start_cursor` | The opaque next position and the exact cursor that started this batch. Save the next cursor atomically with the batch's results. |
| `chunk_solutions`, `chunk_assignments_checked_exact` | Results and fully checked assignments in this batch alone. |
| `chunk_made_progress` | Whether the batch advanced an assignment or a root within an assignment. A client must pause, not spin, if a nonexhausted batch cannot advance. |

For the mixed-domain example above, a completed single request has
`complete=true`, `full_box_complete=true`, and `rational_height_variables=[]`.
For a multibatch job, the browser or worker computes these aggregate coverage
flags after verifying its complete chain of committed batches. Bounds can be
widened to include any desired finite n/x coordinates. Completion of a finite
box is not a claim that all solutions in unbounded integer or rational space
have been found.

### Continuous searches and durable progress

In the main app, Complete range searches always continue automatically and save
progress. Older links containing `resumable=0` and saved settings containing
`genContinuous=false` cannot turn them back into a capped single request. The
equation, domains, exact bounds, height, coprimality, and zero exclusions are
preserved when those older settings are loaded. The result setting controls
**results per batch**; the accumulated result count is unlimited. Batches default to 20 seconds,
250,000 projection assignments, and 2,000 solutions; whichever budget is
reached first creates a continuation. A checkpoint includes the root position
within an assignment, so a batch may end between two valid rational roots
without losing or duplicating either one. Resumption seeks directly to the
saved position; it does not scan the already completed prefix again.

Results and the continuation cursor are committed together in IndexedDB.
Only a bounded recent preview is kept in the live table. Saved batches remain
available for selection and export, without retaining every result in React
memory. A dropped connection retries the uncommitted batch from its saved
checkpoint, with backoff capped at 30 seconds. Connection failures keep retrying
until the connection recovers or the user pauses; there is no limit on the number of retries.
Explicit solver errors or storage failures pause the job and preserve its last
successfully committed batch. Reloading the page offers **Resume** rather than
starting expensive work automatically.
The job keeps its original exact equation, value bounds, and domain selections;
changing these settings creates a new search.

If an older tab shows **The server time limit was reached**, reload `/app` and
start the search again with the same intervals. A pre-update single-request
search did not save resumable checkpoints; its partial result count is not a
proof that the selected box contains no solutions. Newly started Complete
range searches use saved continuation automatically.

The browser must remain open and active to request further batches. Browser
storage capacity, clearing site data, and storage eviction still apply; the
interface requests persistent storage where supported. For work that should
continue with the browser closed, use the disk-backed runner below on a machine
that remains running. The app supplies a **worker configuration** download
with the current settings. This starts a separate worker job from the origin;
it does not pretend an isolated browser cursor contains the earlier results.

All-results CSV export streams saved batches to a file when the browser supports
direct file writing. Other browsers can export individual saved batches. The
disk-backed worker always streams all stored solutions to CSV. Ordinary table
reports describe the displayed preview; they must not be used as if they were
the full accumulated result file.

The Flask-only legacy interface retains its single-request behavior and links
to the continuous main app with the entered settings. API clients opt in with
`resumable=1`; existing clients without this flag keep their previous behavior.
The optional `batch_seconds` parameter accepts 1–30 and `batch_assignments`
accepts 1–1,000,000. `solution_limit` accepts 1–10,000 **per batch**. These bounds
protect individual web requests and do not limit the length of the chain.
Always keep the equation, intervals, domains, H, coprimality, and zero exclusions
unchanged when sending `resume_cursor`. The input fingerprint and cursor version
reject incompatible continuation after a settings or search-order change.
Cursors are positions, not signed proof of earlier computation: custom clients
must keep their own contiguous result/checkpoint history before claiming full
coverage. An input fingerprint does not authenticate a claimed prefix.

### Running continuously without the browser

The worker uses the same local parser, domain checks, and exact solver as the
web API. It does not need a running web server, a network connection, or a new
hosted database. Install the repository's Python requirements, then initialize
the included example (or use the configuration downloaded from the app):

```bash
python -m pip install -r requirements.txt
python search_runner.py init --config examples/coprime-rational-search.json --database search.sqlite
python search_runner.py run --database search.sqlite
```

The example selects integer n/x in `[-10^20,10^20]`, noninteger rational y in
`[1,1.10]`, and `gcd(n,x)=1`. Edit the quoted `y_min` / `y_max` strings before
initializing to adjust the y interval. All numeric input is stored as strings
to retain exact decimals and arbitrarily large integer bounds.

The runner has no overall time, assignment, or result cap. Every completed
batch commits its rows and exact cursor in one SQLite transaction. A crash,
Ctrl-C, or SIGTERM may discard only the current uncommitted batch; running the
same command again resumes the last committed checkpoint. A second worker
cannot advance the same database concurrently. The database accumulates
results on disk instead of accumulating them in memory. Solver errors or a
full/unwritable disk stop safely without claiming completion.

These commands inspect, export, and back up a running or paused job:

```bash
python search_runner.py status --database search.sqlite
python search_runner.py export --database search.sqlite --output solutions.csv
python search_runner.py backup --database search.sqlite --output search-backup.sqlite
```

CSV export includes every committed solution and writes
`solutions.csv.metadata.json` with the exact settings and aggregate coverage
flags from the same database snapshot. Backup produces a consistent, portable
SQLite file that can be resumed on another machine with the same solver version.
Use the backup command when copying an active job; copying only the main file
while SQLite has a live write-ahead log may omit recent commits. Existing jobs,
exports, and backup files are never silently overwritten.

Optional `run` flags `--batch-seconds`, `--batch-assignments`, and
`--batch-results` change checkpoint frequency without changing the search
scope. `--max-batches N` is an explicit user-requested pause after N additional
batches; omitting it continues until completion or interruption. For unattended
work, run the command under your operating system's process supervisor on a
machine with sufficient disk space. This repository does not provision paid
workers or start jobs in the background after a browser closes.

### What a very large range means

For both integer axes in `[-10^20,10^20]`, the exact projection count is
`40,000,000,000,000,000,000,400,000,000,000,000,000,001` assignments. Continuous
execution removes forced termination at a batch's time or result budget; it
does not make exhaustive brute force of that box practical. Even at a
hypothetical billion assignments per second, the full scan would take about
`1.27 × 10^24` years. The displayed scope count is informational and does not
block a continuous search or restrict how far its saved position can advance.

The engine prioritizes small coordinates and finds all rational roots exactly
for each checked assignment, but cannot promise that a solution exists inside
an arbitrarily chosen y interval. Partial searches returning no points do not
prove the box empty. Rational scan/free coordinates still require their finite
height scope H; removing execution caps cannot exhaust the infinitely many
rationals in a value interval.

### Discovery engines and finite scope

Select **Discovery search** to retain the complementary projection and curve
engines below. API requests with `search_scope=discovery`, or without
`search_scope`, retain this behavior. Discovery mode can solve a coordinate
outside its displayed interval and reports the scope of its particular engine.
Absent variables and identically-zero fibers use admissible representatives
in this mode.

- **Integer search** retains the vectorised engine when all three domains are integers.
- **Exact mixed/rational search** scans two coordinates in their selected domains, chooses a third coordinate, and finds its rational roots exactly. A scanned integer coordinate covers every integer in its configured interval, independently of H. A scanned rational coordinate uses reduced fractions `p/q` in its interval with projective height `max(|p|, q) ≤ H`; non-integer selections exclude denominator 1. Roots must satisfy the solved coordinate's domain too.
- **3-way deep** repeats the exact projection with each feasible active coordinate as the unbounded solved coordinate. Thus any one coordinate can be arbitrarily large while the other two remain in the displayed scan scope. A projection with an empty scan domain is skipped; other feasible projections still run. Integral `y` values can be prioritized when the selected domain permits them.
- **Birational normalizer** detects exact surfaces of the form `y² = (λt+z)² + R(z)/t`, where `z` is affine in `n`, `t` is affine in `n,x`, and `R` is cubic. It searches the smaller coordinates and maps them back to original rational values of unrestricted height.
- **Automatic curve classifier** distinguishes genus-zero, genus-one, rational-function, and higher-genus hyperelliptic models, records symbolic singularity conditions, and reports whether an exact deep model is available.
- **Polynomial cubic fibers** use the exact scaling `X=a·x, Y=a·y` to transform `y²=a·x³+b·x²+c·x+d` into monic Weierstrass form.
- **Rational-root quartics** use `u=1/(x-r), v=y/(x-r)²` to transform a quartic fiber with rational root `r` into a cubic Weierstrass model.
- **Native Mordell–Weil expansion** converts each nonsingular normalized fiber to `Y² = X³ + a₂X² + a₄X + a₆`, applies the exact rational group law, and maps generator multiples back.
- **eqref{1.71} family engine** recognizes `y²=(36n³-19-12xn)²-(2x)³` in every point-domain mode, including **ℤ fast**. It exactly replays the 62 published nontrivial integer seed triples inside the requested `n/x` intervals and expands their fixed-`n` elliptic fibers through bounded Mordell–Weil combinations and every translate by the exact order-three section `T=(0,36n³-19)`. Catalog and generated points are labeled separately and linked to their source. Once that bounded family scope and its compact affine scan finish, the request terminates instead of falling through to redundant generic projections, so coordinate intervals such as `±10¹³` do not consume the server timeout.
- **Optional SageMath 2-descent** asks a local Sage installation for Mordell–Weil generators, torsion points, 2-Selmer information, and lower/upper rank bounds with probabilistic large-prime tests disabled.
- **Optional 3-descent** requests a 3-Selmer rank through SageMath when a licensed Magma runtime is configured. Absence of Magma is returned as `unavailable`, never silently promoted to a proof.
- **Elliptic-fiber certificates** record the exact map, Weierstrass coefficients, discriminant, nonsingularity, reported curve points, attributed descent evidence, and a canonical SHA-256 digest.

The solved coordinate has no magnitude bound. For example, a linear equation can return an 80-digit rational coordinate even when its displayed interval is small; Python integers, `Fraction`, and SymPy's exact rational polynomial routines are used throughout. Linear and quadratic roots have dedicated exact paths, while higher-degree polynomials use exact rational-root factorization. Rational-polynomial equations are combined over a common denominator, solved through the exact numerator, and checked against the original denominator so poles never become false solutions. Every candidate is independently substituted back into the original equation before it is streamed.

A completed projection run covers the displayed integer intervals and rational height bounds for the enumerated coordinates and every admissible rational root of the solved coordinate. Identically-zero fibers and absent variables are represented by admissible witnesses rather than enumerating every free value. All candidate sources, including birational and elliptic expansions, apply the selected coordinate domains and optional coprimality before emitting results. The eqref{1.71} catalog replay is exhaustive only for the embedded published rows inside the displayed `n/x` intervals. Birational, Mordell–Weil, Sage-generated, and eqref{1.71} lattice results extend the scan scope but remain candidate generation. Rank equality is displayed only when an attributed external descent reports matching lower and upper bounds. Certificate replay independently checks payload integrity, discriminants, nonsingularity, and point membership, but does not re-prove SageMath or Magma's descent computation. Timeouts and result caps are reported as incomplete; completion of a finite search is not a global non-existence proof.

The `EXACT MAP` classification badge is interactive. It opens the verified forward and inverse substitutions, Weierstrass model, torsion section, discriminant and validity condition when those fields are available, together with the map's scope and provenance.

The solver UI exposes `Off`, `Native`, `Auto`, and `SageMath` deep-engine modes plus a bounded generator-multiple depth. `Auto` uses Sage when available and otherwise falls back to the native exact group law. To select a non-default Sage executable:

```bash
export DIOPHANTIX_SAGE_EXECUTABLE=/path/to/sage
```

Runtime capabilities are available from `GET /api/solver-capabilities`.
`POST /api/classify-curve` classifies an equation before a search, and
`POST /api/solver-certificate/replay` replays the exact assertions in an
exported elliptic-fiber certificate.

Run the focused backend suite with:

```bash
python -m unittest discover -s tests -v
```

## Local development

### 1. Clone and install

```bash
git clone https://github.com/JAgbanwa/Diophantix.git
cd Diophantix/frontend
npm ci
cp .env.example .env.local
```

Set at minimum:

```dotenv
OPENAI_API_KEY=your_server_side_api_key
OPENAI_PROOFLAB_MODEL=gpt-5.6
```

Never expose the key with a `NEXT_PUBLIC_` prefix.

### 2. Flask solver backend

The focused ProofLab flow is a native Next.js page and route handler. The solver uses Flask:

```bash
cd ..
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Then configure `FLASK_INTERNAL_URL=http://127.0.0.1:5001` in `frontend/.env.local`.

### 3. Run

```bash
cd frontend
npm run dev
```

Open <http://localhost:3000/prooflab> or <http://localhost:3000/app>.

## Production configuration

The production Vercel project needs these encrypted environment variables:

```dotenv
OPENAI_API_KEY=...
OPENAI_PROOFLAB_MODEL=gpt-5.6
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
PROOFLAB_RATE_LIMIT_SALT=...
PROOFLAB_REQUEST_LIMIT=12
PROOFLAB_DAILY_REQUEST_LIMIT=750
```

The root Vercel configuration checks filesystem/native Next functions before the legacy Flask `/api/*` catch-all. A regression test locks this ordering so `/api/prooflab` cannot silently become a Flask 404 again.

The health endpoint distinguishes:

- `connected` — GPT-5.6 is configured and no recent model failure is recorded;
- `unconfigured` — the endpoint works but `OPENAI_API_KEY` is missing;
- `temporarily_unavailable` — a recent model request failed transiently;
- endpoint unreachable — detected by the browser when the route itself cannot be reached.

In production, the Upstash REST limiter enforces per-address windows and a project-wide daily request budget across serverless instances. Without Upstash, a process-local limiter is used for development and the health response reports that managed limiting is absent. Set OpenAI project spend/rate limits and alerts in the OpenAI dashboard as an additional operational control.

## Verification

Run the complete local gate:

```bash
cd frontend
npm run verify:prooflab
```

It includes:

- 28 deterministic and randomized verifier/contract tests;
- 250 randomized parser/evaluation cases;
- 80 randomized certificate replay/tamper cases;
- 120 differential polynomial checks against SymPy;
- prompt-injection, parser-budget, unsupported-division, and route-precedence regressions;
- scoped ESLint and a deterministic `next build --webpack` production build.

GitHub Actions also installs Chromium and exercises the judge journey with Playwright. A second workflow runs against every successful deployment and daily, calling the actual deployed health endpoint, all three golden paths, certificate replay, and adversarial mode.

### Model extraction and attack-planning evaluations

Deterministic tests are intentionally separate from GPT extraction evals. `frontend/evals/claim-extraction.json` contains **60 task-specific claims** across:

- valid and false identities;
- concrete assignments;
- non-existence claims;
- ambiguous/unsupported mathematics;
- side conditions;
- prompt injection and attempted status forgery.

Run the full GPT-5.6 evaluation and write an evidence file only after a real run:

```bash
cd frontend
OPENAI_API_KEY=... npm run eval:prooflab -- --write
OPENAI_API_KEY=... npm run eval:attacks -- --write
```

The 12-case attack corpus separately measures raw plan relevance, useful-strategy coverage, and post-policy safety across identities, non-existence claims, assignments, side conditions, and unsupported proof prose. Model mistakes remain visible in the report; deterministic filtering must still keep post-policy safety at 100%.

Reported metrics are schema validity, claim-type accuracy, authoritative-equation preservation, assumption recall, variable extraction accuracy, unsupported-case accuracy, attack relevance, deterministic post-policy safety, latency, token use, and forbidden proof-status fields. No metric is fabricated: absent result files mean the full baselines have not yet run and no score is claimed. This follows OpenAI's guidance on [task-specific evals](https://developers.openai.com/api/docs/guides/evaluation-best-practices) and [preventing schema/type divergence](https://developers.openai.com/api/docs/guides/structured-outputs#avoid-json-schema-divergence).

## Reliability and security

- OpenAI calls and keys stay server-side.
- Requests have byte and field-length limits.
- Model calls use bounded output, a timeout, and transient retry handling.
- Production supports a managed per-address limiter and daily AI budget.
- Every request receives an `X-ProofLab-Request-Id` and structured server log event.
- Mathematical expressions use a small allow-list grammar; arbitrary JavaScript is never evaluated.
- Exponents, polynomial terms, variables, modular assignments, and bounded searches have hard budgets.
- Division is rejected instead of hiding denominator side conditions.
- Content Security Policy, frame, MIME, referrer, and permissions headers protect `/prooflab`.
- A failed search is never described as proof.
- Dependency CI fails on high/critical advisories. The latest locked-tree audit and remediation record is in [`docs/DEPENDENCY_SECURITY.md`](docs/DEPENDENCY_SECURITY.md).

## Educator mode and impact evidence

Educator mode turns each golden case into a guided prompt: learners classify the evidence before revealing the verifier's decision. Investigations can be shared by URL or exported as a Markdown classroom worksheet.

The intended learning outcome is specific: learners should improve at distinguishing a counterexample, bounded search evidence, a symbolic identity, a modular proof, and an unresolved claim. A small user study protocol for 3–5 students or educators is ready in [`docs/USER_TESTING_PROTOCOL.md`](docs/USER_TESTING_PROTOCOL.md). Results and quotes must be recorded only after real sessions; this repository contains no invented traction.

## Current limitations

ProofLab is not a universal theorem prover. The current certificate language does not cover:

- rational functions or denominator side conditions;
- inequalities, positivity, coprimality, or divisibility as formal constraints;
- induction, infinite descent, algebraic number fields, or elliptic-curve descent;
- completeness of a parameterization;
- formulas that depend on other target variables;
- arbitrary natural-language proofs;
- Lean, Coq, or Isabelle kernel certificates.

The literature-status registry is deliberately finite and manually reviewed. A missing card does not imply that a problem is unknown, and every dated entry must be rechecked against its linked sources as mathematical knowledge changes. For parameterized families such as sums of three cubes, the family label also does not replace instance-specific research.

Unsupported claims receive `UNKNOWN` plus concrete reformulation guidance. A Lean/Coq export remains a stretch goal only after deployment, evals, and user testing are solid.

## Existing Diophantix capabilities

The repository also contains the pre-existing Diophantix solver and exploration environment: integer/rational point search, polynomial and elliptic-curve modes, SSE streaming, plotting, arithmetic invariants, congruence experiments, export, history, themes, and multilingual UI. Those features are useful context, but they are not presented as Build Week work and are intentionally de-emphasized in the focused ProofLab navigation.

## OpenAI Build Week evidence

The pre-challenge baseline is immutable commit:

```text
81e3a229af489f2a81f97deeb1e32d2a3019681f
```

ProofLab, its GPT-5.6 workflow, exact verifier, certificates, adversarial mode, evals, classroom experience, deployment repair, and reliability work were added after that baseline. [`BUILD_WEEK.md`](BUILD_WEEK.md) lists the before/after boundary and submission evidence.

### How Codex contributed

Codex accelerated implementation and verification by tracing the deployed 404 to Vercel route precedence, refactoring the structured-output contract to Zod, expanding deterministic/fuzz/differential and browser tests, implementing certificate replay tooling, and tightening the focused judge flow. The human owner selected the project, defined the proof-status philosophy and contest strategy, reviewed product direction, and remains responsible for deployment credentials, final evaluation runs, user-study evidence, and submission claims.

Use `/feedback` in the Build Week Codex task and place the resulting session ID in the Devpost submission. Do not invent or copy a session ID into this repository.

## License

MIT. See [`LICENSE`](LICENSE).
