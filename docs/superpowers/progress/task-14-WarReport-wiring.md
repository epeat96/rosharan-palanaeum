# Task 14 — Wire Up `WarReport.tsx`

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (`types.ts`)
- Task 13 (`WarReportSummary`)
- Task 3 (fetch endpoints no longer need `direction`)

## Files to Modify
- `src/components/WarReport.tsx`

## Steps
- [x] Step 1: Update imports — add `ReportData` from `./war/types`, add `WarReportSummary` from `./war/WarReportSummary`; remove any local `MemberAttack`, `MemberRevive`, `ReportData` interface declarations that duplicate what's now in `types.ts`
- [x] Step 2: Replace summary view JSX (~lines 643–790) with `<WarReportSummary report={report} reportName={currentReportName} />`; keep raw view unchanged
- [x] Step 3: Remove `direction` from `fetchAttacks` and `fetchRevives` callbacks — body is now `{ from: fromTs, to: toTs }` only
- [x] Step 4: Run `npx tsc --noEmit` and fix any type errors (use `?.` optional chaining on new fields for legacy report compat)
- [x] Step 5: Commit

## Key Details
- The raw view and its `DataTable` calls are **not touched**
- `currentReportName` is the currently loaded saved report's name (find the state variable name by reading the file)
- If `meta` fields like `factionMeanValidScore` are missing in old saved reports, guard with `?? 0`
- Do NOT restructure the fetch button logic — only change the body payload

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
