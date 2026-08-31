# Task 7 — Create `KpiTile` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (imports `ReportMeta` from `./types`)

## Files to Create
- `src/components/war/KpiTile.tsx`

## Steps
- [x] Step 1: Create `KpiTile.tsx` — displays faction mean valid score + 3 aggregate stats
- [x] Step 2: Commit

## Key Details
- Props: `{ meta: ReportMeta }`
- Shows: `factionMeanValidScore.toFixed(1)` as large heading
- Sub-stats: `totalDefensiveHosps`, `totalOffensiveRevives`, `totalDefensiveRevives`
- Styled to match existing dark/gold aesthetic (see existing `WarReport.tsx` for CSS vars)

## Notes
- Created `KpiTile.tsx` component with `StatCard` grid.
- Verified zero TypeScript compilation errors (`npx tsc --noEmit`).
- Committed change (`acf888fe582b09444f8918f4f4232c0bd0c03664`).

