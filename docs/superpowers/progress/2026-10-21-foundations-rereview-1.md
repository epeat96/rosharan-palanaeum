# Foundation fixes — scoped re-review 1, 2026-10-21

**Integration verdict: blocked by one Important/P1 session authorization defect in the fix.** F2 and F3 are addressed for this helper scope. The original F1 out-of-order response is fenced, but F1's fresh-authority requirement remains unaddressed because a valid newer demotion can be discarded by the remaining timestamp condition.

The baseline report at commit `88176b51d87e5e9a13d4359ac17d4e4becc3dde3`, `docs/superpowers/progress/2026-10-21-foundations-review.md`, is preserved unchanged. This report covers only the requested immutable foundation fix diffs and the coordinator's scoped body-memory/fairness and stderr follow-ups. It does not clear any whole issue, consumer/frontend adoption or migration integration.

## Exact reviewed objects

| Finding | Reviewed commits and packaged scope | Verdict |
| --- | --- | --- |
| F1 | `836707b96d8a6b101261eff39b6794f181e4422e`, `sessions-fix.diff` | **NOT ADDRESSED overall**: original response-order trigger addressed; new Important/P1 fresh-auth regression below blocks clearance |
| F2 | Body-only `7581d3ef2c132c57510932ecf29db1c1df37b7c9..a08114a6ac487262a02dd63fecbb9e731b5c09f8`, `request-body-fix.diff`; committed memory regression `d84071ccd1a41e18b0a76ed18a75f4c5f6ad4314`, `request-body-stress-tests.diff`; final body implementation `fd2896f8f244e60b21e5cb53221a47cb01fb0613`, `request-body-timer-fix.diff` | **ADDRESSED** |
| F3 | `204761421c511638a288158bda923997e1e6bc5d..ac29899714e999bfa82459756a72ac933ea0dcb4`, `audit-events-fix.diff`; final stderr follow-up `c6c445f372ca4785f5ee64eebe05ffc8c93ee420`, `audit-stderr-fix.diff` | **ADDRESSED** |

Packages reside under `/tmp/rosharan-audit-completion/reviews/`. Their SHA-256 values:

```text
sessions-fix.diff              79627dfeda08ad82a8a3f198ed32899d5eefffb9873c57204c36990b2cb80069
request-body-fix.diff          12b2ef45307caf7045789753075a526e5f2bf0bcb5794959fd5ad44e376ec18e
request-body-stress-tests.diff 33a994780032ec88f27a721f5f17b0fadd68a9634ce5e80616116f1471a47b46
request-body-timer-fix.diff    435109373b94a9f4000bc9f3bc5b201437f5e6dec8678180a920aff973f75215
audit-events-fix.diff          2e51b619a5a82a8fad850749406af131c92b6bc3caf2eb0030966c9dac925c4e
audit-stderr-fix.diff          2da36e2e9a1f36c959b3185855cc793a8776dc0a1a7701fd9b00a4580a00e285
```

Pinned `git show` inspection included full changed session service/repository/schema/wrapper and proposed SQL, lifecycle/PostgreSQL/audit-order tests; final request-body implementation, committed memory harness/wrapper and new fairness tests; the event sanitizer, event/sink regression tests, stderr change/subprocess test and accompanying operations documentation. Unrelated admin/roster changes at the body owner's commits were excluded from product review. The stress package's admin fixture-key correction was observed as test setup, not reviewed as route integration.

## New Important finding R1 — a delayed refresh reservation discards valid demotion and returns Leader

**Severity:** Important / P1; authorization requirement remains unsatisfied.

**Exact locations at `836707b`:** `src/lib/session-service.ts:58` sets `patch.verifiedAt = at`, where `at` was captured before the refresh reservation; `src/lib/session-repository.ts:23` still guards authority assignment with `verified_at <= $3` even when the exact `refresh_version` matches. The fenced `UPDATE` then returns a live row containing the older authority, which the service treats as successful fresh authentication at `src/lib/session-service.ts:63`.

**Trigger and evidence:** a deterministic independent probe used the actual pinned service/cipher and unchanged pinned permission predicates, with a repository double implementing both the new version predicate and the PostgreSQL timestamp `CASE`/`GREATEST` behavior:

1. Request A reads a Leader session at time `1000000`, then its `beginRefresh` operation is delayed before acquiring/incrementing the DB version.
2. Request B at `1000100` reserves version 1, validates Leader and commits `verified_at=1000100`.
3. Request A resumes at `1000200`, reserves version 2, and its subsequent upstream validation returns **Member**.
4. A's matching-version `updateLive` passes the row/version predicates, but `patch.verifiedAt=1000000` makes the timestamp `CASE` false. It keeps **Leader**, returns that authority, and emits a successful refresh outcome.

Observed output:

