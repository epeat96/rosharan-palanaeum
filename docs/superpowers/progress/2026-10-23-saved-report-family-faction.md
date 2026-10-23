# Saved report family faction identity

Implemented on `epeat96/saved-report-family-faction`, based on main `4f517688e0701089607df4ffe36a36338ca99506` (PR64).

Reports now show the family faction name and ID alongside the opponent in the overview and saved history. Attack and revive CSV exports include the frozen family faction name in addition to the existing ID.

Generation captures the participant name from Torn's verified ranked-war report. For manual ranges, it reuses the faction identity returned by the existing fresh credential verification, without another upstream request. Names are stored in `meta.ourFactionName` and `provenance.factionName`; the read boundary validates their agreement. A missing historical ranked-war name stays absent, even if the current credential has a faction name.

Saved reads and lists use stored identity only. Lists select the snapshot metadata without fetching member metrics, payouts, roster, raw events, or revision JSON. Missing names display `Faction [ID]`; missing identity displays `Unknown faction`. A legacy history entry can also use its persisted report ownership ID. No static faction-name mapping, session-name substitution, migration, or historical data rewrite is involved. Existing faction authorization filters remain in place.

Verification:

- `npm test -- tests/reports tests/war-ui tests/exports-charts tests/imports/handler.test.ts tests/integration/payout-report.test.ts tests/integration/payout-parent.test.ts`: 342 passed, 5 optional database tests skipped.
- `RUN_REPORTS_POSTGRES=1 RUN_REPORT_ROUTES_POSTGRES=1 npm test -- tests/reports/store.test.ts tests/reports/routes.test.ts`: both passed against disposable, migrated PostgreSQL containers. Covers frozen save/reload/list identity, root/subpath API responses, historical names across revisions, legacy payout preservation, and faction isolation. The store test also passed after adding same-name reports in two factions and cross-faction history denial.
- `npm run check`: 0 errors, 0 warnings, 25 existing hints.
- `npm run build`: passed; existing missing `src/icons` directory warning remains.
- `WAR_UI_BASE_URL=http://127.0.0.1:4608/ node --import tsx tests/war-ui/family-faction.browser.mjs`: passed. Inspected screenshots of the actual React overview/history at 320px and 1280px, including long unbroken faction names, ID-only legacy rows and explicit unknowns; no horizontal overflow or browser errors. Local screenshots are under ignored `release-evidence/saved-report-family/`.
- `git diff --check`: passed.

Consulted the required official Astro framework-component and styling guides. The disposable fixture server used `astro dev --background`, was inspected with `status`/`logs`, and was stopped with `astro dev stop`; final status reports no server running. Use an absolute `--root` or run from the fixture directory: a relative `--root` is reapplied by this Astro version's background launcher. Generated files from that initial failed launch were removed.

All test database containers were disposable and removed by their fixtures. No `.env`, running application database/import worker, or paused audit worktree was altered. Main remains clean on `main`. This feature is left on its worktree branch for review and has not been merged.
