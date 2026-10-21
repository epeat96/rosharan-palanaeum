# Legacy optional fixture modernization — 2026-10-21

## Scope and immutable source

Product source is immutable `8ae7bfbc08ba82b94bb75f136025ce41d971ceb8`. This worker changes tests, test lifecycle helpers and documentation only; no application/runtime/security implementation, workflow, integration dispatcher, build, deployment or feature fix is included. Parent authorized the initial named fixtures, then the exact remaining payout/report PG fixtures, and finally report routes, session browser, payout browser and raw-event DB fixtures plus one static inventory of the same obsolete support class.

Owned commits, chronological:

1. `1645db37c0f80035bd946c5ae457546b9a8c052f` — initial migrated guide/session/payout fixtures and genuine route session helper.
2. `5df3df7bfe6a3ea54517b12172c4451c66231e2b` — remaining payout/report PG fixtures; separate real-PG report middleware test from unit persistence/admission mocks.
3. `3f48ed448c4be7b950fedeaf25b67b55fe782657` — report routes, raw-event PG and session browser lifecycle isolation.
4. Final test/operator/docs commit is the commit containing this report (resolve with `git log -1 --format=%H -- docs/superpowers/progress/2026-10-21-legacy-fixtures.md`). Its SHA is sent directly to parent/integrator after committing.

## Supported focused commands

Every PG flag below starts its own new UUID-named, pinned PostgreSQL Docker container via `tests/db-transactions/disposable-postgres.ts`. Docker assigns a dynamic **loopback-only** port; no preexisting database URL is consumed. The helper applies every migration in the committed journal, including `0004_audit_completion`, closes pools and removes the container in `finally`. No pending proposal SQL or partial schema setup remains in the modernized fixtures.

Run each row with `FLAG=1 node --import tsx --test FILE`, serially in integration:

| Flag | File | Evidence owned |
| --- | --- | --- |
| `RUN_GUIDES_POSTGRES` | `tests/guides/postgres.test.ts` | Create collision, concurrent guide CAS, immutable slug/author/publication, meaningful attribution/no-op preservation |
| `RUN_GUIDES_ROUTES` | `tests/guides/routes.test.ts` | Actual guide/preview handlers, real sessions/admission, typed/bounded bodies, collision/stale edits, sanitized Markdown, fresh demotion, scoped delegation and audit correlation |
| `RUN_SESSIONS_POSTGRES` | `tests/sessions/postgres.test.ts` | Hash lookup, encrypted credential rotation, refresh/revocation races, expiry and purge |
| `RUN_PAYOUT_POSTGRES` | `tests/payouts/postgres.test.ts` | Real report row locks, concurrent confirmation/correction conflict, preserved unrelated JSON and payment history |
| `RUN_PAYOUT_ROUTES_POSTGRES` | `tests/payouts/http-smoke.test.ts` | Actual payout handler, real DB sessions, role/faction/body gates, saved UUID/revision, concurrent payments/history and revoked-session denial |
| `RUN_REPORTS_POSTGRES` | `tests/reports/store.test.ts` | Conflict identity, immutable/historical revisions, archive/restore, frozen payout locks, bounded history, legacy payout preservation and trust demotion |
| `RUN_REPORT_MIDDLEWARE_POSTGRES` | `tests/reports/middleware-postgres.test.ts` | Actual report handler/middleware, genuine DB sessions/admission and faction-owned same-name conflict identity |
| `RUN_REPORT_ROUTES_POSTGRES` | `tests/reports/routes.test.ts` | Actual route exports at both bases, genuine DB sessions, frozen roster/metrics/accolades/outcome and archived revisions |
| `RUN_HTTP_CONTRACTS_POSTGRES` | `tests/integration/http-contracts.ts` | Actual middleware and handlers at root/subpath: anonymous/outsider gates, member/leader policy, retired migration endpoint, invalid ranges, private caching/correlation, public login/favicon middleware and no writes |
| `RUN_RAW_EVENTS_POSTGRES` | `tests/war-ui/raw-db.test.ts` | Current full-schema keyset timestamp ties, literal `%` search, faction isolation and private handler pages |
| `RUN_WAR_RESPONSE_POSTGRES` | `tests/war-ui/response-performance.ts` | Independent small 60-attacks/60-revives fixture, real default50-row responses, continuation cursors and measured payload sizes |

