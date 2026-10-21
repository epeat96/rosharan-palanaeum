# Imports credential fence — independent rereview 1

Verdict: **CLEAR** for this scoped fix. The original R1/P2 final-proof revocation/replacement finding is resolved; no additional actionable defect was found in the reviewed change. This is not candidate integration, migration, whole-application, or production deployment acceptance.

## Immutable scope

- Base: `944a4e5cc93a406f3cf541c4dbd7581e728c25a5`.
- Reviewed head: `628844cf5c391140256ece74ad6a4b854061fd81`.
- Original independent review: `c6c08309e03f89efeea457ead137e88fe31d1fc7`, supplied as `/tmp/rosharan-audit-completion/reviews/imports-review.md`.
- Reviewed the complete seven-file diff, the fix owner's report, relevant worker/store/session/transaction dependencies, and regression fixtures. Applied the local AGENTS instructions and Orca orchestration skill. No Astro component/page/style work was performed.
- Executed independent probes against a `git archive` of the exact reviewed head at `/tmp/imports-rereview1-628844c`, with installed dependencies linked from this otherwise clean review worktree. Separate intentionally modified scratch copies were used only as negative controls.

SHA-256 provenance:

| Input | SHA-256 |
| --- | --- |
| Base-to-head diff restricted to worker/store | `29dc058be23a13a6b445c4b045f5b00c8e104a93e6e7125fdf18c96834de0033` |
| `src/lib/import-job-store.ts` | `f34775418876cf0acf592d5b04faa7c4284f4d9f4f4fcf06f74a8e50f24c3bde` |
| `src/lib/import-job-worker.ts` | `29cb75520c77afbb937fb960fe215c63b2ce493d44c3ff07b9431cd8094b16f0` |
| Independent `reviewer-probes.mjs` | `4f47c49a80e9441f6c484212637261c2eab35b4112ffb3aa7bbbeed6cc645824` |

## Findings and authority boundary

There are no required findings, so no defect severity/location/reproducer is applicable. Relevant source locations and evidence follow to make the CLEAR disposition reviewable.

1. **Final proof precedes the exact live-key recheck.** At `src/lib/import-job-worker.ts:42`, the worker captures an encrypted-credential/token-hash fence before obtaining the plaintext key. Lines 68–72 await the final owner/faction proof, then await the exact session key accessor, compare that key, and pass the original fence to persistence. `verifyImportCredential` also awaits response-body processing before resolving. Independent mutations inside that final response's asynchronous `json()` rejected revoke/replacement before `commitPage` was entered. Instrumentation confirmed the second key read occurred after the body completed.
2. **The persistence fence covers changes that a plaintext comparison cannot detect.** `src/lib/import-job-store.ts:13` checks session ID, actor, faction, encrypted credential, token hash, revocation, absolute/idle expiry, membership freshness, and family authority. `getSessionFence` at line 41 captures the encrypted value and token hash transiently. Independent token-only rotation and same-key re-encryption during the final proof both returned the same plaintext from the post-proof accessor and reached `commitPage`, but persisted no raw rows, ownership, counters, checkpoint advancement, or revision. The serialized job row contained none of the plaintext key, encrypted fence, or token hash.
3. **Ordinary session mutations serialize through the atomic page commit.** At `src/lib/import-job-store.ts:126`, `SELECT * FROM sessions WHERE id=$1 FOR UPDATE` acquires a real session row lock after the faction/ownership/job locks. The exact locked row is checked against the original fence. The lock remains owned by `runDbTransaction` through acknowledged COMMIT; no upstream call occurs in its callback. Session revoke/replace use ordinary UPDATEs, which conflict with that row lock. The owner's two-direction revoke/replacement lock probes explicitly observe PostgreSQL blocking and were inspected, not rerun. The new independent expiry probe also observed a real page lock wait through `pg_blocking_pids` under a DML-only role.
4. **Time is checked after the lock wait and after all page writes.** The separate database-clock query at lines 21–22 executes after session lock acquisition, avoiding a timestamp evaluated before a wait. Line 152 repeats the check after raw/legacy/ownership/job/revision writes. Independent absolute expiry while waiting on an unchanged session row rejected the page after the lock became available. Independent idle expiry after the raw INSERT rolled back a new raw row, duplicate adoption, its legacy-retention marker, associations, all page/row/inserted/duplicate counters, checkpoint, and revision; the preexisting duplicate raw row remained intact.
5. **Accepted expiry linearization is preserved.** Expiry is evaluated using `clock_timestamp()` from the final database-clock SQL statement after page writes, against the session row protected by the lock. The subsequent SQL response, JavaScript comparison/return, transaction helper's final timeout-configuration statement, and COMMIT processing leave a nonzero wall-clock interval. Expiry in that interval is outside the accepted promise; the row lock serializes database revoke/replacement rather than stopping time. The owner documents this limitation and the coordinator's accepted ruling in `2026-10-21-imports-fix1.md`. No new expiry policy/schema machinery is needed for this ruling.
6. **Existing failure semantics remain intact.** Lease/cancellation predicates and uncertain-COMMIT recovery code are unchanged. Independent cancellation and replacement of the lease token immediately before persistence produced zero page mutations; cancellation settled as cancelled and a stale writer left the replacement lease's running job alone. A real final-revive COMMIT followed by a synthetic lost acknowledgement retained completed stages, terminal cursors, both associations and revision 2. Last-revive idle expiry retained the completed attack page and left revive counters/checkpoint unchanged. A rejected same-key credential-version change could be retried with a fresh snapshot from the exact original cursor and completed without duplicate counts.
7. **No network under store transaction locks or browser idle extension.** The worker performs proof/data/accessor calls outside `commitPage`; the store transaction contains only database work. Independent BEGIN/COMMIT/ROLLBACK instrumentation asserted zero open store transactions at every synthetic upstream call and key-accessor entry during both rejection and successful retry. The real session accessor was used; stored `last_seen_at` stayed unchanged except in the test deliberately setting it to expired. Session authority refresh retains its existing policy and happens outside the page transaction.

