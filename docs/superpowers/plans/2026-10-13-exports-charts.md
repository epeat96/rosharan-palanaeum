# Exports and charts implementation plan

**Goal:** Fix the bounded acceptance contracts for #44 and #26 without changing metric definitions or shared types.

**Design:** A typed shared CSV serializer quotes text, escapes embedded quotes, neutralizes spreadsheet formula prefixes, preserves numeric cells, and downloads UTF-8 Blobs with object-URL cleanup. Report export builders attach the available report name/faction identity and explicitly labeled UTC export time; the report type contains no requested date range or report timezone, so neither is invented. Chart helpers derive all five score contributions from WAR_CONFIG and allocate the mean proportionally; zero scores receive an explicit negative mean-reference segment. Both charts have visible expandable data tables and CSS-variable tooltip styling.

**Constraints:** Edit only assigned components, new csv-/chart- helpers, tests/exports-charts, and this stream's plan/progress files. No real database, credentials, .env changes, dependencies, shared types, routes, global styles, deployment, or remote GitHub actions. Existing worktree baseline 01cebd0; unique dev port 4508. No nested workers; final review is local and coordinator owns integration.

## Files and verification

- `src/lib/csv-export.ts`: serializer and browser download lifecycle.
- `src/lib/csv-war-report.ts`: attack/revive export rows and safe identifying filenames.
- `src/lib/chart-score-contributions.ts`: weighted contribution and deviation derivation.
- `src/lib/chart-theme.ts`: shared theme token styles for chart tooltips.
- Assigned `WarReportSummary.tsx`, `DeviationChart.tsx`, `LossesChart.tsx`: integrate helpers and accessible chart equivalents.
- `tests/exports-charts/*.test.ts`: serializer round trips (commas, quotes, CR/LF, UTF-8, #/%), formula prefixes including whitespace, numeric preservation, large Blob, download success/error cleanup, export identity, weighted-score parity under changed configuration, zero-score deviation, and rendered table meaning.

## Tasks

- [x] Write meaningful failing serializer/export tests, run them with `node --import tsx --test tests/exports-charts/*.test.ts`, implement CSV helpers and wire both exports, then re-run.
- [x] Write failing contribution and accessible-render regressions, verify failure, implement all five weights and zero-score reference, table equivalents and token tooltip styles, then re-run.
- [x] Run gated `npx astro check` and `npm run build`, inspect a disposable rendered chart fixture, review the complete diff and ownership. Final evidence and commits are recorded in the stream progress report and worker_done.

## Review focus

Formula-like text behind leading whitespace must be neutralized while negative numeric cells stay numeric. Quote/newline handling must round trip through a real parser. Revocation must happen after download activation and on exceptional paths. Zero scores must remain visible with -100% deviation when the mean is positive and 0% when every score is zero. Saved report scores computed using older weights require preserving their reported totals rather than silently replacing them.
