# Imports ROUND1 credential race fix

Source parent: `944a4e5cc93a406f3cf541c4dbd7581e728c25a5`; owned original product head: `122e6ba277bd7b672d48716f434eff0e493590a2`. This commit contains only import worker/store code, focused import fixtures/tests and this report; integrate this commit without merging dependency composition history. Independent immutable review: `c6c08309e03f89efeea457ead137e88fe31d1fc7`, copied to `/tmp/rosharan-audit-completion/reviews/imports-review.md`.

## Change and authority boundary

The worker now captures the originating session's encrypted credential/token version before retrieving the page key, performs the final awaited Torn owner/faction proof, and then re-reads the exact trusted session key. An absent/different key rejects the page. The transient version is passed to `commitPage`; no credential/version is added to persisted jobs, API output or error text.

`commitPage` requires that version, locks the actual session row with `FOR UPDATE`, compares encrypted credential and token hash, and checks exact actor/faction, current family membership, revocation, absolute/idle expiry and the existing five-minute membership freshness bound. Database wall time is read in a separate statement after the lock is acquired. The session lock survives through the existing atomic raw-row/association/checkpoint/counters/revision COMMIT, so an ordinary DML revoke/replacement either commits first and rejects the page or waits until the page commits. No upstream call, decryption or session refresh runs while this transaction holds locks. A final database-clock check rolls back the entire page if expiry occurs during persistence.

Expiry linearization is the final live-check SQL statement. A wall-clock expiry strictly between that statement and PostgreSQL processing COMMIT cannot be excluded by a row lock/CAS; the lock strictly orders database revocation/replacement, not passage of time. This limitation was sent in status `msg_097d0a892105` and raised in a durable Orca ask before settlement; no schema/session-service/policy change was silently introduced. The coordinator replied: “Accept expiry linearization at the final live SQL check, with revoke/replacement strictly serialized through the page commit. Keep the unchanged expiry policy and document the unavoidable last-statement-to-COMMIT interval precisely. No new schema/policy machinery required. Complete focused evidence and deliver; scoped independent review follows.”

The session accessor retains its five-minute refresh policy and does not extend browser idle lifetime. Lease/cancellation handling, uncertain COMMIT recovery, shared quotas, inclusive pagination, completed stages and retry cursors are unchanged. Direct persistence fixtures now seed sessions and obtain the required fence; encrypted lifecycle regressions use actual `sessionService`/`getSessionTornKey` and a role with schema USAGE and table SELECT/INSERT/UPDATE/DELETE only.

## RED then GREEN

Before production edits, the new actual-encrypted fixture reproduced eight failures: revoke/replacement/absolute expiry/idle expiry during the last awaited owner proof and immediately before store persistence. Each failed `unauthorized raw rows must not persist`, actual `1`, expected `0`; initial summary: tests8/pass0/fail8. The fixture initially rejected URL `options` under production configuration; setting the disposable role search path corrected setup before recording RED. No production configuration validation was relaxed.

```sh
IMPORT_TEST_DATABASE_URL=postgres://fixture:fixture@127.0.0.1:32772/imports_fixture npm test -- tests/imports/session-fence-postgres.test.ts
```

After the fix, those eight cases pass. Added coverage exercises both real PostgreSQL lock orderings for revoke/replacement, expiry after raw INSERT with full rollback, second-page failure retaining the first page, replacement retry from cursor30, and last-revive proof revoke/replacement/expiry preventing whole-job completion. Final focused selection:70 tests passed, zero failures/skips/cancellations.

## Exact verification commands