The route helper uses the existing `databaseSessionToken` function, genuine credential cipher/session service/JWT/repository and genuine shared admission. It synthesizes only Torn HTTP responses. It saves/restores its environment and explicitly clears optional audit directory/webhook URL/token and previous encryption keys while running. Report middleware unit tests remain in `tests/reports/middleware.test.ts`; their `unitSessionToken` persistence/admission isolation is explicitly separate from the new real PG file.

Additional browser commands:

- `RUN_SESSION_BROWSER=1 node --import tsx --test tests/sessions/browser-check.mjs` owns a migrated disposable PG and dynamic-loopback background dev servers for `/`, `/library`, `/library/`. Existing fixture Torn transport is synthetic; this is browser/session evidence, not shared-budget evidence.
- `RUN_THEME_BROWSER=1 MOBILE_BASE_URL=<owned-mobile-fixture-url> node --test tests/theme/browser-check.mjs` preserves computed theme assertions at1280/320px.
- `RUN_PAYOUT_BROWSER=1 MOBILE_BASE_URL=<owned-mobile-fixture-url> node --test tests/payouts/browser.test.mjs` checks current view behavior at1280/390px with intercepted client APIs and blocked external payment navigation.

Theme and payout view checks reuse the existing mobile fixture. `tests/theme/README.md` contains a complete dynamic-port start/test/finally-stop command using `tests/helpers/isolated-dev-server.mjs`. That helper uses Astro background lifecycle, refuses existing locks, uses a temporary Vite cache, and permits linked installed dependency files without writing to the dependency installation. The integrator may append the two view files to its existing mobile invocation with both flags and the existing `MOBILE_BASE_URL`; it owns `tests/helpers/dependencies-integration.ts`, `dependencies-mobile.mjs` and workflow adoption.

`RUN_WAR_QUERY_PERFORMANCE=1 node --import tsx --test tests/war-ui/performance.mjs` remains an optional **240000-row benchmark**, now on its own fresh full-schema container. It temporarily removes/recreates only the three benchmarked indexes in that owned fixture and preserves before/after EXPLAIN/index-use assertions. This heavy benchmark was **not executed** in this bounded task and is not a unit/release gate. Both performance scripts write new metrics to unique temporary directories rather than overwriting historical committed evidence.

All service/browser-dependent entries explicitly report SKIP without their flags. A skipped or retired entry is never reported as a pass.

## Assertion mapping and retired commands