## Independent execution

Installed dependencies with `npm ci --include=dev --no-fund --no-audit`: 415 packages installed; no tracked package or lockfile change. Started only the new labeled `postgres:16-alpine` container `audit2-imports-rereview1-pg`, ID `03a77d7b4b3b09c33ca869310dbfbab0ccc805070ff8b894cfa798c2af14734f`, on dynamically allocated loopback port **32774**. No connection was made to ports 5432, 5459, or 5468 on the host.

The fixture applied only the reviewed pending SQL to its own schema and minimal raw tables, created real encrypted sessions using `sessionService`, and exercised `getSessionTornKey`. Runtime connections used a fresh login role granted schema USAGE and table SELECT/INSERT/UPDATE/DELETE only; assertions verified no superuser, createdb, or createrole rights. All encryption secrets and role passwords were generated synthetic values. Physical `fetch` was replaced with a throwing counter, and its final count was zero.

Command, from the immutable archive:

```sh
IMPORT_TEST_DATABASE_URL=postgres://fixture:fixture@127.0.0.1:32774/imports_rereview \
  node --import tsx --test reviewer-probes.mjs
```

Final result: **11 tests, 11 passed, 0 failed, 0 skipped, 0 cancelled**, exit 0. The cases were:

| Independent counterexample | Observed result |
| --- | --- |
| Revoke during final proof body | Second key read rejected; store not entered; no page effects |
| Replace plaintext key during final proof body | Second key read rejected; store not entered; no page effects |
| Rotate only token hash during final proof body | Same plaintext key passed accessor; store fence rejected all page effects |
| Re-encrypt same plaintext key during final proof body | Same plaintext key passed accessor; store fence rejected all page effects |
| Absolute expiry during actual session row lock wait | Rejected after lock acquisition; no page effects |
| Idle expiry after INSERT of fresh/duplicate rows | Full page rollback, including legacy adoption and revision |
| Idle expiry at last revive proof | Prior attack retained; revive uncommitted; job failed/partial |
| Cancellation immediately before persistence | No page effects; cancelled |
| Lease token replacement immediately before persistence | No page effects; replacement running state retained |
| Lost acknowledgement after real final-page COMMIT | Job/stages remained completed; terminal cursor/counters retained |
| Retry after version rejection, with transaction instrumentation | Fresh snapshot, original cursor replayed, completed; no network inside store transactions and no idle touch |

The first fixture run failed before any product behavior because its cleanup used TRUNCATE under the intentionally DML-only grants. Changing scratch cleanup to DELETE corrected that setup error without broadening permissions. This was not a product failure.

Negative controls used `/tmp/imports-rereview1-mutants`, a separate archive copy. Removing only encrypted-credential/token-hash comparisons made both corresponding probes fail with actual raw IDs `[71]`, expected `[]` (2 failures, exit 1). Removing only the final live check made the idle-after-write probe fail with `Missing expected rejection` (1 failure, exit 1). These injected regressions are probe-sensitivity evidence, not findings against the immutable reviewed head. The final unmodified-head run passed all 11 cases after the final probe edits.

Scratch execution evidence:

| Artifact | SHA-256 |
| --- | --- |
| `/tmp/imports-rereview1-probes.log` | `5349382974f5a176e167c98def131d60bf70bca137f1a8f1d438a62789a838d4` |
| `/tmp/imports-rereview1-version-mutant.log` | `05f728709d86527e40ba53c514c8fdfb9caa4999e70a1577cb5c1b657c305926` |
| `/tmp/imports-rereview1-expiry-mutant.log` | `fa31bd60f7a135880602fdf12d636a01c048b0eb594ff252fe2908ead909167f` |

The owner's **70 passing focused tests are reported evidence**, read alongside their source; this reviewer did not rerun that suite. Existing absolute/idle expiry during final proof and before-store regressions, both revoke/replacement lock orderings, second-page partial/replacement retry, and last-revive revoke/replacement/absolute-expiry coverage were inspected. Independent probes concentrated on the response-body await, token/ciphertext versions, expiry after an actual lock wait, idle expiry during writes, retry, and persistence failure boundaries.

## Cleanup, limits, and disposition

After the final probe, independent SQL queries confirmed the fixture schema and DML role were absent. `docker rm --force audit2-imports-rereview1-pg` removed the container; a subsequent filtered `docker ps -a` returned no resources. No dev server, production runner, nested agent, user database, `.env`, real credential, external Torn request/recipient, push, issue, or non-Orca message was used. Scratch archives/logs remain non-running local review evidence.

Only this report is changed and committed. `git diff --cached --check` passed, staged-file verification listed only this report, and production source hashes still matched the reviewed head before commit. Candidate migration composition, runtime image/build checks, whole-app production tests, browser flows, and deployment acceptance remain separate coordinator work; this review requests no further imports product change.

Live Orca provenance: Run `run_ed3d150be0e2`, task `task_dc32e117d4f2`, dispatch `ctx_a294723dbd0b`, worker terminal `term_9ced5aee-a33f-426b-9bba-e97edd0d9d58`, coordinator terminal `term_51163faf-7b86-48dd-8244-fd48c2b53231`. The required completion message follows this report commit and uses these exact live task/dispatch IDs once.