```sh
IMPORT_TEST_DATABASE_URL=postgres://fixture:fixture@127.0.0.1:32772/imports_fixture npm test -- tests/imports/session-fence-postgres.test.ts tests/imports/jobs-postgres.test.ts tests/imports/handler.test.ts tests/imports/pagination.test.ts tests/imports/shared-budget-postgres.test.ts tests/imports/routes.test.ts tests/imports/transactions.test.ts
node_modules/.bin/tsc --noEmit --strict --skipLibCheck --allowJs --target es2022 --module esnext --moduleResolution bundler --esModuleInterop --types node,astro/client --ignoreConfig src/lib/import-job-worker.ts src/lib/import-job-store.ts tests/imports/session-fence-postgres.test.ts tests/imports/jobs-postgres.test.ts tests/helpers/import-session-fixture.ts tests/helpers/import-restart-process.ts
git diff --check
```

All three exited0. TypeScript and diff checks produced no diagnostics. Exact final targeted test output follows (safe synthetic audit events included):

```text

> awesome-astronaut@0.0.1 test
> node scripts/run-tests.mjs tests/imports/session-fence-postgres.test.ts tests/imports/jobs-postgres.test.ts tests/imports/handler.test.ts tests/imports/pagination.test.ts tests/imports/shared-budget-postgres.test.ts tests/imports/routes.test.ts tests/imports/transactions.test.ts

✔ other key owners or factions cannot write any rows (43.0875ms)
✔ replacement credentials are freshly checked and cannot reuse a prior association (1.306125ms)
✔ reimport counts only persisted IDs and reports duplicates (1.483209ms)
✔ DB failure returns incomplete scope and safe retry counters without leaking SQL (0.652125ms)
✔ first DB failure is never an unconditional success (0.455959ms)
✔ unsafe pagination never receives a key and returns a partial error (0.433125ms)
✔ multi-page cursor cycles terminate with an explicit error (0.756916ms)
✔ a short stationary boundary page probes the remaining seconds instead of failing (0.725042ms)
✔ a retry at the last attack second imports the boundary and checks for later attacks (0.4645ms)
✔ a full page at a stationary cursor remains incomplete rather than skipping a saturated second (0.537666ms)
✔ a cursor at the inclusive upper bound still fetches attacks ending on that second (0.448666ms)
✔ an upper-bound page budget returns a valid range that can be retried (0.599125ms)
✔ an upper-bound database failure returns a nonempty retry range (0.37575ms)
✔ explicit page ceiling returns a retry cursor (0.37575ms)
✔ elapsed upstream budget prevents another page request (0.39575ms)
✔ valid pagination completes and does not import past the requested range (0.377125ms)
✔ malformed upstream arrays fail instead of reporting an empty success (0.267458ms)
✔ ranges longer than 31 days are rejected before upstream verification (0.156917ms)
✔ a stalled upstream response terminates within the time budget without writes (20.183667ms)
✔ an upstream failure after completed pages reports persisted counts and resume scope (2.374875ms)
✔ a stalled page response body is covered by the time budget (26.185ms)
✔ retrying the incomplete scope completes without double-counting previously persisted IDs (1.595542ms)
✔ compatibility import handler rejects an oversized body before upstream calls or writes (0.400833ms)
✔ durable imports expose the PostgreSQL implementation (123.786625ms)
✔ PostgreSQL jobs: idempotency, lease restart fencing, checkpoints, cancellation and stage retry (258.866708ms)
✔ PostgreSQL ownership: two families, selected interval, conservative legacy retention and atomic rollback (299.834ms)
✔ worker performs real page checkpoints, preserves attacks on revive failure, then retries only revives (232.47025ms)
✔ job and clear API validate bounded bodies, authorize exact scope, and emit committed purge counts (178.415709ms)
✔ uncertain attack-page acknowledgement cannot demote an already committed completed stage (464.326042ms)
✔ killing a real worker process and restarting resumes its committed cursor (1715.086375ms)
✔ cancellation during an in-flight page retains committed pages and prevents the fetched page write (246.4315ms)
✔ purge API emits correlated safe failure after real rollback, then success only after committed deletes (595.086833ms)
✔ preview confirmations bind range, expiry and faction revision even when counts stay unchanged (230.236ms)
✔ a concurrent family-B import and family-A clear retain B raw data and its ingestion association (363.731667ms)
✔ non-string metadata cursors fail instead of being forwarded (0.745083ms)
✔ metadata URLs require the expected HTTPS Torn origin and endpoint (0.219667ms)
✔ valid relative cursors rebuild only trusted query parameters without keys (0.607875ms)
✔ missing, repeated, malformed and out-of-range cursors are rejected (0.217833ms)
✔ attacks denies header-only, forged and old identity-only tokens without reading body or job DB (30.246708ms)
{"version":1,"timestamp":"2026-10-21T16:06:02.984Z","event":"purge","action":"raw_data_purge","outcome":"denied","requestId":"1f71ab7c-354b-4763-903d-75ca995735d7"}
{"version":1,"timestamp":"2026-10-21T16:06:02.986Z","event":"purge","action":"raw_data_purge","outcome":"denied","requestId":"d0fe83e5-fbb6-4b0d-817b-84845c72461f"}
✔ revives denies header-only, forged and old identity-only tokens without reading body or job DB (1.883125ms)
{"version":1,"timestamp":"2026-10-21T16:06:02.988Z","event":"purge","action":"raw_data_purge","outcome":"denied","requestId":"1b317b58-d6f2-47ad-8808-e1d08660f196"}
✔ clear denies header-only, forged and old identity-only tokens without reading body or job DB (6.141875ms)
✔ list denies header-only, forged and old identity-only tokens without reading body or job DB (4.224042ms)
✔ start denies header-only, forged and old identity-only tokens without reading body or job DB (3.158333ms)
✔ get denies header-only, forged and old identity-only tokens without reading body or job DB (1.70125ms)
✔ cancel denies header-only, forged and old identity-only tokens without reading body or job DB (1.5885ms)
✔ retry denies header-only, forged and old identity-only tokens without reading body or job DB (1.001209ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.312Z","event":"auth","action":"revoke","outcome":"success","requestId":"a1904841-09a9-400e-a1c3-70ba55699d9a","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session revoke at final-proof cannot authorize a page (345.63325ms)
✔ encrypted session replace at final-proof cannot authorize a page (67.924709ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.458Z","event":"auth","action":"revoke","outcome":"success","requestId":"641a86d7-22c9-40cc-95ce-aed55ed8a0e8","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session expire at final-proof cannot authorize a page (73.324375ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.499Z","event":"auth","action":"revoke","outcome":"success","requestId":"a6876563-864a-49c2-8233-060a4a378cfe","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session idle at final-proof cannot authorize a page (39.176167ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.541Z","event":"auth","action":"revoke","outcome":"success","requestId":"b22f6a7e-0266-472b-8245-4f2f4f2f47a6","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session revoke at before-store cannot authorize a page (66.076166ms)
✔ encrypted session replace at before-store cannot authorize a page (70.041458ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.721Z","event":"auth","action":"revoke","outcome":"success","requestId":"484e10de-6a5f-46f2-bff2-4d33dc2f0142","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session expire at before-store cannot authorize a page (82.646625ms)
{"version":1,"timestamp":"2026-10-21T16:06:03.799Z","event":"auth","action":"revoke","outcome":"success","requestId":"b181ccb6-b5f9-4ff8-bd50-37701eaf8f2b","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ encrypted session idle at before-store cannot authorize a page (75.595416ms)
✔ page session lock serializes revoke after page commit (69.512958ms)
✔ page session lock serializes replace after page commit (54.457709ms)
✔ revoke holding the session lock rejects a waiting page after it commits (84.899167ms)
✔ replace holding the session lock rejects a waiting page after it commits (70.901542ms)
✔ expiry during page persistence rolls back raw row, ownership, revision and checkpoint (387.127834ms)
{"version":1,"timestamp":"2026-10-21T16:06:04.643Z","event":"auth","action":"revoke","outcome":"success","requestId":"0e8b694c-cdba-4289-9d6c-8cc7650c26b2","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ second-page revoke retains the first page and replacement retry resumes its cursor (190.182209ms)
✔ second-page replace retains the first page and replacement retry resumes its cursor (299.942583ms)
{"version":1,"timestamp":"2026-10-21T16:06:05.138Z","event":"auth","action":"revoke","outcome":"success","requestId":"d0384821-0b83-499a-9c66-310341d240d0","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ last revive proof revoke cannot complete the job (194.6445ms)
✔ last revive proof replace cannot complete the job (201.888208ms)
{"version":1,"timestamp":"2026-10-21T16:06:05.468Z","event":"auth","action":"revoke","outcome":"success","requestId":"fdf055c9-ce5c-4a91-adfd-4243330528a4","actorId":7,"factionId":55523,"scope":{"type":"session"}}
✔ last revive proof expire cannot complete the job (147.061042ms)
✔ DB shared budget accounts owner aliases, bootstrap reservations, cooldowns and two OS processes (2106.635458ms)
✔ DB admission outages fail closed with a safe retryable error (2.466334ms)
✔ real Torn boundary reserves every underlying call and persists proved aliases before returning (156.98925ms)
✔ successful owner proof cannot recycle the shared cold-key bootstrap budget (504.325208ms)
✔ import transaction requires acknowledged commit and retains DB timeout protections (1.168583ms)
✔ import transaction rolls back a failed write and retains DB timeout protections (0.828833ms)
ℹ tests 70
ℹ suites 0
ℹ pass 70
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 6566.79825
```

