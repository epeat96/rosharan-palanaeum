# War controls completion report — 2026-10-13

Implementation commit: `63b5397b1f30b6edb6dc66138e34d893220feb43` on `epeat96/audit-07-war-controls`, based on `01cebd035f44531e229feb36491a5759eaacaa05`. This report is committed separately; the final worker_done receipt names both commits.

## Delivered

- Normalized root/subpath/trailing-slash URLs for owned Accolades navigation and the shared API client (coordinator explicitly extended ownership to API base normalization only). Credential headers, localStorage keys, credentials policy, and payload interfaces are preserved.
- Added associated UTC labels, native date/time inputs with second precision, strict calendar/time parsing, positive safe integer/finite timestamp checks, ordered intervals, the coordinator-approved 31-day cap, inline validation, and today/7-day/31-day UTC calendar presets.
- Clarified that War ID overrides disabled manual controls and uses fetched outcome; presets clear War ID, and manual outcomes are unknown. War ID and its returned interval are validated before import/report calls.
- Captured loaded source context independently of editable controls, pinned live Accolades navigation and default save names to that context, and retained saved-report navigation if a subsequent live load fails.
- Fixed the missing warResult save callback dependency. Same-source fetches refresh the loaded outcome; fetching another source cannot replace it. New saves carry optional client navigation context in data.warControlsSource; loading these saves restores source UTC inputs/outcome, and legacy saves explicitly identify unavailable context.
- Removed fetch/load init-db calls. Added verified can_manage_reports gating for save/delete/clear, 409 rename guidance without unsafe overwrite, and disabled source-changing actions during a pending save.
- Preserved report/payout interfaces and the Rosharan appearance. Raw attack/revive headings and each timestamp explicitly identify UTC.

## Changed files

- src/components/WarReport.tsx
- src/lib/api-client.ts (authorized base normalization only)
- src/lib/war-controls-state.ts
- tests/war-controls/api-client.test.ts
- tests/war-controls/component.test.ts
- tests/war-controls/state.test.ts
- tests/war-controls/browser-fixture.js
- docs/superpowers/plans/2026-10-13-war-controls.md
- docs/superpowers/progress/2026-10-13-war-controls.md

## Verification

Regressions reproduced before implementation: invalid input made five requests, load called init-db, outcome-only refresh saved victory instead of defeat, trailing-slash API base doubled slashes, report mutation controls appeared without verified capability, duplicate names lacked rename guidance, and a pending save left source-changing actions enabled.

Final commands:

```sh
TZ=UTC node --import tsx --test tests/war-controls/*.test.ts
TZ=America/New_York node --import tsx --test tests/war-controls/*.test.ts
TZ=Pacific/Auckland node --import tsx --test tests/war-controls/*.test.ts
```

All three passed: 18 tests, 0 failures. Tests exercise actual component event callbacks/dependency reuse with a minimal hook harness, UTC/DST consistency, snapshot navigation/restoration, legacy behavior, finite/range errors, credentials, capability gates, conflicts, and saving races; no new dependencies were introduced.

Heavy commands used `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- <command>`:

- `npm ci --include=dev --no-fund --no-audit`: passed, 458 packages installed.
- `npx astro check` with `BASE_PATH=/rosharan-palanaeum/`: passed, 0 errors, 0 warnings, 23 hints.
- `npm run build` with `BASE_PATH=/rosharan-palanaeum/`: passed.
- Final `npx astro check` with `BASE_PATH=/`: passed, 0 errors, 0 warnings, 23 hints.
- Final `npm run build` with `BASE_PATH=/`: passed.

Check/build environment used `DATABASE_URL=postgres://dummy:dummy@127.0.0.1:1/war_controls_fixture`; no real database or Torn key was used. Builds retain the pre-existing astro-icon warning about absent src/icons.

Browser: started gated `npx astro dev --background --port 4507 --host 127.0.0.1` with the dummy DATABASE_URL, disposable JWT_SECRET, and trailing-slash subpath. Inspected the actual styled page with an injected in-memory API fixture and removed authentication overlay only in the disposable preview DOM, without submitting authentication. Verified native UTC controls/War ID override, correctly normalized API and Accolades URLs, raw attack/revive UTC timestamps, loaded-source navigation remaining pinned after changing a preset, and no horizontal overflow at observed widths 828px and 608px. Used astro dev logs/status/stop; final status confirms no server running. `git diff --check` passed.

## Issue accounting and integration limits

**#27:** resolved for the agreed owned form/raw-table scope: malformed/empty/reversed/excessive manual ranges are shown inline and blocked before requests, native controls and presets are UTC, and every displayed raw event timestamp identifies UTC. This component has no raw event export; existing member-summary CSV interfaces remain unchanged. Coordinated backend owners enforce the same 31-day cap for direct API requests.

**#24:** owned Accolades link and shared apiFetch normalization are resolved and tested at root and subpath. Favicon/accolades Back navigation belong to the authorization stream. Browser inspection additionally found shared MobileNav/Sidebar/BaseLayout links still concatenate a trailing BASE_URL with /war, producing /rosharan-palanaeum//war and a 404 in this baseline; the coordinator was notified for cross-stream resolution. Do not close the entire issue based on this commit alone.

**#25:** partial only. The stale outcome callback and unrelated-current-form navigation are fixed; new client saves restore their client source context. Remaining criteria include trusted server interval/war ID/faction/outcome persistence and restoration (especially legacy saved war_result), roster names/roles captured at generation, scoring configuration/version/completeness provenance, one authorized snapshot/service for live and saved accolades, and matching member sets/scores after later roster/config changes. Client warControlsSource is explanatory navigation context, not trusted provenance; report persistence/payout owners must preserve the optional JSON field when updating saved data.

Capability controls depend on the coordinated /api/users/me can_manage_reports contract; on this unintegrated baseline the flag is absent and mutations deliberately remain hidden. No backend routes, shared types, accolades, layouts, global styles, package manifests, environment files, real database data, production deployments, GitHub state, or other workers' branches were changed. Coordinator owns combined validation, issue accounting, squash integration, and publication.
