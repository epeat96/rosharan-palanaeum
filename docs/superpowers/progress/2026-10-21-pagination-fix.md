# Initial search debounce pagination fix — 2026-10-21

## Scope and source

- Isolated branch: `epeat96/audit2-pagination-fix`.
- Canonical integration base: `ddaea53e12bc87977eef33b001ff8de1ba215a56`.
- Existing raw regression: `79c06c86b26b9897bf5da1f1b6ffd3f538b36235`.
- Owned test commit: `e83bd4975ca9731564f9456375a7ca678fe9d4d8`.
- Owned source commit: `20d1b154d7b7ba1449a7a8e647c78248c2dbf358`.
- Read repository `AGENTS.md` and consulted the required [Astro framework component guide](https://docs.astro.build/en/guides/framework-components/).
- Used systematic debugging, test-driven development and verification before completion. No nested workers.

## Root cause

Both components initialize `search` and applied `query` to the empty string, but schedule a search timer on mount. If the first response arrives and the user selects page two before 300 ms, the initial callback applies the same empty query and unconditionally resets pagination. `RawEventsPanel` replaces its cursor array with `[null]`, changing the fetch dependency even though the query did not change; `ReportHistory` changes offset 25 back to 0. The subsequent page-one request replaces the selected page.

The same unconditional reset also affects search edits whose trimmed value equals the applied query. This is a query-change detection defect in the debounce effects, rather than a cursor, API, authentication or response-generation defect.

## RED evidence before implementation

Using an untracked symlink to the integration worktree's existing dependencies:

```sh
RAW_PAGINATION_BROWSER=1 npm test -- tests/integration-final/raw-pagination.test.ts
```

1. At the canonical base, the original test failed: `the already-selected page must survive initial debounce completion`, actual row-51 count 0, expected 1 (0 pass, 1 fail).
2. Added real React/Chromium cases for raw and saved-report pagination without changing the original test. Before touching product code, all three tests failed at the intended selected-second-page assertion (0 pass, 3 fail).
3. The history case loaded report 26 at offset 25 before releasing the held initial timer; its selected report disappeared exactly like raw row 51.

The fixture bundles the real components and `apiFetch`; synthetic fetch responses and controlled 300 ms timers keep it offline and make ordering deterministic. It aborts browser network routes, uses no product authentication bypass, and launches no server or database.

## Minimal fix and GREEN evidence

In each search effect, return early when `search.trim() === query`, and include `query` in the effect dependencies. An unchanged search no longer schedules a pagination reset; a genuinely changed search keeps the existing 300 ms timer and reset. Existing effect cleanup cancels superseded or unmounted timers. Fetch effects, abort checks, response generations, archive CAS, session behavior and identity boundaries are unchanged.

```sh
RAW_PAGINATION_BROWSER=1 npm test -- \
  tests/integration-final/raw-pagination.test.ts \
  tests/war-ui tests/war-controls \
  tests/sessions/client-state.test.ts tests/sessions/api-client.test.ts
```

Result: **89 tests, 88 pass, 0 fail, 1 skip**, exit 0. The skip is the existing opt-in `real PostgreSQL keyset preserves timestamp ties, literal search and faction boundaries` test, requiring `RUN_RAW_EVENTS_POSTGRES=1`; it was not enabled or modified.

All three Chromium cases passed. The added cases verify initial and whitespace-equivalent query page retention, delayed genuine search application, normalized query with first-page cursor/offset reset, superseded timer cancellation, retention for an unchanged nonempty applied query, and pending timer cancellation on unmount. The focused existing suite also passed current-context and stale session-response generation checks, account-switch isolation, workflow races and raw-handler query/cursor boundaries. `git diff --check` passed before committing.

## Handoff, cleanup and limits

Exact immutable test and source commits were sent early through Orca to integrator dispatch `ctx_33758696b70d` and the parent was notified for independent narrow-diff review. Parent review and canonical adoption remain coordinator responsibilities.

The temporary `node_modules` symlink was removed after checks; its target was reused read-only, with no installation or dependency edits. Browser instances close in `finally`. No dev server, database, environment file, build, deployment, issue, push or real Torn request was used. No broad suite, product browser fixture, build, CI or image work was run here because the integrator owns that validation. The browser regressions are opt-in via `RAW_PAGINATION_BROWSER=1`, matching the pre-existing test gate; that flag was enabled for every reported regression run.