## Resources and Orca accounting

Only a new disposable `postgres:16-alpine` container, `audit2-imports-fix1-pg`, was started with `--pull never` and loopback-only ephemeral port32772; ID `2664ab5c32a174d89fc0eb0566983b08b48a0da66d4fe9bb17f24b6924eef954`. All session/application secrets and role passwords were generated synthetic values inside the fixture. Test pools close and schemas/roles drop in `after`; child restart/quota processes exit. `docker rm --force audit2-imports-fix1-pg` returned `audit2-imports-fix1-pg`; subsequent filtered `docker ps` returned no names. No dev server or production runner was started, and no container/resource remains owned by this dispatch.

No full suite, Astro/application build, worker bundle/image build, existing main DB, real keys, .env, live upstream traffic, push, issue change or nested worker was used. Independent final review and integration acceptance remain coordinator responsibilities; original production-runner evidence was inspected rather than rerun here.

Live dispatch: task `task_c74c86323d5d`, dispatch `ctx_d5d5b2a4d818`, worker `term_67cecf3c-cfdd-4359-8a32-9264e9d097ac`, coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231`, Run `run_ed3d150be0e2`. Root-cause/fence checkpoint `msg_32e37870589b`; RED checkpoint `msg_b63bc33bebf4`; initial GREEN/expiry-boundary checkpoint `msg_097d0a892105`. The final `worker_done` uses both exact lifecycle IDs once; its durable receipt is Orca-owned and necessarily follows this commit.

## Exact source hashes

SHA-256 of the delivered source/tests:

| File | SHA-256 |
| --- | --- |
| `src/lib/import-job-store.ts` | `f34775418876cf0acf592d5b04faa7c4284f4d9f4f4fcf06f74a8e50f24c3bde` |
| `src/lib/import-job-worker.ts` | `29cb75520c77afbb937fb960fe215c63b2ce493d44c3ff07b9431cd8094b16f0` |
| `tests/helpers/import-session-fixture.ts` | `29e0238da9ce4484416601d577fd2761821b4889945a8891865fbb8bac833a04` |
| `tests/helpers/import-restart-process.ts` | `d6f2093d629cb2e7ee96c290fa2f3c7bba71958018bd294b71b2050a3f50734d` |
| `tests/imports/jobs-postgres.test.ts` | `a796adb122dedd7e49c570b6672061ab70229940be7266aad76ef6fae25acbac` |
| `tests/imports/session-fence-postgres.test.ts` | `d33bdfa530f41486d8376e53f4b07b0f811c547e7c649e004c1f3de90b260d4e` |
