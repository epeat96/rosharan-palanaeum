# War controls implementation plan

Goal: implement the dispatched bounded design in WarReport without changing shared report/payout interfaces or backend routes.

Root causes: native Date parsing accepts normalized invalid dates and emits NaN; time inputs are unrestricted text; raw rows format in local time; Accolades bypasses BASE_URL; navigation uses editable form values rather than the loaded interval; saveReport omits warResult from dependencies; fetch/load call init-db unnecessarily.

Files: src/components/WarReport.tsx; src/lib/war-controls-state.ts for normalized route URLs, strict UTC parsing/range validation, UTC presets/formatting, and optional client source metadata; tests/war-controls/*.test.ts; this plan and the corresponding progress report.

- [x] Write callback regressions against the existing component using a small hook harness and node:test, then confirm failures.
- [x] Add helper regressions for root/subpath slash normalization, malformed/empty/reversed/excessive intervals, UTC/DST invariance, and legacy saved data.
- [x] Implement labelled native date/time controls, inline validation and presets, positive War ID override handling, UTC timestamps, pinned loaded-source navigation/outcome, complete callback dependencies, and remove init-db calls.
- [x] Run node:test in multiple timezones, gated Astro check/build with dummy credentials, and inspect the actual rendered page on port 4507.
- [x] Record exact results and remaining #24/#25/#27 criteria, commit only owned files, stop dev server, check inbox, and send worker_done once.

Constraints: no database or Torn access, environment file edits, new dependencies, shared file edits, deployment, PR, push, or nested workers. Coordinator confirmed a 31-day cap and extended ownership to src/lib/api-client.ts for base normalization only; capability-gated report mutations and 409 rename guidance were added as a dispatched follow-up. Final verification and documentation/commit settlement are recorded in the progress report.
