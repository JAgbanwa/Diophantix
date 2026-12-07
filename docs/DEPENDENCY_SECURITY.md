# Dependency advisory record

Checked on 2026-12-07 with `npm audit`.

## Resolved while adding per-variable domains

The existing audit gate reported advisories during validation of the domain
selector changes. Compatible updates resolved them:

- Raised Next.js and `eslint-config-next` to the 16.4.5 minimum.
- Raised Zod to the 4.6.6 minimum and the Sharp override to 0.35.5.
- Refreshed affected transitive dependencies with `npm audit fix` within the
  supported dependency tree, including cross-spawn, brace-expansion,
  source-map-js, and typescript-eslint.

No forced upgrade or weakening of the audit gate was used. The existing
frontend lint, unit, differential, build, and browser checks validate the
updated dependency tree alongside the solver changes.

## Historical Build Week pass (2026-07-20)

- Updated Next.js and `eslint-config-next` from 16.2.6 to 16.2.10.
- Updated Playwright to 1.61.1, removing the high-severity browser-download advisory introduced by the older test runner.
- Overrode PostCSS to 8.5.20 within the supported major line, removing the runtime PostCSS/Next advisory without using `npm audit fix --force`.
- Updated compatible transitive Babel and `js-yaml` packages with `npm audit fix`, removing the remaining development-tool advisories without a major-version override.

## Remaining advisories

The locked tree currently reports **zero known vulnerabilities**. `npm run audit:ci` still fails on any future high or critical advisory, and the complete audit is re-run before the immutable submission tag.

This is a point-in-time registry result, not a guarantee that new advisories will not be published later.
