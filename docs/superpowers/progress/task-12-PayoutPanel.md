# Task 12 — Create `PayoutPanel` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 5 (`POST /api/war/payouts` endpoint exists)
- Task 6 (imports `MemberAttackMetrics`, `ReportMeta`, `PayoutRow` from `./types`)

## Files to Create
- `src/components/war/PayoutPanel.tsx`

## Steps
- [x] Step 1: Create `PayoutPanel.tsx` with full payout UI
- [x] Step 2: Commit

## Key Details
- Props: `{ members: MemberAttackMetrics[]; meta: ReportMeta; reportName: string | null }`
- State: `showPanel` (bool), `budget` (string), `rows: PayoutRow[]`, `isSaving`, `saveMsg`
- Hidden until "Execute Payouts" button clicked (requires budget input > 0)
- On reveal: `rows` initialized from `member.effectiveShares` for each member
- `recalculate(rows, budget)`: `amount = Math.round(budget * row.shares / totalShares)`
- Share inputs are individually editable (`<input type="number" step="0.25">`)
- "🔄 Recalculate" button recomputes amounts after edits
- Payment URL format: `https://www.torn.com/factions.php?step=profile&ID=${meta.ourFactionId}#/tab=controls&addMoneyTo=${memberId}&money=${Math.round(amount)}`
- "💳 Pay" link opens URL in new tab (`target="_blank"`)
- "✅ Accept Payout" calls `POST /api/war/payouts` with `{ name, budget, distribution: rows }`
- Shows success/error message after save
- Footer row shows totals for shares and amount
- Use `apiFetch` helper (already exists in codebase — check `src/lib/api-client.ts` or similar) for the POST call

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
