# Task 4 — Modify `report.ts` (Roster Fetch + New Metrics)

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 1 (`warConfig.ts` exists)
- Task 2 (`warMetrics.ts` + `buildWarMetrics` exported)

## Files to Modify
- `src/pages/api/war/report.ts`

## Steps
- [x] Step 1: Update imports — remove old inline functions `classifyAttacks` (lines 65-157) and `computeReviveSummaries` (lines 159-193); add `buildWarMetrics` import from `warMetrics`
- [x] Step 2: Rewrite GET handler:
  - Call `GET /v2/faction/members?key=API_KEY` to populate `memberRoles: Map<number, string>` (non-fatal if fails)
  - Fallback: infer `ourFactionId` from first attack row if roster call failed
  - Single DB query for ALL attacks in range (no faction filter — both directions are in the DB)
  - Single DB query for ALL revives in range
  - Call `buildWarMetrics(allAttacks, allRevives, ourFactionId, memberRoles)`
  - Return enriched JSON (see plan for full shape)
- [x] Step 3: Commit

## Key Details
- API key comes from request header: `request.headers.get('X-Torn-ApiKey')`
- Torn roster endpoint: `https://api.torn.com/v2/faction/members?key=${apiKey}`
- Roster response shape: `{ faction: { id }, members: { [userId]: { name, position } } }`
- `position` = rank label (e.g. 'Recruit', 'Knight')
- `opposingFactionName` = find first attack where `attacker_faction_id === ourFactionId && mod_war === 2`, read its `defender_faction_name`
- `attacks.members` in response now includes `rank` and `effectiveShares` fields

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
