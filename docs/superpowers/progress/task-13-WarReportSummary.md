# Task 13 — Create `WarReportSummary` Component

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: DONE

## Depends On
- Task 6 (`types.ts`)
- Task 7 (`KpiTile`)
- Task 8 (`AttacksTable`)
- Task 9 (`RevivesTable`)
- Task 10 (`DeviationChart`)
- Task 11 (`LossesChart`)
- Task 12 (`PayoutPanel`)

## Files to Create
- `src/components/war/WarReportSummary.tsx`

## Steps
- [ ] Step 1: Create `WarReportSummary.tsx` — compose all sub-components in correct layout order
- [ ] Step 2: Commit

## Layout Order (strict)
1. `<KpiTile meta={report.meta} />`
2. `<DeviationChart members={report.attacks.members} meta={report.meta} />` (only if members.length > 0)
3. ⚔️ Attacks section → `<AttacksTable ... />`
4. 💰 Payouts section → `<PayoutPanel members={report.attacks.members} meta={report.meta} reportName={reportName} />`
5. 💉 Revives section → `<RevivesTable ... />`
6. ☠️ Losses section → `<LossesChart members={report.attacks.members} />`

## Key Details
- Props: `{ report: ReportData; reportName: string | null }`
- Contains `exportToCsv` helper function
- ATTACK_CSV_COLS includes: member, rank, total, inside, validOutside, invalidOutside, defensiveHosps, defensiveRevives, offensiveRevives, validScore, shareTier, deviationPct, effectiveShares, losses
- REVIVE_CSV_COLS includes: member, totalRevives, successfulRevives, offensiveRevives, defensiveRevives, failedRevives, avgChancePct
- Section dividers use `className="gem-divider"` (existing CSS class in project)

## Notes
<!-- Subagent: update this section with progress, blockers, and decisions made -->
