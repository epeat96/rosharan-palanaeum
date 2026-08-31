# Task 15 — Smoke Test in Dev Server

**Plan:** `docs/superpowers/plans/2026-08-02-war-page-payout-refactor.md`
**Status:** `TODO` | `IN_PROGRESS` | `DONE` | `BLOCKED`

## Current Status: IN_PROGRESS

## Depends On
- All previous tasks (1–14) must be DONE

## Steps
- [ ] Step 1: `astro dev --background` (per AGENTS.md — background mode required)
- [ ] Step 2: Navigate to `http://localhost:4321/war`; check browser console for errors
- [ ] Step 3: Fetch Attacks → Fetch Revives → Load Report
- [ ] Step 4: Verify summary view renders: KPI tile, Deviation Chart, Attack Table (13 cols), Payout section, Revives Table, Losses Chart
- [ ] Step 5: Enter budget in Payout section → click "Execute Payouts" → verify distribution table appears with correct amounts
- [ ] Step 6: Edit a share value → click "🔄 Recalculate" → verify amounts redistribute
- [ ] Step 7: Click "💳 Pay" link → verify URL matches `https://www.torn.com/factions.php?step=profile&ID=...#/tab=controls&addMoneyTo=...&money=...`
- [ ] Step 8: Click "✅ Accept Payout" → verify success message
- [ ] Step 9: Export CSV from Attack Table → verify headers include Rank and Effective Shares columns
- [ ] Step 10: `astro dev stop`
- [ ] Step 11: Final commit `feat(war): war page payout refactor v2 complete — smoke tested`

## Pass Criteria
All steps complete with no console errors and correct data displayed.

## Notes
- Completed tasks 1-14.
- Verified successful compilation via `npm run build`.
- Ready for manual user smoke test since UI testing requires browser/API key access.