| Legacy assertion or assumption | Current disposition/evidence |
| --- | --- |
| Positive actor-only JWTs in payout HTTP, integration HTTP, theme and authorization manual scripts | Removed; supported route tests use real DB sessions. `tests/authorization/http-smoke.ts` now fails immediately with replacement commands and performs no network/database action. No production compatibility is enabled. |
| Payout accept/leadership/faction/missing-report/invalid-budget/frozen/concurrent confirmations/stale payment/unrelated JSON | Preserved and strengthened in `tests/payouts/http-smoke.test.ts` and `postgres.test.ts`. Current accept includes `reportId`/`expectedReportRevision`; cross-family report lookup returns404, out-of-family authority401. Actual production accept/stale409/unknownACK remains `tests/integration-final/product-browser.test.ts`. |
| Integration/authorization anonymous pages, outsider API gates, no-store/Vary, member/leader distinctions, invalid report window and retired410 endpoint | Ported into `tests/integration/http-contracts.ts`; extra named-report/admin member denies and sanitized database failures remain `tests/authorization/routes.test.ts`, `tests/integration/middleware-contracts.test.ts`, and final middleware-audit CI. The focused middleware test uses actual login `returnTo` redirects and explicitly verifies public login/favicon middleware reaches the downstream renderer/static response with200; production transport remains the existing browser harness. |
| Authenticated `/war`, canonical base links, login/assets and private SSR isolation | Current actual production/CI browser: `tests/ci/browser-smoke.test.ts` (canonical sidebar/accolades routes, standalone login without private controls), final product browser (real root/subpath login, roster/admin/dashboard/war/report pages, safe denial and strict CSP), and `tests/mobile-design/browser.test.mjs` (one main/h1 and keyboard login). The old assertion that login contains **no main** contradicts the current accessible standalone page and is invalid. |
| Old invalid raw API-key header plus request-bound import counters | Obsolete contract: compatibility URLs enqueue durable session-owned jobs and ignore raw headers. Focused current invalid-body400/no-job-write assertion is in HTTP contracts; `tests/imports/routes.test.ts` explicitly rejects header-only/old tokens, runtime PG proves encrypted session credentials, and existing import handler/middleware tests preserve valid partial/resume/correlation semantics. Final product browser exercises actual durable two-stage jobs. |
| Old authorization smoke's intentionally unavailable DB pages/API500 and redaction | Current `tests/authorization/routes.test.ts`, `tests/integration/middleware-contracts.test.ts`, final middleware audit and actual final product browser repository-outage500 cover safe redaction/correlation. Invalid assumptions about bare JWT surviving unavailable session persistence are removed. Login400/logout behavior remains real session route/browser coverage. |
| Theme authenticated dashboard/roster/accolades probes | Navigation maps to current final product browser and CI smoke at both bases; old probes only logged viewport widths rather than asserting them. Current mobile suite actually asserts computed contrast, keyboard, reflow and reduced motion. No screenshot is treated as a test. |
| Theme five filled-component ratios, metadata/table font sizes, row opacity, tabular numbers, thin borders/rounded corners, reduced motion, body overflow and focus-visible outline | Preserved in `tests/theme/browser-check.mjs`, on the supported mobile fixture. Color parsing now uses canvas and rejects transparent computed colors. The fixture uses the current `alert-secondary` component variant. No JWT/local authenticated server assumption remains. |
| Old payout bundle's member controls and 4xx editable draft assertions | Ported into `tests/payouts/browser.test.mjs`; verified capability parsing and allocation/remainder remain `tests/payouts/payouts.test.ts`. |
| Old payout bundle's 500/network editable immediate retry | Invalid after unknown acknowledgement protection; current client unit tests, mobile pending/reload/correction keyboard tests, and final actual persisted-then-aborted production browser prove reload guards. No old retry behavior restored. |
| Old payout bundle's payment-link click does not mutate, rejected/pending confirm doesn't show paid, duplicate click one request, successful actor/history/correction reason | Link behavior ported into current payout browser test; pending/rejected guards and duplicate keyboard action remain mobile browser; successful persisted actor/history and correction conflicts/reasons remain real payout PG/route tests and payout service units. `tests/payouts/run-browser.mjs` fails with replacement commands; obsolete bundle fixture removed. |
| Report store pending migration's JSON trust backfill and legacy payout retention | Actual committed-journal pre-upgrade dump/restore/backfill evidence is `tests/integration-final/migrations.test.ts`. Current store fixture preserves payout JSON, checks default authoritative legacy trust and demoted read provenance, then confirms historical payments. No pending proposal migration is used. |
| Session browser hydration input lock, failed login/deep links, blocked storage, real encrypted cookie/session,403 unsaved work, failed/retried logout, cross-tab logout/switch/replay, demotion/outage, storage fallback/key+draft clearing | All retained in the supported guarded `tests/sessions/browser-check.mjs`; actually executed at all three original base forms. Existing final product, session-cookie and mobile tests remain complementary. |
| Fixed5467 raw-event temporary partial table and performance scripts | Raw DB and response-size fixtures now own fully migrated containers; all tie/search/faction/private-page50/cursor assertions retained. Large query benchmark is separately guarded, fresh and explicitly unexecuted here. Existing valid isolated raw-view/render/browser fixtures are unchanged. |

Old flags/URLs `SESSION_TEST_DATABASE_URL`, `REPORT_TEST_DATABASE_URL`, `PAYOUT_TEST_DATABASE_URL`, `WAR_UI_TEST_DATABASE_URL`, `PAYOUT_HTTP_TEST`, fixed5461/5463/5465/5467/55406 and manually started4506/4512/4514 servers are not inputs to the modernized entries. Use the table above; actual production HTTP is the integrator's existing `npm run test:smoke`/final product browser, with its own immutable matching root/subpath dist. This worker ran no application build and borrowed no dist.

## Complete static test-support inventory

Read `/tmp/audit2-bare-jwt-inventory.json` and ran one repository test-only inventory for `drizzle/pending`, database URLs, create/drop SQL and signing calls (`/tmp/audit2-legacy-static-inventory.txt`,146matching lines at the inventory checkpoint). A final pending-SQL scan now finds only these **retained current import subsystem suites**, explicitly separate from this legacy ownership: `tests/imports/jobs-postgres.test.ts`, `session-fence-postgres.test.ts`, `shared-budget-postgres.test.ts`, `runtime-postgres.test.ts`. They use dedicated import schemas/databases/roles and component proposal migrations; integrator owns their existing realPG43/43 evidence and their subprocess helpers. They were not modified or rerun here; this report does not claim every repository PG fixture uses the full journal.

