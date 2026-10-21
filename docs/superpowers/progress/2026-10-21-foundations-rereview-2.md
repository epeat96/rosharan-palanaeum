# Foundation session fix — scoped re-review 2, 2026-10-21

**F1: ADDRESSED, including remaining R1. No new Critical/Important finding in the reviewed fix diff.** This clears only the remaining foundation helper authority finding. F2/F3 retain their separate prior clearance; frontend, consumers, migrations and whole-application verification remain later work.

## Immutable scope

Read the unchanged baseline `/tmp/rosharan-audit-completion/reviews/foundation-baseline.md` and prior `/tmp/rosharan-audit-completion/reviews/foundation-rereview1.md`. The baseline's original F1 and re-review 1's R1 govern this verdict.

- Exact fix: `81d317cf323f311055dfc1d65029b3d4831aa6d5`.
- Exact parent: `836707b96d8a6b101261eff39b6794f181e4422e` (verified from the fix's parent object).
- Immutable package: `/tmp/rosharan-audit-completion/reviews/sessions-fix2.diff`, SHA-256 `684314a7d6da9998b6a8521ecc64dddde1e601b236412f0e0b5b834ac82ff84d`.
- Package paths, blob IDs and added/removed lines match the exact parent-to-fix diff; package context is wider than default `git diff` output.
- Changed objects inspected in full with `git show`: `src/lib/session-repository.ts`, `src/lib/sessions.ts`, `tests/sessions/postgres.test.ts`. Context came from exact fix/parent objects for session service, credential cipher, permissions, auth wrapper, DB pool/timeouts, proposed sessions SQL, implementation plan and requirements. Product callsites of `updateLive`/`beginRefresh` were checked in the exact fix tree.

No mutable owner source or later dependency cherry-pick was substituted for the target hash. This review worktree started at `20a090533754f5c24f5ead7af0beefe36d5fe167`; only this report changes here.

## F1/R1 authority verdict

**Authority CAS and freshness time now have separate responsibilities.** At fix `src/lib/session-repository.ts:22`, PostgreSQL reserves a new `refresh_version` before validation. At `:31`, `authority=COALESCE($4::jsonb,authority)` applies the submitted authority when the row qualifies. At `:33`, the same atomic update requires the matching reserved version, a nonrevoked row, and unexpired absolute/idle lifetimes. At `:32`, `verified_at=GREATEST(verified_at,COALESCE($3,verified_at))` independently prevents freshness time from decreasing. The removed `verified_at <= $3` authority condition was exactly the R1 cause.

The unchanged service supplies authority only after successful same-user/same-faction validation (`src/lib/session-service.ts:50–58`) and passes its reservation to `updateLive` (`:63`). The only product authority-writing caller found is this service; the optional unfenced repository path is used for patches without authority. An ordinary touch cannot overwrite a newer demotion: its null authority parameter preserves the DB row's current authority, and the service returns that updated row (`:66`).

The service still captures `patch.verifiedAt=at` before reservation. That can conservatively cause an earlier next refresh after a long delay, but no longer discards a matching-version Member result. Returning Member while preserving a greater existing `verified_at` satisfies R1. An older reserved Leader response cannot restore authority even with an equal clock or a larger submitted timestamp: its version fails the DB update predicate. The fence is allocated/stored in PostgreSQL, not in a process-local map, so independent processes share the same ordering. Real cross-process execution was not independently performed here.

### Independent focused evidence

New probe: `/tmp/foundations-rereview-2/probe.mjs`, run using `node /tmp/foundations-rereview-2/probe.mjs` on Node `v24.15.0`; exit **0**. It loads the exact extracted service, cipher and repository with Node's TypeScript transform, and the exact pure permission predicates. Repository instances generate their actual SQL against a shared SQL-semantic pool double that checks the live/version predicates and separately models authority assignment and `GREATEST`. This tests the service/query contract, not PostgreSQL syntax, locking, isolation or role grants.

The same delayed-before-reservation scenario reproduces the parent defect and verifies the fix:

```text
parent delayed reservation: Leader; version=2; verifiedAt=1000100 (monotonic, independent of authority)
fix delayed reservation: Member; version=2; verifiedAt=1000100 (monotonic, independent of authority)
independent repository instances, clock delta=0: old Leader denied, cached Member
independent repository instances, clock delta=100: old Leader denied, cached Member
CAS rejects even future-stamped stale version; matching version applies older-stamped Member; empty patch preserves Member
```

The delayed request starts at `1000000`; another request reserves/commits Leader at `1000100`; the delayed request reserves version 2 at `1000200` and validates Member. Both its returned authority and subsequent cached authority are Member at the fix. Separately, a stale version carrying `verifiedAt=9999999` is denied without changing stored freshness, while a matching version carrying the older `999000` applies Member and preserves the greater stored timestamp.

### Null/error branches and freshness

Static inspection covered the unchanged service's exits; focused injections verified these outcomes:

| Branch | Returned authority and freshness behavior |
| --- | --- |
| Missing row, wrong token; already revoked/absolute-expired/idle-expired; missing credential or invalid family | Returns null; no freshness update. Invalid live rows are revoked before return. |
| Decrypt failure | Revokes and returns null; no freshness update. A revoke/audit error propagates without returning authority. |
| Reservation returns null or throws | Null or rejection, respectively; no validation result or freshness patch is committed by this path. |
| Validation returns null, changes owner/faction, or loses family membership | Denies and revokes; no freshness update. Validation throwing returns null after failure recording; recording/revocation errors propagate. |
| Rotation encryption throws before update | Rejects; no freshness write or returned cached authority. |
| Conditional update returns null | Returns null, with denied refresh outcome; no fallback to the initially read Leader. Version mismatch/revocation/expiry cannot fresh-stamp. |
| Update throws | Rejects after failure recording; no authority fallback. The injected pre-write error leaves the timestamp unchanged; an actual DB transport error can have an uncertain write outcome and is not proof of rollback. |
| Event recording throws before update | Rejects without freshness write or returned authority. |
| Event recording throws after successful update | Rejects without returned authority; the validated Member and monotonic freshness can already be persisted. This is truthful persistence, not cached Leader acceptance. |

The executable failure matrix covered 18 initial/reservation/validation/persistence cases plus rotation and before/after-update audit failures. Further focused races revoked or expired the row during validation: the pending refresh returned null, subsequent reservation/update attempts were denied, and freshness did not advance. The live-row predicates remain outside every assignment, so an unfenced touch or credential rotation cannot revive such a row. A failed refresh can increment its reservation counter, but that is not a successful authority/freshness write.

## New cleanup review

**No new Critical/Important breakage found.** `src/lib/session-repository.ts:9–15` clears ciphertext only when the row is absolute-expired, idle-expired, or already revoked, with `credential IS NOT NULL`. The query selects at most 1000 rows using `FOR UPDATE SKIP LOCKED`, clears `credential`, and preserves any previous revocation timestamp with `COALESCE`. It neither assigns authority nor resets expiry/freshness. Selection row locks and the existing live-row update predicates provide compatible ordering with session refresh/touch/revoke; engine-level concurrent cleanup was not executed here.

At `src/lib/sessions.ts:29–42`, maintenance starts on the first repository use after lazy DB import, runs once immediately, then every 60000 ms, and calls `unref()` so the timer alone cannot keep Node alive. Concurrent first calls install one timer within a module instance. Each process/module instance has its own timer; shared DB row locking coordinates batches rather than a separate elected maintenance role. The captured store uses the same pool and runtime role as ordinary session operations. Its SELECT/UPDATE needs are already present in normal get/revoke/update operations; this change introduces no DELETE, DDL, superuser operation or alternate connection credential. Actual role grants/RLS remain part of later DB integration.

The exact wrapper/maintenance source was executed with only its DB import replaced by a fake provider and timers/clock injected in a VM. Assertions verified no DB import/timer on evaluation; one immediate cleanup and one unreferenced 60000-ms timer across concurrent first calls; fixed credential-free logging on purge failure; unchanged request results; and retry on a later tick. Errors from cleanup are caught independently of foreground operations. Pinned DB context supplies 5-second statement/connection timeouts and a 10-second client query timeout (`src/lib/db.ts:16–19`, `src/lib/db-transaction.ts:3–5`); the timer itself has no in-flight guard, so arbitrary never-settling replacement pools are not an independently bounded design.

The actual purge SQL was also checked against a batch model containing live, expired, idle-expired, revoked and already-cleared rows: results were **1000, then 3, then 0**, live ciphertext remained present, and a prior revocation time was retained. This establishes predicates/arguments and modeled batch behavior, not an independently executed SQL retention test.

Retention is best effort: a stopped/unused process, failed DB access, locks or a backlog can delay removal beyond one minute, and no background cleanup runs before first DB use. Only ciphertext is purged; session metadata rows remain. The fix does not promise a strict one-minute per-row deletion deadline. These bounds are recorded without inventing an additional retention requirement or expanding this scoped review into whole-system retention verification.

## Evidence boundaries and disposition

The owner-added PostgreSQL regression at `tests/sessions/postgres.test.ts:40–51` exercises the actual R1 ordering and asserts returned/stored Member. Its new unattended-session cleanup assertion is at `:56–61`. These tests were inspected, not rerun; the owner's reported real-PG red/green and one complete PG test are owner evidence, not this reviewer's independent results. No owner suite was repeated.

Probe SHA-256: `b94127a625037220360289a53726c3013b99e467f6f4bbe786d2d0a5c72bff48`; saved output `/tmp/foundations-rereview-2/probe-output.txt`, SHA-256 `bbf0488acc0518874bc3b66b304de7964c812996bedf3c90f295af60c61c6895`. The script and extracted sources are temporary review artifacts; this report records the durable evidence and limits. `git diff --check` passed for the reviewed fix range.

No product edits, nested workers, real credentials, network calls, user DB access, migration execution, browser/full-frontend tests, issue closure, push or deployment occurred. Only this report is committed. The remaining F1/R1 foundation blocker is cleared for this exact immutable fix; consumer freshness adoption, frontend behavior, consolidated migrations and whole-branch/application verification still require their own review.
