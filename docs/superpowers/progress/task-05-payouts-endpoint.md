# Task 5 — Create `payouts.ts` API Endpoint

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Files to Create
- `src/pages/api/war/payouts.ts`

## Steps
- [x] Step 1: Create `payouts.ts` with a POST endpoint
- [x] Step 2: Commit

## Key Details
- POST body: `{ name: string; budget: number; distribution: PayoutRow[] }`
- Uses existing `reports` Drizzle table (same as `POST /api/war/reports`)
- Saved with name key: `payout:${name}:${createdAt}` (avoids collision with regular reports)
- Data blob: `{ type: 'payout', name, budget, distribution, createdAt }`
- Uses `onConflictDoUpdate` so re-accepting replaces the old record

## Reference: Existing reports table schema
```typescript
// From src/lib/schema.ts
reports: { name, created_at, data }  // data is JSON blob
```

## Reference: Existing reports endpoint for pattern
See `src/pages/api/war/reports/index.ts` — the `POST` handler there is the model to follow.

## Notes
Created `src/pages/api/war/payouts.ts` with POST handler, validated types using `npx tsc --noEmit`, and committed changes in `c7c923565a3ed9b2e7ba581da925bd3a80eadad5`.
