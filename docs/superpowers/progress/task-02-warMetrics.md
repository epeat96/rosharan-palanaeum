# Task 2 — Create `warMetrics.ts`

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 1 (imports `WAR_CONFIG` and `TierLabel` from `warConfig.ts`)

## Files to Create
- `src/lib/warMetrics.ts`

## Steps
- [x] Step 1: Write types (`RawAttack`, `RawRevive`, `MemberAttackMetrics`, `MemberReviveMetrics`, `WarMetricsResult`)
- [x] Step 2: Write `classifyOutgoingAttacks` — preserve chain group bonus logic exactly
- [x] Step 3: Write `computeLosses`
- [x] Step 4: Write `computeDefensiveHosps`
- [x] Step 5: Write `classifyRevives` (offensive vs defensive)
- [x] Step 6: Write `computeValidScore`, `computeShareTier`, `tierToMultiplier`, `computeEffectiveShares`
- [x] Step 7: Write `buildWarMetrics` orchestrator
- [x] Step 8: Commit

## Key Domain Rules
- `classifyOutgoingAttacks`: filter by `attacker_faction_id === ourFactionId` before classifying
- `computeLosses`: `defender_faction_id === ourFactionId` AND `mod_war === 2`
- `computeDefensiveHosps`: both attacker AND defender in our faction, result = 'Hospitalized'
- `classifyRevives`: offensive = target_faction_id ≠ ourFactionId, defensive = target_faction_id = ourFactionId
- `computeEffectiveShares`: `max(tierMultiplier, rankFloors[rank] ?? 0)`
- `buildWarMetrics` receives `allAttacks` (both directions), splits internally

## Notes
- Completed all metric types and functions in `src/lib/warMetrics.ts`.
- Verified type check passes clean with `npx tsc --noEmit`.
- Committed in 76ac72e182109b2c74198b4772544774c15ed732.

