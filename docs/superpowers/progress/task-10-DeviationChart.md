# Task 10 — Create `DeviationChart` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (imports `MemberAttackMetrics`, `ReportMeta` from `./types`)

## Files to Create
- `src/components/war/DeviationChart.tsx`

## Steps
- [x] Step 1: Create `DeviationChart.tsx`
- [x] Step 2: Commit

## Key Details
- Props: `{ members: MemberAttackMetrics[]; meta: ReportMeta }`
- Uses Recharts: `BarChart` with `layout="vertical"`
- 3 stacked bars (stackId="dev"): insideDeviation (amber #f59e0b), validHitsDeviation (sky #38bdf8), reviveDeviation (emerald #34d399)
- `ReferenceLine x={0}` marks the mean
- Deviation = each component's score minus a proportional share of the mean
- Sort bars descending (highest performer on top)
- Height = max(300, members.length * 36)
- Weights hardcoded: inside=1, validOutside=1, defensiveRevive=1, offensiveRevive=3

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
