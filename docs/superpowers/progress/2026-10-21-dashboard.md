# Dashboard #39 delivery

Base: `13519c71ee07f1a414746042faf461d87af26904`.
Implementation head: `93c2588dd2481bb09a23f6e0a4c3b7a3ba647ace` (report and composed-style evidence follow; final delivery HEAD is supplied in worker_done).

The placeholder dashboard is now a useful member landing page: verified session faction, supported roster health, recent faction reports, shared guides and compact reconnection settings. Unsupported OC/chain/active-war cards and unversioned armory/payout policy copy were removed. Active-war/chain monitoring is explicitly labelled not implemented; the supported report workflow has direct links.

## Acceptance mapping

| #39 criterion | Implemented behavior and evidence |
| --- | --- |
| Every KPI has a defined source or clear unavailable label | Members/Online/In hospital derive only from `Torn v2 faction/{verifiedFactionId}/members`; source and last successful UTC read appear next to counts. No placeholder metrics remain. Unsupported active-war/chain monitoring is explicitly not implemented. `service.test.ts`, `upstream.test.ts`, rendered screenshots. |
| Loading, permission, stale and actual zero differ | Separate loading, fresh, stale, permission, reconnect and unavailable text. Zero renders as `0`; malformed/error responses never become invented zero counts. Stale counts retain the original timestamp and disappear after 15 minutes, including while the tab remains open. Permission/key denial clears older cached counts. Library unavailable differs from a successful empty library. Service/client/render tests and browser state transitions. |
| Direct reports and relevant guide actions | Current faction latest three non-archived reports link to `/war?reportId=UUID`; war workspace, family roster, latest three shared guides and full library have direct actions. All links use the configured base. No report metadata is fetched for a browser-supplied faction; reports owner and war UI owner confirmed schema and deep-link contracts. Browser asserts root/subpath URLs and clears private links after 401/logout. |
| Bounded caching/rate limits | Only the signed-in faction roster is requested. Shared `fetchTornApi`, inbound proxy and verified-user budgets are reused; existing Torn proxy allowlist is unchanged. Summary-only cache: 60-second freshness/error backoff, 15-minute served-stale cap, 256 principal/faction/credential-digest entries, 16 concurrent misses, same-entry request coalescing. Twenty parallel identical reads spend one upstream read; twenty cold identities start at most sixteen reads. DB reads select at most three metadata records per collection, never report JSON or events. |

Additional brief requirements: `getUserAuth` + `getRequestTornKey` resolve identity/key server-side from the session, ignoring browser key/faction headers. Read-only auth uses the sessions owner's normal five-minute authority-refresh bound, avoiding forced upstream authority lookups on each cached dashboard read. `useSession()` clears old identity data and aborts in-flight reads on session changes; late aborted results cannot repopulate it. Reconnection uses `/login?reauth=1&returnTo=...`; no browser credential persistence or extra Torn selection is introduced. Shared `theme-panel`, `theme-actions` and `theme-status` classes are adopted; controls have explicit 44px sizing and focus outlines.

## Verification

Test-first feature tests were run before each new service/client/adapter/status implementation. Initial red runs identified missing feature modules; the service contract skeleton then failed all seven initial behavioral assertions before implementation. Later red regressions caught throttling incorrectly returning 503, inline action links ignoring min-height, and missing cross-tab logout clearing; all were corrected. The isolated browser fixture also needed UTF-8 metadata and server rendering for query-dependent root/base variants; no application encoding/routing workaround was added.

Final command with real shared client helpers temporarily composed:

```text
DASHBOARD_BROWSER_BASE=http://localhost:4608 \
DASHBOARD_SCREENSHOTS=docs/superpowers/progress/2026-10-21-dashboard \
npm test -- tests/dashboard
23 tests; 23 passed; 0 failed; 0 skipped

npm run check -- --minimumSeverity warning
Result (206 files): 0 errors; 0 warnings

git diff --check
(no output)
```

