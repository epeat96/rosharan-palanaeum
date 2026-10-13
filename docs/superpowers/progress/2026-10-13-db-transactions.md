# Database transaction cleanup evidence — 2026-10-13

Task `task_732aebeac43c`, dispatch `ctx_fa0ab07cafb7`; initial isolated base `d69a52f7e340b10165cf9224b219592d8493f5cc` (assembled integration plus guides fix). Scope is Important finding 3 in `/tmp/rosharan-orca-wave1/review-infra.md`, whose pinned range ends at `1dda91979a62a1ea7df42ac901317b0b020b6c9b`.

## Verified root cause and change

Installed pg **8.23.1**, pg-pool **3.14.0**, Drizzle **0.45.4** match the review. In `pg/lib/client.js:702–741`, a non-pipeline read timeout rejects locally without canceling the active server statement, and removes an unsent queued rollback. Drizzle `node-postgres/session.js:180–194` releases its checked-out pool client unconditionally. The original payout-store does the same even when rollback fails; it also replaces the original error with the rollback failure.

`runDbTransaction` now owns one dedicated checked-out client through acknowledged COMMIT. It sets transaction-local statement bounds to `min(5000ms, remaining import budget)`, lock bounds to `min(4000ms, 80% of statement budget)` (at least 1ms), and idle transaction timeout to 10000ms, refreshing before each business query and COMMIT. Positive per-query pg read timeout is statement bound plus 5000ms network grace; zero is deliberately avoided because installed pg treats it as ambient fallback. Payouts have an overall 15000ms budget checked at each operation; imports retain their existing remaining-time callback. Pool startup bounds also use 5000ms statement, 4000ms lock, 10000ms idle transaction, and 10000ms client read limits; connection acquisition retains 5000ms.

Any transaction failure attempts rollback with an independent 5000ms client timeout, preserves the original failure, and calls `release(true)` to discard, including application conflicts after acknowledged rollback. Only a result whose command is COMMIT permits success and ordinary reuse. Checked-out client error events are observed until release; idle pool errors retain the existing handler. Import Drizzle instances bind to the dedicated promise-query adapter, preserving row modes/type parsers and bypassing Drizzle's pool release path. Payout callback and route/JSON interfaces are unchanged. Returned import IDs reach the handler only after acknowledged COMMIT.

Tradeoffs: conservative discard incurs a reconnect on ordinary validation/conflict failures and adds server-limit setup queries. A rejected COMMIT can have written data; no automatic transaction retry or claim of “no write” is made. Existing idempotent import replay detects persisted duplicate IDs, and payouts must reload the ledger before deciding whether to retry. This task does not change shared recovery UI/JSON policy. Postgres 16 supports idle transaction limits, not the newer transaction_timeout setting; remaining-budget checks plus statement/lock/idle limits provide the applicable bounds. A disconnected backend waiting in Postgres can notice socket closure only at its server limit; the pool removes it immediately and tests verify backend disappearance within 6 seconds, with no locks afterward. JavaScript event-loop starvation and a future callback that never resolves are not covered by a hard process-level deadline; current payout callbacks are synchronous and import callbacks await bounded SQL.

## Failure-before-fix evidence

All live tests create a unique no-volume `rosharan-db-transactions-<UUID>` Docker container, random loopback-only port, dummy credentials, and fixture migrations. They ignore DATABASE_URL for fixture selection; only the resulting unique fixture URL is assigned to the test process. No production compose service, real credentials/data, or .env file is used.

- Original source, `/tmp/rosharan-orca-wave1/db-transactions-red.log`: **2 pass / 4 fail** (6 including parent). Payout, attacks and revives each left an open backend transaction after the approximately 10-second client-query plus queued-rollback timeout, and still held it after the 2-second observation window. Successful committed import counts passed.
- Expanded original payout on Node **22.23.3**, `/tmp/rosharan-orca-wave1/db-transactions-red-payout-expanded.log`: **8 pass / 5 fail** (13 including parent). Expected failures: long-lock open transaction, forced real pg client read timeout plus unsent rollback retained a pool client (`1 !== 0`), rollback failure replaced the original mutation error, and lost COMMIT acknowledgement reused the client even though the write committed. This run temporarily restored only the pinned payout file with a Python try/finally, then restored the fixed source; current imports/helper stayed fixed.
- Fixed source on Node **22.23.3**, `/tmp/rosharan-orca-wave1/db-transactions-green4.log`: **13 pass / 0 fail / 0 skip**. Coverage includes payout lock wait, confirmed success reusing the same idle PID and resetting LOCAL settings, actual pg read cancellation plus queued rollback timeout, zero surviving backend locks, clean replacement transaction, unacknowledged rollback preserving original failure, lost COMMIT ACK with a real committed write, shrinking import deadline despite ambient 25ms client timeout (server SQLSTATE 57014), and both real import routes' conflict locks, committed RETURNING ID/duplicate counts, lost COMMIT ACK and idempotent replay.

Intermediate failures were investigated and corrected: new test typings needed a narrow runtime PID cast because @types/pg omits processID and explicit promise overload for connect; independent fault pools prevent test contamination. An initial forced-disconnect assertion waited only 2 seconds, shorter than the intentional 4-second server lock bound; it now asserts immediate pool removal and bounded backend disappearance separately. The changed assertion fails immediately against the original payout implementation and passes against the fixed helper.

## Integration verification and final state

