# Independent backend remediation review

**Ready: Yes for the reviewed backend scope, including the authorized narrow newer UI correction.** The four previous Important infrastructure findings are cleared. The initially reproduced lost-COMMIT import wording gap was resolved in newer pinned object `3d74a82c29452a804026030515c31d1e06cf92e7`; its four import UI tests independently pass. Separate payout UI uncertainty clearance and final promotion remain coordinator responsibilities.

## Reviewed composition and authority

Task `task_bbd45dc0c413`, dispatch `ctx_a3c96bcb012a`; coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231` owns integration, fixes, promotion and cleanup. This was read-only except this report. No nested workers, installs, builds, checkouts, index/branch changes, real credential/.env reads, DB/container/server/browser mutations, pushes, merges, issue posts or external messages occurred.

Resolved with git rev-parse:

- Original audit range: `01cebd035f44531e229feb36491a5759eaacaa05..1dda91979a62a1ea7df42ac901317b0b020b6c9b`.
- Integration core: `6877f29b85de7e9a2fe3eeeca6814dcaaa2033fc`, parent `1dda91979a62a1ea7df42ac901317b0b020b6c9b`.
- Test fixture shim: `1d4e78dc017b0fd91a28c2cc20da19e5522a26a5`, parent core above.
- DB owned-only: `c3d9956bd86aed6be8dd257f6fdcdb3dcd6ddb36`, parent `d69a52f7e340b10165cf9224b219592d8493f5cc`.
- Initially observed integration checkout HEAD `8767bbe30ab29493874453520770c98728dd65c1` was not the reviewed source.
- Coordinator follow-up `msg_6c662259b59a` authorized narrow inspection of newer `3d74a82c29452a804026030515c31d1e06cf92e7` WarReport/import-ui changes. Resolved reported assembled commit `0e35929fa26d5bbcaffd14084f65898feb429489` for identity only; this report does not certify its full tree or unrelated product changes.

All application/test reads used git objects. The composition takes integration core plus shim on source1dda919 and DB-owned executable/test changes from c3d9956, without treating either branch's moving checkout as integrated evidence. Relevant unchanged helpers came from the pinned source inheritance. DB owned paths do not overlap the core/shim's executable changes. All 35 supplied manifest SHA-256 entries independently match the selected committed blobs, including the seven DB executable/test inputs; the exact blob manifest follows below.

Read original infra findings and product R3/DELETE context, committed stream progress, AGENTS.md, and the requesting-code-review rubric. Nested review delegation was excluded by the task; this worker is the independent reviewer. Consulted official [Astro routing](https://docs.astro.build/en/guides/routing/) and [framework components](https://docs.astro.build/en/guides/framework-components/). Findings derive from pinned executable behavior.

## Clearance of previous Important findings

1. **Middleware declared status, Retry-After and recovery envelope: cleared.** `src/middleware.ts:36-75` keeps response status, redacts unmarked server errors, and preserves only validated import counters, bounded range/resume and authenticated source association. Numeric Retry-After is restricted to1..3600 seconds. Handler-produced errors use the shared correlated JSON helper. Independent actual-middleware tests exercised400/429/499/500/502/504, redaction, unsafe-field stripping and the real handler-to-middleware join. Login/proxy actual HTTP429 coverage is supplied worker evidence, not rerun here.
2. **Staged WarReport partial truth: cleared, including the newer lost-ACK correction below.** `src/components/WarReport.tsx:143-191` preserves completed attacks when revives fail, leaves revives unstarted on attack failure, and displays confirmed counters, failed-batch size, retry scope and backoff. Independent actual component callback tests passed for partial attack, completed attacks/partial revives, and interrupted revive response. Recovery text provides the range; this does not certify a background job or an automatic resume control.
3. **Nonnull payout DELETE bypass: cleared.** `src/pages/api/war/reports/[name].ts:27-36` places no-payout testing inside the DELETE SQL predicate and uses RETURNING. Any nonnull payout JSON is protected, even an otherwise malformed one; absent/JSON-null payout retains ordinary deletion. Under Read Committed, a DELETE waiting on a changed row rechecks the predicate after payout commit. The follow-up SELECT only classifies409 and never authorizes a write. Existing overwrite protection (`src/pages/api/war/reports/index.ts:35-45`) uses the same atomic guard. If deletion wins before acceptance, the payout lock/read returns404; it cannot acknowledge a confirmation against an erased ledger. Real-route two-confirmation/overwrite/DELETE200/200/409/409 is reported in core progress; this suite was skipped in the supplied full299 run, so that total alone is not live DELETE evidence. No independent live SQL run was performed here.
4. **Timed-out active query plus queued rollback returning a contaminated client: cleared.** `src/lib/db-transaction.ts:24-85` owns one client, uses positive read overrides, installs transaction-local statement/lock/idle limits, checks the remaining budget before work, and permits normal release only after command COMMIT. Every failure conservatively releases true after bounded rollback, including application conflicts and successful rollback; rollback failure does not replace the original error. The error-event listener survives through release and prevents unhandled checked-out client events. `db.ts:16-19` sets 5000ms statement/4000ms lock/10000ms idle/read startup limits; acquisition is 5000ms. `configure` bounds business SQL by min(5000ms, remaining budget), with 5000ms network grace; cleanup has its own 5000ms read limit. A discarded server backend may finish at its server limit, but it is immediately unavailable for pool reuse. The 15-second payout budget is checked at operations, not a hard wall-clock deadline for arbitrary never-resolving callbacks; present payout callbacks are synchronous and imports await bounded SQL.

`db.ts:34-38` builds Drizzle over the dedicated query-only adapter; insert execution preserves queryConfig values, array row mode and parsers. It bypasses Drizzle's pool transaction/unconditional release path. Attacks/revives return RETURNING IDs only after runDbTransaction acknowledges COMMIT; aborted COMMIT command ROLLBACK is rejected. Lost acknowledgement can follow an actual durable write: the helper preserves that original failure and discards instead of pretending rollback established absence of writes. There is no automatic retry; import ID conflicts support replay reconciliation. Payout uncertainty/reload UI is separately owned by the product worker; coordinator message `msg_8bea869ebc48` explicitly confirms a pending follow-up for ambiguous payout responses. This review does not certify that later fix.

## Issues

### Critical

None established in this scope.

### Important

None remaining for the reviewed backend composition plus the authorized narrow newer UI correction.

### Resolved during review

**B1 — Lost COMMIT acknowledgement was initially displayed as definitively unpersisted; cleared at 3d74a82.**

- Exact files/lines: `src/lib/import-handler.ts:123-126`, `:149`; `src/components/WarReport.tsx:148-153`. Supporting explicit live test: `tests/db-transactions/postgres.test.ts:233-259`.
- Independent reproduction: executed the pinned DB helper and import handler with a protocol fixture whose INSERT returned IDs1/2 and whose COMMIT persisted them before throwing a lost-acknowledgement error; then fed the handler's actual response to the actual pinned WarReport callback using its committed UI fixture. The database client correctly released true. The response was500 with `partial:false`, `inserted:0`, `duplicates:0`, `failedRows:2`, and the correct resume range1..100. WarReport displayed **“Attacks incomplete: 0 persisted, 0 duplicates. Database write failed 2 rows in the failed batch.”** Two durable simulated rows existed. This was an independent controlled in-memory reproduction, not live PostgreSQL. The supplied live-PG test independently establishes the real committed-two/confirmed-zero state and replay duplicates.
- Impact: truthful import feedback is still false at an explicitly supported transaction boundary. Prior acknowledged-page counts are known lower bounds; the failed batch's outcome is unknown, not evidence of no persistence. A successful retry reconciles safely, but the current message supplies no uncertainty instruction and is incompatible with the stated truthful-count contract.
- Verified correction: newer `src/components/WarReport.tsx:201-206` labels counts **confirmed persisted** and calls failedRows the **unconfirmed batch**, with explicit replay guidance to reconcile unacknowledged writes. Updated `tests/integration/import-ui.test.ts:62-68` covers the lost-ACK envelope. All four updated actual-component tests independently passed. The compatibility envelope remains unchanged: inserted/duplicates are acknowledged counts, partial describes acknowledged completed pages, and failedRows counts the batch whose acknowledgement failed. These fields must not be interpreted as proof that no write occurred; the application now communicates that uncertainty. A new typed field is optional and is not required to clear the application contract. No session, key-storage, schema or job redesign is needed.
- Escalated promptly through Orca as `msg_673765aa4a2b`, then cleared through status `msg_dbb874a105c5` after inspecting the authorized newer object. Earlier reproduction remains evidence for the exact initially requested composition; it is not an outstanding defect in the newer reviewed UI delta.

### Minor

No additional source defect established. The new Docker transaction regression is opt-in (`tests/db-transactions/postgres.test.ts:8-12`); current default CI does not set DB_TRANSACTION_POSTGRES, and `test:db` selects migrations/payout-report rather than this new suite. This limits future continuous coverage, while the explicitly enabled supplied live run provides current acceptance evidence.

## Independent verification versus supplied evidence

**Independently ran, host Node v24.15.0:**

- 76 pinned tests passed, 0 failed, 0 skipped, in a read-only in-memory TypeScript loader: actual middleware 10, actual import UI 3, integration upstream 45, import handler 16, simulated payout store 2. DB is a nonconnecting Drizzle adapter for upstream route tests; Torn is mocked by the tests. This is neither browser nor live database verification.
- Four additional tests independently passed from newer 3d74a82: the three staged import scenarios plus explicit lost database acknowledgement/confirmed lower-bound/unconfirmed-batch/replay wording. This is 80 total successful test executions across original 76 and updated 4; three UI scenarios were intentionally rerun on changed source.
- 6 transaction invariant probes passed: acknowledged success/reuse, application rejection/discard, rollback failure/original-error preservation, lost COMMIT error/discard, command ROLLBACK rejection, and checked-out client error capture/discard. They also verify positive read overrides, parser/rowMode preservation and listener removal.
- Installed pg no-socket protocol probe independently confirmed the underlying failure mechanism: active SELECT survived the15ms read timeout, queued ROLLBACK timed out unsent and was removed, client remained queryable. No socket/DB was opened.
- The combined commit-unknown import/UI reproduction above, exact source manifest comparison35/35, runtime-source hash comparison and both relevant git diff --check commands passed.
- Initial test-loader attempts failed due to the review harness treating a .ts generic as TSX and replacing literal env tokens inside test fixture strings; corrected fileName/env handling yielded the clean76-test run. A separate initial probe needed dependency stubs. These were harness faults, not application failures.

**Supplied, inspected but not rerun:** `/tmp/rosharan-orca-wave1/db-transactions-final-results.json` records ci/check/build/tests exit0 and restoration true. `db-transactions-final-tests.log` has299 total/288 pass/0 fail/11 skip; `db-transactions-green4.log` has13 live-PG tests/13 pass/0 fail/0 skip. The committed progress attributes these to Node22.23.3, Docker Postgres16, temp composition basedd69a52f with overlay1d4e78d and DB-owned changes. I independently matched all35 input hashes to committed objects and read the test implementations: real held locks, actual pg read/queued rollback expiration, backend removal/locks within 6 seconds, clean replacement, acknowledged commit reuse, failed rollback, lost real COMMIT acknowledgement, shorter ambient25ms override, actual imports/duplicate counts/replay. The supplied full run skips the optional integrated report/payout route test and browser tests; core progress separately reports their guarded local runs. Check output0 errors/0 warnings/14 hints and build exit0 are supplied acceptance, not independently executed.

Installed pg8.23.1, pg-pool3.14.0 and Drizzle0.45.4 runtime source SHA-256 values match the DB progress fingerprints; pinned package-lock SHA-256 is `74754c71e41d9360db86a0cd97a3f323e503381560a8c84044c7b89044c3206b`. Positive query_timeout is necessary because installed pg uses `config.query_timeout || connectionParameters.query_timeout`; release(true) removes the client, and Drizzle's pool transaction finally releases unconditionally. The wrapper avoids both original hazards.

Shared adoption inspected: report enrichment uses fresh verifyImportCredential with session owner/faction equality before roster/SQL; payout handler uses shared canManagePayouts. Independent quota tests cover fresh direct proof without bootstrap duplication, owner-wide exhausted quota, typed status preservation, HTTP429 and Torn JSON code 5 during proof/later import pages, and roster failures before SQL. Guarded CI runtime URL derives only fixed local dummy DML-role credentials; smoke creates/grants the role after guarded URL validation and verifies DDL denial, while migrations use the distinct admin role. No real credentials or production role policy were exercised.

## Assessment and limits

**Ready: Yes for this backend scope plus the narrow 3d74a82 import UI correction.** Database cleanup and atomic payout-history protection have a sound implementation with scoped independent probes and matching supplied live evidence. B1 is resolved; obtain separate payout/product uncertainty clearance and verify the final assembled object before promotion. Coordinator owns integration, release cleanup and any final checks; this report authorizes no merge or deployment.

Deferred session revocation, browser key storage, global purge ownership, full payload schemas, background/schema jobs and complete report provenance remain outside this wave. No blanket39-issue completion, final image/source scan, production outage/load behavior, real browser/device accessibility or real money transfer is certified.

## Exact source blob manifest

Every entry below independently matches the supplied combined-source SHA-256 manifest. `integration` means object 1d4e78d (core plus fixture shim); `DB` means object c3d9956. Additional inspected unchanged helper blobs are listed afterward.

| Selected object | File | Git blob | SHA-256 |
| --- | --- | --- | --- |
| integration | `.github/workflows/ci.yml` | `f72a1556550cf454182c9249aa7ea81e6cecf5b6` | `f5fac563df4e2b225ab9577dcc4d9a33b42d406c1e7460a26fa4012b1a80783c` |
| integration | `docs/superpowers/plans/2026-10-13-integration-contracts.md` | `f77ec4e05897da78d12272331721efe46784b2c2` | `14ec54af58bf19fed596992bf1a8e63f45b72307237394ea2e7e9140c0170a36` |
| integration | `docs/superpowers/progress/2026-10-13-integration-contracts.md` | `15217989980bd31d2b9c3a939c291bc70ccbd140` | `9c2c86468bffbb94148e21fd4ae99cd250422d034972bbf15d1947007c7a5b0c` |
| integration | `src/components/WarReport.tsx` | `e1f8d798045def95cf87d18ba2869a9022d584d4` | `d9f593d5c0abe79dc67c2c05cb339810814a1eceb317d8c8b024f7bfddb6ac8d` |
| integration | `src/lib/import-credential.ts` | `68d6958185e6daf71380a9a217dea6ae676300f5` | `4a8837ff01666ba5d411b0e88482c2e6db52ecaa4a4bbf3a3f04c622bd96f734` |
| integration | `src/lib/import-handler.ts` | `5f4690f41b1ccf72b6ffc6967392d40c3471f763` | `164189402f80070c2fe6e8ac2bdc4a5c89ea722e8f4a6c034dd268fbd8c216a3` |
| integration | `src/lib/payout-handler.ts` | `215bee3f870c2f653acaa6e1301d9f0a281938ff` | `44fa70ac55677338c852f3f698b907b9118b9baaafdc496b670b5633baa029b2` |
| integration | `src/middleware.ts` | `6425063027da9e58ace69a519e5f0e2aa6d02e44` | `7f800f72ebe2c63c0531f95b8b812cbee106645d1d4a8576731d586f6d969a6e` |
| integration | `src/pages/api/war/get-war-times.ts` | `70ff6775869c92bb2826ba572a267b3548dd8fb0` | `b950c438dee273cfac31763036600e2faaa96782f34d283c030e31873b318fa2` |
| integration | `src/pages/api/war/report.ts` | `5632b8cde40dd7036600485517cbfe37376ce7d0` | `48db46356c11c025b119c6e45b2e4a6f944b85cf27346167a11f887c59fac504` |
| integration | `src/pages/api/war/reports/[name].ts` | `e7c6410c225aa455a2c7734d19e16a2211d8fce6` | `79a3df0a308f16986a138f2e5a7c43637a29e6dee72263187798803c05bf268b` |
| integration | `tests/authorization/auth.test.ts` | `7fe85443d6bd0ef27c17659b377265dc0b83ea62` | `37e2d1e9905eda26e73c579233c613a9be99be796db4a4393dcd2a8acc49831a` |
| integration | `tests/authorization/routes.test.ts` | `165e106df56301363c301e955136c4b9deec4300` | `882aff703ac3150015460634d2211130ed19ed59b69c941b3b2e22a71c96c734` |
| integration | `tests/ci/browser-smoke.test.ts` | `4f2e7a9e02ba37eb8d86a3cecd1c0b9d7feea47e` | `ba96c0b596b12e22eccfda03c63f1e558725a4a05e4d5e4a3c10074a4146f8cf` |
| integration | `tests/ci/database-safety.test.ts` | `138d6ba991f278fccc64309df8536cea666bd664` | `3a6c3b36d4675caebf6f95b795426243c93259ce8830182e1d93aab053bf7dd6` |
| integration | `tests/helpers/dependencies-database.ts` | `4fc49b0ec3b1ca230a82bf32557bedf689f61204` | `eb35f45140fa270f6e4990c66d13cb283cb7ab332da3bebd52c5ed4c17328bc9` |
| integration | `tests/helpers/dependencies-integration.ts` | `3d6b864affa7f58791df31befc4cb840e994d7f8` | `16dd6f0085ace26928d921d17639f91cb606de6b2e54f1c01d294168a1cd6a07` |
| integration | `tests/imports/handler.test.ts` | `efee6ac57cc71aa18fa0bde1133ea4ee17d6279d` | `56bf7100570b60dc66ed0443b06f1bc559799e7961a2557df602752892f41bd8` |
| integration | `tests/imports/routes.test.ts` | `4458f59429db0788564dd19d796b1a0feae32bf4` | `57b3baa77ee443c635a07007ef13a6295e8513c269c75244e6ca40077b966c9c` |
| integration | `tests/imports/transactions.test.ts` | `09c64f8cdf8de50f902a400b968fd078f6d1ad91` | `e390f1fbaf9c6f9b440abbe00439e2f1fcf82b6895e4fe7222df8df2f9358941` |
| integration | `tests/integration/http-contracts.ts` | `c3c29a766042ef360d5e82ad213cbc3efde879cd` | `763fa6fa7612b103b77b6977f74c669f9e1358a47814fc7d6d05ae4e7e842b43` |
| integration | `tests/integration/import-ui.test.ts` | `ee6b112a34c879b6fd060498eca74b9550eb0923` | `767cb2b02ad01a1a0ec7a899814aab4d0eb452feadb3f8905a726c4a69d8a5e9` |
| integration | `tests/integration/middleware-contracts.test.ts` | `27159b1d2323664e8ead7ca1a52ac7acc245bbe2` | `d94a3cdfe6d324bb12ec183e895bec4b8dd5e69e79ff09a4923502315f20fc3e` |
| integration | `tests/integration/payout-report.test.ts` | `4de324e45529f687bc4166249129e0f73f062010` | `89d6ffc13970cc405716c2dcb35d52e93f7578503d5258c6341c7e5e27c39d7c` |
| integration | `tests/integration/upstream-contracts.test.ts` | `bb823c03471de649d98d1bd2ebdabae162301c80` | `f08f1f86b968f49c64135f8a0014df08180a42c3ff7a964f3f1142aeb0cd69c2` |
| integration | `tests/payouts/handler.test.ts` | `de3b53dc2f96e152355b3d5399cc3ab3ba3900bb` | `a0f04619f66398a8eb06e2eb8e77361a2e1c023ce411f8593b04db50c6ae28c3` |
| integration | `tests/payouts/store.test.ts` | `74ef5adc1d2d2a0dc438f99dddc716a619d99d79` | `bb06e706391405af8d90105861f7ebe84dd93b839d22a40daf85b55a0a760023` |
| integration | `tests/upstream/routes.test.ts` | `f5be1c3abf6e05b6d272d3e1d51b4b73be381ca9` | `bd5a0e8b2c0724cabc2a3f8127e43c6df6da40106576ef12cd050dee15947ff8` |
| DB | `src/lib/payout-store.ts` | `68b29390075c7ebaf8b9c48d5b2e7314b9c38610` | `c3b9d617f398f27c03a9dc4b4f751c51996a198c7dbf5cc555d14dca7991da3e` |
| DB | `src/pages/api/war/fetch-revives.ts` | `b8fc7f32c13f19e5f5987074d001f8d29a3ee788` | `7a0cd839270490de350ce7f1e1e708da7c0d56f165d2724462ba727d751b78f4` |
| DB | `src/pages/api/war/fetch-attacks.ts` | `f656507e9953955eca2a5b62a13c9b799e580029` | `3a90b9ab0bfa2301532dddc37c29d9c8ef4c1e25e1c0dbfefa249fa413f2dddc` |
| DB | `src/lib/db.ts` | `7472ebbcbf007177b5a5f12f7dd267bd21816ee2` | `c421948552b141c3ec660d655ea2962831377942f21dd3d938a597802a743c7a` |
| DB | `src/lib/db-transaction.ts` | `e7f789b11a4437cbe6cc12828688114e844ab871` | `11e03395a4fded0bcb1c241995ce43e617f1aa5908d0b498c11e107c3473e3d2` |
| DB | `tests/db-transactions/postgres.test.ts` | `c5be9777459e7ae6020481e17aa6f8ffebd6af63` | `d640b580c6fa15b1df736879c5b4ac61cc96e8fe802f4650631eef246f5981d3` |
| DB | `tests/db-transactions/disposable-postgres.ts` | `9174c0adf46bf4fd71cc5aa64a1208355ad79162` | `a69bc489622b5aa227a29ee23572b61e3395e70a801be840b5ff0f5cc5190605` |

Additional pinned helper/context objects read (git blob IDs):

- `1d4e78d:src/lib/permissions.ts`: `da0bdb234c5eb1bcd558e67e2a22ce4a1ac04bda`.
- `1d4e78d:src/lib/upstream-client.ts`: `8ad2fd02d8dbde9fb277f5f18a8677fc5b2618da`.
- `1d4e78d:src/lib/torn-api.ts`: `67f1117bf2d69b318b1055a4f9cc1517f612781f`.
- `1d4e78d:src/lib/request-limits.ts`: `b2b2a3c1158d6c1a4ac48481259e53b0ac3e529e`.
- `1d4e78d:src/lib/upstream-fetch.ts`: `da262d3e63d15d42522e568110046408c9086c86`.
- `1d4e78d:src/pages/api/war/reports/index.ts`: `ead0210ee96def222d22799b35764a6748b3b238`.
- `1d4e78d:src/lib/schema.ts`: `76f4bedc5d475ff395ed759f48b514e182981be4`.
- `1d4e78d:src/lib/auth.ts`: `4b0ac9a74b59cce08d01208efed088819c4b7867`.
- `1d4e78d:src/lib/jwt.ts`: `dbd51200320d4a7b3cfa01a6bf242a827d30baa6`.
- `1d4e78d:src/lib/payout-service.ts`: `f47bb290942b5a3a6b88f8fb01fad065a200f9d8`.
- `1d4e78d:scripts/run-tests.mjs`: `95e6055df531fe8db3762dd81f2f376e165d50a5`.
- `1d4e78d:package-lock.json`: `dd3bb63b8fe2d00b4e2c27857fb406b094078765`.
- `c3d9956:docs/superpowers/progress/2026-10-13-db-transactions.md`: `2941aa3dbf55be7442cc7d955b06e7f7eb2bf6cb`.

## Authorized newer import UI correction manifest

Only this narrow import wording/test correction was additionally cleared; unrelated payout-parent/permission behavior in 3d74a82 is product-review scope. The supplied 35-entry temp combined manifest predates these two changed blobs and is not evidence of testing the newer UI.

| Commit | File | Git blob | SHA-256 |
| --- | --- | --- | --- |
| `3d74a82c29452a804026030515c31d1e06cf92e7` | `src/components/WarReport.tsx` | `d8f3aee6f4bd42bff0267036e34191f3e61cd29d` | `e3c49b64563224aff6bfcd24b30e8df50a177b2dd1b1c22ef2531c8c500aaa8b` |
| `3d74a82c29452a804026030515c31d1e06cf92e7` | `tests/integration/import-ui.test.ts` | `e09765756bd446747bd5773fc9fcff88f4a50eed` | `b721c4dffb933a97285590bb2b93b66953893aa7652383506d3cdff5ab887097` |
