# Task 9 — Create `RevivesTable` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (imports `MemberReviveMetrics` from `./types`)

## Files to Create
- `src/components/war/RevivesTable.tsx`

## Steps
- [x] Step 1: Create `RevivesTable.tsx`
- [x] Step 2: Commit

## Columns (7 total)
`Member` | `Total` | `Successful` | `Offensive` | `Defensive` | `Failed (Unsuccessful)` | `Avg Chance %`

## Key Details
- Props: `{ members: MemberReviveMetrics[]; onExportCsv: () => void }`
- Offensive = emerald/green tint (#fb923c)
- Defensive = sky/blue tint (#38bdf8)
- Failed = red (#f87171)
- Include Export CSV button

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
