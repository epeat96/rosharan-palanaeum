# Task 11 — Create `LossesChart` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (imports `MemberAttackMetrics` from `./types`)

## Files to Create
- `src/components/war/LossesChart.tsx`

## Steps
- [ ] Step 1: Create `LossesChart.tsx`
- [ ] Step 2: Commit

## Key Details
- Props: `{ members: MemberAttackMetrics[] }`
- Filter to only members where `losses > 0`
- If no members have losses, render an empty state message
- Horizontal bar chart (layout="vertical") in red (#f87171)
- Height = max(200, filtered.length * 36)
- Positioned below revives section (placement handled by WarReportSummary)

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