```text
original equal-clock out-of-order trigger: denied older reply; cached Member
newer version with actual Member validation returns: Leader version 2 verifiedAt 1000100
```

A delay before reservation can occur across separate DB connections/processes; no unusual upstream payload or key is required. The probe demonstrates the service/query interaction without making any DB connection. A forced fresh operation can therefore authorize Leader privileges even though its own successful, latest-version validation returned Member. This is introduced by the fix's switch from completion time to the earlier `at` while retaining the timestamp gate.

**Smallest correction:** use the already-matching refresh version as the authority commit condition; do not additionally discard its authority based on a timestamp captured before reservation. Keep freshness time monotonic separately. Alternatively stamp at the reservation/validation start under a design that cannot return unvalidated stored privileges when assignment is skipped. Add a regression that delays A **before** reservation, completes B, then returns Member to A; assert fresh A returns Member or fails closed, never Leader. Preserve the older-in-flight reply/equal-millisecond tests and real-DB version fence. The coordinator received this trigger and routed it to the session owner for the next fix round.

### Why the supplied F1 tests do not catch R1

The new lifecycle test and real-PostgreSQL test meaningfully exercise the original same-clock out-of-order **upstream response** and two independent service/repository instances. The independent probe confirmed that original trigger now fails closed. However, these tests reserve the earlier refresh before starting the newer one and keep a fixed clock. They do not delay version acquisition across different initial read timestamps. The lifecycle repository double also applies `Object.assign`, omitting the SQL authority timestamp `CASE`; a SQL-faithful double or disposable-DB variant is needed for R1. The audit-order test covers persistence errors/null conditional writes, not this successful write retaining stale authority.

## F2 — addressed, including final fairness follow-up

The body implementation now races the entire consume operation once against interruption, eliminating the accumulating pending reaction per chunk. The final `fd2896f` implementation also yields to the event loop about every four milliseconds and checks abort/deadline before and after reads, preventing ready/empty chunks from indefinitely withholding timer/abort callbacks. Byte accounting, fatal UTF-8 decoding, typed safe errors and nonblocking best-effort cancellation remain present.

The committed `d84071c` memory test generates chunks on demand, pauses while the read is still in flight, performs GC, and requires retained heap below 16 MiB before completing valid JSON. This is relevant coverage of the actual baseline failure, rather than a post-completion memory measurement. The `fd2896f` tests add endless immediately available empty-chunk abort and deadline cases. Their code was inspected; the owner's suites were not rerun.

The original independent memory probe was rerun against exact final `fd2896f` source using 300000 one-byte chunks and `maxBytes:300000`. It parsed `0` successfully with about **3 MiB retained heap growth before EOF**, versus about **165 MiB** in the baseline probe, and completed in **485 ms** on Node v24.15.0. Heap figures include harness/runtime overhead and are not production HTTP or OOM measurements. No new Critical/Important defect was found in these body fix diffs.

## F3 — addressed, including stderr follow-up

At `ac29899`, the sanitizer snapshots caller fields once, requires a primitive allowed event name before lookup, and builds the safe event from those local values. Strict array membership checks reject nonprimitive action/outcome values, and scope type/numeric values are copied only after strict validation. The original credential-bearing coercible object cannot reach serialization; cyclic hostile enum input is rejected safely. Added committed tests exercise coercible enums, changing getters, real sink cap fallback, old symlink retention safety and the 256-entry pending-write bound.

An independent probe against `ac29899` verified: coercible and cyclic enum objects produce only fixed `invalid_event` diagnostics with no sink event or synthetic secret; a changing event getter is read once and emits the validated primitive. Probe output:

```text
coercible and cyclic enums rejected; changing getter read once; no secret emitted
```

The scoped `c6c445f` follow-up leaves that sanitizer unchanged and adds one lazily installed stderr error listener plus an unavailable flag, covering asynchronous pipe failure outside a synchronous write catch. The committed subprocess test closes the collector pipe and asserts the request process survives, and operations guidance describes event loss when stderr is unavailable. That test was inspected, not rerun. No new Critical/Important defect was found in these event/stderr fix diffs.

## Evidence boundaries and remaining work

Owner-reported lifecycle/real-PostgreSQL, body composition and event test counts are not represented as independently rerun results. This reviewer ran only focused independent probes for the original session trigger, the newly identified reservation/timestamp interaction, retained body memory and hostile event enums/getters. They used pinned source copied to `/tmp/foundations-rereview-1`, Node's TypeScript transform and data-URL imports; session tests used a SQL-faithful in-memory repository and the exact pure permission predicates from unchanged source base `13519c7`.

No browser session, real key, actual recipient/upstream network, user DB write, migration, owner test-suite repetition or nested worker was used. Schema consolidation, route/frontend adoption, and final application/browser/DB validation remain outside this scope. **Do not clear foundation integration until R1 is corrected and independently re-reviewed against another immutable commit.** Only this new report is committed.