Other retained groups:

- `tests/reports/http-smoke.ts` already uses genuine `databaseSessionToken`; unchanged by explicit instruction, not executed here. Its fixed coordinator HTTP/CI fixture assumptions remain separate from the newly supported tests.
- `tests/ci/*`, `tests/integration-final/{migrations,product-browser}.test.ts`, `tests/integration/payout-report.test.ts` and dependency database/integration helpers are integrator-controlled CI/manual fixtures. The mixed payout-report test retains unit session/admission isolation; it is not cited as genuine session-PG proof.
- `tests/db-transactions/*` and final-review worker/payout tests already own fresh containers. Deployment/operations tests fake subprocess binaries or reject invalid configuration rather than opening real user databases.
- Authorization/upstream/contracts/session unit adapters use port1 placeholders and deliberate mocks; they are unit-only, not realPG evidence. `unitSessionToken` aliases must not be misclassified as bare positive JWTs.
- Intentional negative bare-token cases in `tests/deployment/secrets.test.ts`, `tests/sessions/jwt.test.ts`, `tests/imports/routes.test.ts`, and `tests/build-trust/session-fixture.test.ts` remain intact. No old credentials are enabled in production.
- Existing isolated guide/mobile/raw-view/chart/table/browser-performance fixtures have synthetic view contracts and no destructive external DB setup; preserved. No full application or image build was run.

## Verification and resources

Actual focused execution before final review:11 PostgreSQL tests passed individually/serially with zero skips; session browser1/1 passed over all three bases; theme and payout browser2/2 passed on one fresh mobile fixture; retained middleware/negative JWT/theme-token/unit-session focused selection40/40 passed with zero skips. After parent review of the helper, the five helper-consuming PG files were rerun once with deliberately invalid synthetic previous-key/audit-sink settings to establish cleared optional environment boundaries; final results are appended below. Default dependency guards and the unexecuted large benchmark are reported separately, not included as passes.

Observed setup failures: first theme dev launch could not resolve an absolute temporary config path (Astro joins config paths to the root); the next browser attempt timed out because linked installed React renderer files were outside Vite's allowlist. Corrected fixture lifecycle passes a root-relative config path and includes the real linked dependency directory in its fixture allowlist. Subsequent actual theme/payout/session runs passed. No production failure or production code change was found.

Every created PG container and background server was cleaned up; temporary Vite config/cache directories were removed. Metrics artifacts use unique temporary directories. No reserved5459/5468/4630 service, preview database, real Torn/payment endpoint, user database, real key/env file, push/issue/deploy, workflow or dependency installation was used. The temporary local `node_modules` symlink reused installed dependencies read-only, was never staged, and was removed after verification. Parent independently reviews the final tests-only delta; integrator owns serial CI adoption and final production/release checks.

Final verification receipt:

- Reviewed helper boundary rerun:5/5 actual PG tests PASS,0fail,0skip with synthetic invalid rotation material and audit sink configuration supplied; `/tmp/audit2-legacy-must-not-write` does not exist.
- Final public login/favicon middleware addition:1/1 actual PG contracts PASS,0fail,0skip at root/subpath.
- Final sanitized browser lifecycle:theme+payout2/2 PASS,0fail,0skip; own mobile server stopped. Session browser's prior actual1/1 covered all three bases and its real PG was removed.
- Independent small response fixture rerun after output isolation:1/1 PASS,0fail,0skip;60events per kind,50rows returned each, both cursors present;18158legacy bytes versus15295bounded bytes in this fixture. These are fixture measurements, not a production performance claim.
- Focused retained unit selection40/40 PASS,0fail,0skip: report middleware, deployment secrets, session JWT, theme token contrast, shared unit-session fixture. Intentional negative JWT tests unchanged.
- Default guard selection15tests:0pass,0fail,15explicit skips, including the unexecuted large benchmark. These skips add no real execution evidence.
- Retired payout/authorization scripts:expected nonzero exit with actionable replacement; opted-in theme without URL:expected failure, not skip. JavaScript syntax and `git diff --check` clean.
- Final Docker name-prefix listing empty; Astro status reports no mobile or session fixture dev server running. Product/runtime/workflow tree diff from the immutable baseline is empty.
