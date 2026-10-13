# Roster/admin implementation plan

Goal: satisfy #37 within the two owned React components and new roster-prefixed helpers, preserving credential/header contracts and Rosharan styling.

Root causes: whole-roster replacement discards failed faction snapshots; errors are hidden; HTTP failures and missing member arrays are accepted as empty results; loading hides useful data; permission writes overlap and optimistic rollback is not authoritative.

- [x] Add meaningful node:test regressions for partial initial failure, retained snapshots on refresh failure, failed-only retries, independent/overlapping loads, HTTP vs Torn errors and malformed payloads.
- [x] Implement `src/lib/roster-state.ts` with per-faction snapshots/loading/error/timestamp and a synchronous in-flight guard; implement `roster-client.ts` for checked API decoding; share a React hook/status display through roster-prefixed files.
- [x] Update RosterView with per-faction freshness, incomplete/stale count explanation, failed-only retry, faction selection and retained search/sort during refresh.
- [x] Add permission regressions for immediate duplicate writes, delayed failure after success, authoritative server mismatch, uncertain write/read failure and independent member updates.
- [x] Implement `roster-permissions.ts`: synchronous per-member lock, optimistic overlay, authoritative read after every write, persistent feedback, blocked uncertain controls until recheck; refresh and writes must not overlap.
- [x] Update AdminPanel with retained faction data, permission readiness/error/recheck, pending controls and inline persistent feedback, plus refresh/retry controls.
- [x] Run focused regressions, limiter-backed Astro check/build and fixture-based render/browser checks without database or real Torn credentials; stop any server; review diff and commit branch.

Validation uses `node --import tsx --test tests/roster-admin/*.test.ts`; no test dependencies/package edits. Heavy install/check/build uses `/tmp/rosharan-orca-wave1/run-check.py`. Official Astro framework and styling guides read before editing. No API routes, auth, environment files, shared styles, database or dependency changes. Worker executes inline without nested delegation as explicitly instructed.
