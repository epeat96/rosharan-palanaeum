# Database transaction cleanup implementation plan

> **For agentic workers:** Execute inline using superpowers:executing-plans; dispatch prohibits nested agents.

**Goal:** Prevent timed-out payout/import transactions from returning busy or open clients to the pool.

**Architecture:** A shared explicit transaction owner checks out one pg client, applies server statement/lock/idle transaction bounds below per-query client network bounds, and binds Drizzle to that client for imports. Only acknowledged COMMIT returns a reusable client; every failure attempts bounded rollback and discards the client without replacing the original error. Import RETURNING IDs become counts only after acknowledged commit.

**Tech stack:** Installed pg 8.23.1, Drizzle 0.45.4, Astro, Node 22, disposable Docker Postgres.

**Spec:** Dispatched task task_732aebeac43c / ctx_fa0ab07cafb7 and Important finding 3 in `/tmp/rosharan-orca-wave1/review-infra.md`.

## Constraints

- Edit only assigned DB/payout/import route files, new db-transaction helpers/tests, and this plan/progress report.
- No schema/package/.env changes, real credentials/data, deployment, pushes, merges, issue closure, or nested agents.
- Preserve public callback/API/JSON contracts and committed-ID accounting; failed COMMIT has unknown outcome.
- Run heavy checks through `/tmp/rosharan-orca-wave1/run-check.py`; no server needed.

## Review focus

- Client timeout while server waits for a lock: connection must disappear without leaving a transaction or lock.
- Server cancellation: original error survives bounded cleanup, next transaction succeeds.
- Rollback failure: no client reuse and original error retained.
- Unacknowledged COMMIT: no success count or automatic retry; persisted data may exist and requires reload.
- Successful COMMIT: duplicate import rows do not inflate committed counts and the client is reusable.

## Task 1: Payout cleanup and explicit transaction owner

Files: new `src/lib/db-transaction.ts`, modify `src/lib/payout-store.ts`, new `tests/db-transactions/postgres.test.ts` and disposable fixture helper.
Interface: `runDbTransaction<T>(pool, work, options?) -> Promise<T>`; payout signature unchanged.

- [x] Write and run a failure-before-fix real Postgres long-row-lock regression against updatePayoutLocked; assert the released client leaves no transaction and clean next mutation succeeds.
- [x] Implement bounded transaction ownership and route payout SQL through it; server statement/lock and idle transaction bounds, positive per-query client timeout greater than server limit, bounded rollback, conservative failure discard.
- [x] Verify client/server cancellation, rollback failure, unknown COMMIT outcome, and successful reuse.

## Task 2: Import transactions

Files: modify `src/lib/db.ts`, `src/pages/api/war/fetch-attacks.ts`, `src/pages/api/war/fetch-revives.ts`; extend new tests only.
Interface: `withDbTransaction<T>(remainingTime, work) -> Promise<T>` supplies client-bound Drizzle; handler interface unchanged.

- [x] Write and run a failure-before-fix import conflict-lock regression through both real route handlers.
- [x] Replace pool-managed Drizzle transactions with the explicit owner; derive statement limits from remaining deadline and only return IDs after commit acknowledgement.
- [x] Verify both routes committed IDs/duplicates and timeout failures on disposable Postgres.
- [x] Coordinate existing fixture normalization with the integration-contract owner rather than editing shared tests.

## Task 3: Final evidence

- [x] Fresh patched npm ci; run Node22 exact final check/build/full tests and explicit disposable Postgres tests through the check runner.
- [x] Self-review owned diff, record source hashes, exact results, limitations, and fixture cleanup in `docs/superpowers/progress/2026-10-13-db-transactions.md`.
- [x] Commit owned fixes, check Orca inbox, and send exactly one authoritative worker_done with real report path.
