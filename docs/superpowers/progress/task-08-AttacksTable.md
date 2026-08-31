# Task 8 — Create `AttacksTable` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (imports `MemberAttackMetrics` from `./types`)

## Files to Create
- `src/components/war/AttacksTable.tsx`

## Steps
- [x] Step 1: Create `AttacksTable.tsx`
- [x] Step 2: Commit

## Columns (13 total)
`Member` | `Rank` | `Overall Total` | `Inside` | `Valid Outside` | `Invalid Outside` | `Def. Hosps` | `Def. Revives` | `Off. Revives` | `Valid Score` | `Share Tier` | `Eff. Shares` | `Hits Fed`

## Key Details
- Props: `{ members: MemberAttackMetrics[]; onExportCsv: () => void }`
- Tier colors: 2.0x=#86efac, 1.5x=#6ee7b7, 1.25x=#93c5fd, 1.0x=parchment, 0.75x=#fcd34d, 0.5x=#f87171
- `Eff. Shares` column shows `m.effectiveShares.toFixed(2) + 'x'`
- `Hits Fed`: show `—` if 0, red color if > 0
- Include Export CSV button

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
