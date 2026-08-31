# War Page Payout Refactor — Progress Index

**Plan:** [`docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`](../plans/2026-08-02-war-page-payout-refactor.md)
**Repo:** `/Users/epeat/Documents/repos/rosharan-palanaeum`
**Branch:** `war-payout-refactor` (or check `git branch` to confirm)

## How to Continue After an Interruption

1. Read this file to see which tasks are DONE
2. Read the plan file (link above) for full task specs
3. Find the first task that is NOT `DONE`
4. Update that task file to `IN_PROGRESS`
5. Dispatch a subagent for that task using the subagent-driven-development skill
6. After completion, mark the task `DONE` and move to the next

## Task Status

| # | File | Task | Status | Files Changed |
|---|---|---|---|---|
| 1 | [task-01-warConfig.md](./task-01-warConfig.md) | Create `warConfig.ts` | TODO | `src/lib/warConfig.ts` |
| 2 | [task-02-warMetrics.md](./task-02-warMetrics.md) | Create `warMetrics.ts` | TODO | `src/lib/warMetrics.ts` |
| 3 | [task-03-fetch-endpoints.md](./task-03-fetch-endpoints.md) | Remove direction filters from fetch endpoints | TODO | `src/pages/api/war/fetch-attacks.ts`, `fetch-revives.ts` |
| 4 | [task-04-report-ts.md](./task-04-report-ts.md) | Modify `report.ts` — roster fetch + new metrics | TODO | `src/pages/api/war/report.ts` |
| 5 | [task-05-payouts-endpoint.md](./task-05-payouts-endpoint.md) | Create `payouts.ts` API endpoint | TODO | `src/pages/api/war/payouts.ts` |
| 6 | [task-06-types.md](./task-06-types.md) | Create shared front-end `types.ts` | TODO | `src/components/war/types.ts` |
| 7 | [task-07-KpiTile.md](./task-07-KpiTile.md) | Create `KpiTile.tsx` | TODO | `src/components/war/KpiTile.tsx` |
| 8 | [task-08-AttacksTable.md](./task-08-AttacksTable.md) | Create `AttacksTable.tsx` | TODO | `src/components/war/AttacksTable.tsx` |
| 9 | [task-09-RevivesTable.md](./task-09-RevivesTable.md) | Create `RevivesTable.tsx` | TODO | `src/components/war/RevivesTable.tsx` |
| 10 | [task-10-DeviationChart.md](./task-10-DeviationChart.md) | Create `DeviationChart.tsx` | TODO | `src/components/war/DeviationChart.tsx` |
| 11 | [task-11-LossesChart.md](./task-11-LossesChart.md) | Create `LossesChart.tsx` | TODO | `src/components/war/LossesChart.tsx` |
| 12 | [task-12-PayoutPanel.md](./task-12-PayoutPanel.md) | Create `PayoutPanel.tsx` | TODO | `src/components/war/PayoutPanel.tsx` |
| 13 | [task-13-WarReportSummary.md](./task-13-WarReportSummary.md) | Create `WarReportSummary.tsx` | TODO | `src/components/war/WarReportSummary.tsx` |
| 14 | [task-14-WarReport-wiring.md](./task-14-WarReport-wiring.md) | Wire up `WarReport.tsx` | TODO | `src/components/WarReport.tsx` |
| 15 | [task-15-smoke-test.md](./task-15-smoke-test.md) | Smoke test in dev server | TODO | — |

## Dependency Graph

```
Task 1 (warConfig)
  └─► Task 2 (warMetrics)
        └─► Task 4 (report.ts)
Task 3 (fetch endpoints) ─► Task 4 (report.ts)
Task 5 (payouts endpoint)
Task 6 (types.ts)
  ├─► Task 7 (KpiTile)
  ├─► Task 8 (AttacksTable)
  ├─► Task 9 (RevivesTable)
  ├─► Task 10 (DeviationChart)
  ├─► Task 11 (LossesChart)
  └─► Task 12 (PayoutPanel) ─► depends on Task 5
Tasks 7–12 + Task 6 ─► Task 13 (WarReportSummary)
Tasks 3 + 13 ─► Task 14 (WarReport wiring)
Task 14 ─► Task 15 (smoke test)
```

Tasks 1–6 can be done first (they are pure backend/types). Tasks 7–12 are independent UI components that all depend on Task 6. Task 13 depends on 7–12. Tasks 14 and 15 are final integration.

## Key Architecture Facts

- **Torn API base:** `https://api.torn.com/v2/`
- **No `filters=outgoing`** on attacks or revives — Torn API returns both directions by default
- **API key header:** `X-Torn-ApiKey` (forwarded automatically by existing `apiFetch` helper)
- **Faction roster endpoint:** `GET /v2/faction/members` — returns `{ faction: { id }, members: { [userId]: { name, position } } }`
- **Rank labels in Torn API:** `Recruit`, `Squire`, `Knight`, `Commander`, `Leader` (match `warConfig.rankFloors` keys exactly)
- **Effective shares:** `max(tierMultiplier, rankFloor)` — never below the rank floor
- **Payment URL:** `https://www.torn.com/factions.php?step=profile&ID=${factionId}#/tab=controls&addMoneyTo=${userId}&money=${Math.round(amount)}`
- **Payout persistence:** `POST /api/war/payouts` → saves into `reports` table with name `payout:{name}:{timestamp}`
- **Dev server:** MUST use `astro dev --background` (per AGENTS.md rule)

## CSS Variables in Use

| Variable | Description |
|---|---|
| `--gold-bright` | Gold accent color |
| `--gold-shine` | Bright gold for emphasis |
| `--parchment-bright` | Main text color |
| `--parchment-mid` | Secondary text |
| `--bronze-frame` | Border/divider color |
| `--stone-mid` | Tooltip background |
| `stat-card` | CSS class for card containers |
| `gem-divider` | CSS class for section dividers |
| `btn-gold` | CSS class for gold-styled buttons |
| `parchment-input` | CSS class for text inputs |