Final implementation and scoped verification are complete. Initial pre-shim full Node22 suite was **157 pass / 8 fail / 11 skip** (176): authorization auth/routes, imports handler/routes/transactions, upstream routes failed existing weak dummy database fixture validation; two payout-store tests lacked raw-client error listeners/config normalization. The integration-contract owner, not this worker, made their adaptations in core `6877f29b85de7e9a2fe3eeeca6814dcaaa2033fc` and test-only shim `1d4e78dc017b0fd91a28c2cc20da19e5522a26a5`. Those commits are a prerequisite for the final integrated green suite; they are **not part of this owned-only commit**.

Coordinator reply to the recorded assembly question explicitly authorized a temporary pinned-file overlay of paths changed in `1dda919..1d4e78d`, restoring them before committing. Python try/finally backed up all originals, applied only those foreign paths, and restored every file after verification. No owned production path overlaps that overlay. Exact final combined results on Node **22.23.3**, all through the required check-slot runner:

| Check | Result | Full log under `/tmp/rosharan-orca-wave1/` |
| --- | --- | --- |
| Fresh patched `npm ci` | exit 0; 453 packages installed; existing 4 moderate audit findings | `db-transactions-final-ci.log` |
| Combined `npm run check` | exit 0; 164 files, **0 errors / 0 warnings / 14 hints** | `db-transactions-final-check.log` |
| Combined `npm run build` | exit 0 | `db-transactions-final-build.log` |
| Combined `DB_TRANSACTION_POSTGRES=1 npm test` | exit 0; **299 total / 288 pass / 0 fail / 11 skip**, including all 13 new live-PG tests | `db-transactions-final-tests.log` |
| Restored owned-source `npm run check` | exit 0; 159 files, **0 errors / 0 warnings / 14 hints** | `db-transactions-scoped-check.log` |
| Restored owned-source `npm run build` | exit 0 | `db-transactions-scoped-build.log` |

Exact invocation prefix: `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npm exec --yes --package=node@22 --`, followed by each npm command above. The PG-only green run used `DB_TRANSACTION_POSTGRES=1` with `node scripts/run-tests.mjs tests/db-transactions` after the same prefix. The full combined command sets that variable only for the tests subprocess. Command argv/exit records are in `db-transactions-final-results.json`; the exact base, overlay SHA, and SHA-256 of all combined production/test inputs are in `db-transactions-combined-source.json`. The owned-source fingerprints below match that combined manifest.

All ephemeral `rosharan-db-transactions-*` Docker containers were removed after both successful and failing runs (final filtered `docker ps` returned no names). No dev server was needed. Build emits the pre-existing missing `src/icons` warning; no new check warning or error remains. No schema/package/.env changes, production operations, deployment, push, merge or issue closure occurred. Final integration merge/review and rerun against the coordinator's assembled commit remain coordinator work; live production, network outage, all optional smoke/deployment/database suites, and load behavior are not certified here. Default tests intentionally skip the Docker suite unless `DB_TRANSACTION_POSTGRES=1`; final validation explicitly enabled it. No nested agents were used; owned diff self-review found no remaining defect, and independent pre-merge review is requested from the coordinator.

## Source and runtime fingerprints

SHA-256 of installed source examined after fresh npm ci:

| Source | SHA-256 |
| --- | --- |
| `node_modules/pg/lib/client.js` | `ad6aa93c26b0bf26db1f2ebe74216212790a04c41af5585c63760f9fa8322a32` |
| `node_modules/pg-pool/index.js` | `6f304776edaabde2954cbf8c4366fa6d9512bfba0e408e78cc56b3c46c69d058` |
| `node_modules/drizzle-orm/node-postgres/session.js` | `cfcc5e8c5a4a8c02603905e8fad619981af13a42e3221b58e2878be0a4058855` |
| `package-lock.json` | `74754c71e41d9360db86a0cd97a3f323e503381560a8c84044c7b89044c3206b` |

SHA-256 of the final owned executable/test source:

| Source | SHA-256 |
| --- | --- |
| `src/lib/db.ts` | `c421948552b141c3ec660d655ea2962831377942f21dd3d938a597802a743c7a` |
| `src/lib/db-transaction.ts` | `11e03395a4fded0bcb1c241995ce43e617f1aa5908d0b498c11e107c3473e3d2` |
| `src/lib/payout-store.ts` | `c3b9d617f398f27c03a9dc4b4f751c51996a198c7dbf5cc555d14dca7991da3e` |
| `src/pages/api/war/fetch-attacks.ts` | `3a90b9ab0bfa2301532dddc37c29d9c8ef4c1e25e1c0dbfefa249fa413f2dddc` |
| `src/pages/api/war/fetch-revives.ts` | `7a0cd839270490de350ce7f1e1e708da7c0d56f165d2724462ba727d751b78f4` |
| `tests/db-transactions/disposable-postgres.ts` | `a69bc489622b5aa227a29ee23572b61e3395e70a801be840b5ff0f5cc5190605` |
| `tests/db-transactions/postgres.test.ts` | `d640b580c6fa15b1df736879c5b4ac61cc96e8fe802f4650631eef246f5981d3` |

Disposable image `postgres:16-alpine`: local ID `sha256:d394728dee24b7791f1969c683f8b8410fe57450713a1db2aff5a500f0f98ab0`, repository digest `postgres@sha256:4e6e670bb069649261c9c18031f0aded7bb249a5b6664ddec29c013a89310d50`.

Consulted [Astro routing](https://docs.astro.build/en/guides/routing/), [pg client API](https://node-postgres.com/apis/client), [pg pool release/destroy](https://node-postgres.com/apis/pool), and [Postgres 16 statement/lock/idle settings](https://www.postgresql.org/docs/16/runtime-config-client.html); conclusions also checked against the exact installed driver source and real disposable Postgres.
