# Dependencies and CI Implementation Plan

**Goal:** Remove the audited vulnerable production resolutions and provide repeatable PR verification without production credentials.
**Architecture:** Keep Astro 7 and React 19, update supported compatible releases and lock transitive patches. Discover Node test files recursively through one Node+tsx runner; CI additionally migrates a disposable Postgres and exercises built standalone servers at `/` and `/palanaeum` with Chromium.
**Spec:** Dispatched dependencies stream, GitHub #9 and bounded #40 scaffold.
**Constraints:** Only package/lock/tsconfig, .github, scripts/run-tests.mjs, tests/ci and tests/helpers, and stream plan/report edits; no app/Docker/env changes; no real DB/Torn keys; Node22 compatibility.

- [x] Reproduce baseline audit and clean install; inspect official upgrade and advisory sources.
- [x] Add runner regressions for nested TS/JS discovery, helper exclusion, missing/empty selections, and failing-child exit propagation; observe failures before implementing.
- [x] Upgrade Astro/Node adapter within current majors and refresh compatible transitive patches; retain React integration major unless compatibility requires change; introduce Playwright only for disposable browser smoke.
- [x] Implement shared `npm test`, `check`, `verify`, `test:db`, `test:smoke`, and `audit:prod` scripts and commit lockfile/runner early; notify coordinator of chosen command.
- [x] Add migration idempotence/schema checks and local-only disposable DB safety guard; prove guard rejection without connecting.
- [x] Add PR CI, scheduled production audit, npm/actions Dependabot; use Postgres service and dummy secrets, least-privilege read permissions, root/subpath build matrix.
- [x] Verify fresh npm ci, full discovered suite, audit, Astro check, root/subpath production builds, disposable migrations and Chromium smoke (auth boundaries, icons, chart fixture, malformed Host and base boundary), then clean fixtures.
- [x] Record advisory reachability, exact verification evidence, commits and remaining acceptance gaps; commit report and send worker_done once.

## Review focus
Test runner must fail on empty/missing selections and preserve nonzero exits; helper files must not be tests. Integration fixtures must reject non-local/non-test DBs. Servers must be torn down on failure. Subpath prefix lookalikes must never route as a valid base. Browser checks must not accidentally call Torn or external origins.
