# Base client product review R4 — 2026-10-13

Implemented in isolated Orca worktree `audit-18-base-client-review`, based on assembled integration `d69a52f7e340b10165cf9224b219592d8493f5cc`. Task `task_8c0b42303f7a`, dispatch `ctx_b28bd133d89f`. Coordinator owns review and integration.

## Scope and diagnosis

The five owned clients used `BASE_URL === '/' ? '' : BASE_URL` followed by a leading-slash path. A trailing base therefore produced a doubled separator. Reused existing `warControlsUrl` from `src/lib/war-controls-state.ts` without editing that helper or duplicating its normalization.

Changed only URL construction in AuthGate, ApiKeyManager, GuideControls, GuideEditor and UserProfile. Covered AuthGate login, key replacement login, both logout callers, `/api/users/me`, guide creation POST, Add New Guide link and saved-guide navigation. Request methods, headers, bodies, response contracts, authentication state/storage behavior and styling are preserved. No middleware, api-client, WarReport, application pages, existing tests, roster implementation or dependency files were changed. Optional R5 remains outside this delivered fix.

Read repository AGENTS.md, the wave plan and `/tmp/rosharan-orca-wave1/review-product.md`. Consulted official [Astro routing](https://docs.astro.build/en/guides/routing/), [framework components](https://docs.astro.build/en/guides/framework-components/), and [Astro components](https://docs.astro.build/en/basics/astro-components/) guidance for the fixture and client routing. Used Orca orchestration, systematic debugging, TDD and verification workflows; no nested worker was started as instructed.

## Evidence before the fix

1. `python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm test -- tests/base-client-review` failed as expected: **15 tests, 10 passed, 5 failed**. Each trailing-base component case failed with a doubled path, including `/rosharan-palanaeum//api/auth/login`; root and nontrailing cases passed.
2. Started the isolated fixture with `NODE_ENV=development BASE_PATH=/rosharan-palanaeum/ node_modules/.bin/astro dev --root <absolute fixture path> --host 127.0.0.1 --port 4518 --background` through the shared limiter. `BASE_PATH=/rosharan-palanaeum/ node tests/base-client-review/browser-check.mjs`, also limited, submitted the actual hydrated AuthGate form and failed **404 vs 200**, capturing exactly `/rosharan-palanaeum//api/auth/login`.
3. An initial fixture launch with a relative `--root` timed out because Astro's background child reinterpreted that root from its new working directory. Changed the test runner to an absolute root; no production source workaround was introduced. Added UTF-8 metadata to the fixture before the final reproduction to avoid a fixture-only hydration mismatch.

## Evidence after the fix

Environment: Node **v24.15.0**, installed Astro **7.3.8**. All installs and heavy checks used `/tmp/rosharan-orca-wave1/run-check.py` and its shared three-slot limiter.

- `npm ci --ignore-scripts`: exit 0; 453 packages added. npm reported four moderate advisories; dependency remediation belongs to the coordinator's dependency workstream and no audit clearance is claimed here.
- `python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm test -- tests/base-client-review`: **15 passed, 0 failed, 0 skipped**.
- `python3 /tmp/rosharan-orca-wave1/run-check.py -- node tests/base-client-review/run-browser.mjs`: **exit 0 for all three bases** (`/`, `/rosharan-palanaeum`, `/rosharan-palanaeum/`). Each fresh browser context starts with no JWT or cached verification, submits the real AuthGate form with dummy key `0123456789abcdef`, gets the unchanged successful login JSON, receives a real HttpOnly JWT cookie from the production login handler, and reloads to a server-authenticated fixture. Actual UserProfile Leave then posts to the production logout handler, removes the cookie/storage and reloads to the login form. Canonical root/subpath request URLs are asserted. The production middleware runs in the fixture.
- The only external-service replacement is a fixture-config Vite alias for Torn's module, validating the dummy credential and expected HTTPS upstream URL before returning a family-member fixture. No real Torn network request or database was used. This is real client-to-local-HTTP routing and real session issuance, not a preinstalled-session fixture.
- `python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm run check`: exit 0; **0 errors, 0 warnings, 14 hints** across 165 files (existing deprecation/unused-import hints).
- `python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm run build`: exit 0, server build complete. Existing astro-icon warning: no `src/icons` directory. This is a compile check, not production deployment or production-secret validation.
- `git diff --check`: exit 0. Reviewed the complete production diff: only existing URL construction and helper imports changed.
- Background fixture servers stopped with `astro dev stop` in the runner's `finally` for every base. Final `astro dev status --root <absolute fixture path>` reports no running dev server.

## Full-suite integration findings

`python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm test` exited 1: **240 tests, 225 passed, 5 failed, 10 skipped**. All 15 new client tests passed within that run. The five failing tests and their server implementations are unchanged from this worktree's integration base and do not import the modified clients:

| Test | Failure |
| --- | --- |
| `tests/authorization/routes.test.ts` — admin derives target name/faction from server roster, ignoring body association | 500 instead of 200 |
| `tests/authorization/routes.test.ts` — admin does not invent an absent target and fails closed on unavailable rosters | 500 instead of 403 |
| `tests/imports/routes.test.ts` — attacks route reports RETURNING IDs and duplicates from persisted rows | 0 instead of 2 |
| `tests/imports/routes.test.ts` — revives route reports RETURNING IDs and duplicates from persisted rows | 0 instead of 2 |
| `tests/upstream/routes.test.ts` — family rosters retain successful JSON shape; non-member signed sessions are forbidden | 401 instead of 403 |

Reported those exact failures to the coordinator via escalation `msg_7c1ffc176f37`. Coordinator reply `msg_63f389ceb0c2` confirms they match known cross-stream fixtures already repaired by worker14's core commit `6877f29`, with coordinator-reported 282 total, 271 passing, 0 failing, 11 deliberate skips; that other commit was not integrated or independently rerun in this worker. No out-of-ownership test or server changes were made. Coordinator retains joined-head Node 22/CI and production acceptance checks; this isolated full suite is not claimed green. Database and opt-in broader production browser coverage remain skipped in that suite.

## Delivery limits

R4 mandatory login and retained owned URL normalization are resolved with red/green component and real login/logout HTTP evidence. R5 optional malformed roster defense was not included. No real credentials, `.env`, live data, deployment, push, merge, issue closure or nested worker was used. The coordinator receives the owned-file commit for review and integration; API-key storage redesign and verified-auth redesign remain deferred.
