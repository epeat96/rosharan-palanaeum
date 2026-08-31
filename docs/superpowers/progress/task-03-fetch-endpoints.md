# Task 3 — Modify Fetch Endpoints (Remove Direction Filters)

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Files to Modify
- `src/pages/api/war/fetch-attacks.ts`
- `src/pages/api/war/fetch-revives.ts`

## Steps
- [x] Step 1: Remove `filters=outgoing` from the URL in `fetch-attacks.ts`; simplify body type to `{ from, to }`
- [x] Step 2: Remove `filters=outgoing` from the URL in `fetch-revives.ts`
- [x] Step 3: Commit

## Key Change
**DO NOT** add a direction param or dual-pass loop. Simply remove `&filters=outgoing` (or `filters=outgoing&`) from the query string. The Torn API returns all attacks/revives by default. Everything else in the pagination loop stays unchanged.

## Notes
- Successfully removed `filters=outgoing` from both fetch endpoints.
- Type check via `npx tsc --noEmit` passed cleanly.
- Committed changes as `90353a626586f46074f9ad792bfe579571cc8141`.
