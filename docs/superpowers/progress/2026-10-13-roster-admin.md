# Roster/admin completion report

Implementation commit: `8efe3e07da6deced77c722bb8b4402164f8a01d4` on `epeat96/audit-09-roster-admin`, based on `01cebd035f44531e229feb36491a5759eaacaa05`.

## Result and issue accounting

GitHub #37 is resolved within its stated acceptance contract:

- Both views publish independent faction loading, unavailable/stale/error status, known member counts and last successful fetch timestamps. Initial failures remain visible alongside successful rosters; refresh failures retain the previous roster and timestamp. Malformed/missing member arrays are failures, while genuine empty lists are successful snapshots.
- Each failed faction can be retried individually; multiple failures also expose a failed-only retry button. Counts explicitly identify incomplete or stale data. HTTP status errors, HTTP-200 Torn errors and network failures have distinct messages.
- Permission controls acquire a synchronous per-member lock before the optimistic change, retain the lock through an authoritative GET after POST, and use the confirmed value rather than negating a requested value. Independent member writes do not overwrite each other's optimistic state. Failed confirmation displays the last confirmed value, marks uncertainty, disables that member and requires a successful permission recheck. Persistent inline feedback replaces alert dialogs.
- The roster faction filter is exposed and labelled, sort buttons have pressed state, and search/filter/sort remain selected during refresh. Admin rosters remain visible during refresh too. Admin refreshes and permission writes are guarded against overlap, using current store snapshots in event handlers.

No partial #37 criteria remain. Credential lifecycle #12/#38 remains deferred exactly as dispatched; localStorage key retrieval, `X-Torn-ApiKey`, login/auth behavior and existing API request payloads are preserved. No other issue is claimed resolved.

## Changed files

- `src/components/RosterView.tsx`
- `src/components/AdminPanel.tsx`
- `src/lib/roster-state.ts` — independent snapshots and in-flight protection.
- `src/lib/roster-client.ts` — HTTP/Torn/network checks, validated member lists and base-path handling.
- `src/lib/roster-view-state.tsx` — React subscription hook and shared status/retry presentation.
- `src/lib/roster-permissions.ts` — serialized writes, authoritative reads, uncertainty and feedback.
- `tests/roster-admin/roster.test.ts`
- `tests/roster-admin/permissions.test.ts`
- `tests/roster-admin/browser.test.ts`
- `docs/superpowers/plans/2026-10-13-roster-admin.md`
- This completion report.

## Verification

Every heavy install/check/build/start used `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- <command>`.

- `npm ci --include=dev --no-fund --no-audit`: exit 0; 458 packages installed, only existing esbuild-kit deprecation notices.
- `node --import tsx --test tests/roster-admin/*.test.ts`: exit 0; 16 state/API tests pass, four browser tests intentionally skip without an opt-in server URL.
- Root browser run: `BROWSER_BASE_URL=http://127.0.0.1:4509 BROWSER_SCREENSHOTS=/tmp/roster-admin-screenshots PLAYWRIGHT_MODULE=/Users/epeat/orca/workspaces/rosharan-palanaeum/audit-03-dependencies/node_modules/playwright/index.mjs node --import tsx --test tests/roster-admin/*.test.ts`: exit 0; 20/20 pass, no skips.
- Subpath browser run: `BROWSER_BASE_URL=http://127.0.0.1:4509/palanaeum PLAYWRIGHT_MODULE=/Users/epeat/orca/workspaces/rosharan-palanaeum/audit-03-dependencies/node_modules/playwright/index.mjs node --import tsx --test tests/roster-admin/*.test.ts`: exit 0; 20/20 pass, no skips.
- `npx astro check`: final exit 0; 0 errors, 0 warnings, 23 existing hints (baseline 26). No roster/admin hints remain.
- `npm run build`: final exit 0. Existing astro-icon warning about absent `src/icons` remains.
- `git diff --check`: exit 0.
- Mutation verification: clearing members when refresh starts makes the snapshot-retention regression fail; trusting the requested checkbox value instead of the confirmed permission makes the server-mismatch regression fail. Both temporary mutations were restored and the suite rerun successfully. Tests were initially written before helpers existed (initial red was missing-module failure); these mutation checks additionally demonstrated behavioral failure detection.

Browser checks use actual `/roster` and `/admin` Astro pages at 1280px and 390px, with a dummy signed leader cookie/key and intercepted API responses. They cover failed-only retry request counts, keyboard sorting and permission toggles, retained filtered cards and admin rows during refresh, confirmed permission after a delayed failed POST response, disabled duplicate input/refresh while pending, no page errors and no horizontal page overflow. Screenshots were visually reviewed at `/tmp/roster-admin-screenshots/{roster,admin}-{1280,390}.png`; these temporary artifacts are not committed.

For reproduction, start with `JWT_SECRET=roster-browser-dummy-secret-32-characters DATABASE_URL=postgresql://dummy:dummy@127.0.0.1:1/disposable npx astro dev --background --host 127.0.0.1 --port 4509`, adding `BASE_PATH=/palanaeum` for the subpath run. Default `PLAYWRIGHT_MODULE=playwright` works after the dependencies stream integrates its approved dev dependency. Both servers started here were stopped with `astro dev stop`; final `astro dev status` says no dev server is running.

## Limits and integration handoff

No real database connection, real Torn key, environment-file edit, deployment, push, merge, issue close or external post occurred. Permission DB semantics were checked with disposable response fixtures, not a live DB; the existing endpoint returns an acknowledgment followed by an authoritative GET. Locks cover one mounted client panel; the existing API provides no cross-tab/admin conflict versioning. Retained rows can contain explicitly marked stale faction metadata; freshness is the last successful client fetch time, not a claim about Torn cache age. Each permission write adds one permission GET for confirmation.

Inline diff/contract review completed; no nested reviewer was spawned per the dispatch restriction. Coordinator owns independent/integrated review, squash integration and issue accounting; the shared dependency runner is not present on this baseline branch, so local suite execution uses Node+tsx directly.
