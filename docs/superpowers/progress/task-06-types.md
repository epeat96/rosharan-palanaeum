# Task 6 — Create Shared Front-End Types (`types.ts`)

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `DONE`

## Current Status: DONE

## Files to Create
- `src/components/war/types.ts`

## Steps
- [x] Step 1: Create `src/components/war/types.ts` with all shared interfaces
- [x] Step 2: Commit

## Interfaces Required
- `MemberAttackMetrics` — includes `rank: string` and `effectiveShares: number` (new in v2)
- `MemberReviveMetrics`
- `ReportMeta`
- `ReportData`
- `PayoutRow` — `{ memberId, member, shares, amount }`

## Notes
- Created `src/components/war/types.ts` containing all required interfaces.
- Verified TypeScript compilation using `npx tsc --noEmit`.
- Committed in d08c376.