Composition used actual sessions sources from `0900187d312f42499b47de92aa2229131c581276`, followed by `836707b96d8a6b101261eff39b6794f181e4422e` (refresh concurrency fence), including their actual audit/config dependencies. All unowned files were restored byte-for-byte or removed before the dashboard commit. No production stubs, auth fallbacks, migrations or dependency changes were committed here. The standalone baseline lacks the new session helper exports/client module, so integrated type/build checks require those dependency commits. After restoring dependencies, `npm test -- tests/dashboard` passes 21 tests with the two opt-in browser tests skipped; their explicit 23/23 run is recorded above.

Chromium fixture tests run at 320×844 and 390×844 with localStorage access throwing and all external origins blocked. They exercise loading, real zero, stale, permission, reconnect, unavailable, keyboard Enter refresh, 401, BroadcastChannel logout, base-aware links and action geometry; page errors are asserted empty. All visible important targets measure at least 44px (multiline links 64px), including the opened reconnect action; no horizontal document overflow. See [320px metrics](2026-10-21-dashboard/metrics-320.json), [390px metrics](2026-10-21-dashboard/metrics-390.json), [320px screenshot](2026-10-21-dashboard/dashboard-320.png), and [390px screenshot](2026-10-21-dashboard/dashboard-390.png). Screenshots use synthetic, intercepted roster/report/guide/session responses. After mobile shared stylesheet commit `cb3138c` became available, the two Chromium browser tests were rerun with that exact stylesheet and actual client helpers temporarily composed: 2 passed, 0 failed, 0 skipped; screenshots/metrics were refreshed and visually inspected. They do not demonstrate a real Torn account, cookie-backed DB session, full shared mobile layout/navigation, physical device or production CSP. All composed stylesheet/client files were restored or removed before committing evidence.

Fixture server used `astro dev --background --port 4608`, then `astro dev stop`; status confirms no server remains. No DB was started or accessed on reserved port 5468. No real API key, user env file, existing database, Docker build, full suite, push, deploy, merge, GitHub mutation or issue closure was used.

## Owned files

- `src/pages/tools/dashboard.astro`, `src/pages/api/dashboard.ts`.
- `src/components/dashboard/{Dashboard.tsx,DashboardStatus.tsx,dashboard.css}`.
- `src/lib/dashboard-{types,client,service,upstream,library}.ts`.
- `tests/dashboard/{service,client,library,upstream,render,browser}.test.*` and isolated `tests/dashboard/fixture/{astro.config.mjs,fixture.css,pages/index.astro}`.
- Plan `docs/superpowers/plans/2026-10-21-dashboard.md`, this report, and four screenshot/metrics artifacts in `docs/superpowers/progress/2026-10-21-dashboard/`.

## Integration and remaining risks

No owned acceptance criterion is intentionally deferred. Coordinator must integrate sessions/auth/client helpers including the refresh fencing fix, the reports schema migration (`id`, `updated_at`, `archived_at`) and `/war?reportId=` UI support, and mobile shared styles before final whole-application acceptance. Report timestamps are seconds in PostgreSQL and converted to milliseconds here; guide publication timestamps are already milliseconds. Queries are covered through a metadata-reader fixture, not a live PostgreSQL query in this track.

Full integrated root/subpath builds, authenticated production-browser behavior with actual disposable DB sessions/report deep links, composed mobile navigation/safe areas and physical-device/accessibility checks remain coordinator validation. The inherited upstream limiter and summary cache are process-local and retain the existing single-instance deployment requirement. No independent nested reviewer was launched; coordinator owns independent review.

References consulted: official Astro [routing](https://docs.astro.build/en/guides/routing/), [components](https://docs.astro.build/en/basics/astro-components/), [framework islands](https://docs.astro.build/en/guides/framework-components/), [styling](https://docs.astro.build/en/guides/styling/), and Torn's [official error-code table](https://www.torn.com/api.html).
