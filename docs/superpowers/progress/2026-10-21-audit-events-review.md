# Independent whole-task security-event review — #59

**Verdict: changes required before whole-issue acceptance.** Five P2 findings remain: middleware bypass/correlation, scheduled revocation coverage, refresh-reservation failure coverage, stderr backpressure, and special-file sink blocking. The helper-only delivery also requires the explicitly declared peer composition; that dependency is not itself a defect.

## Immutable scope

- Base: `13519c71ee07f1a414746042faf461d87af26904`.
- Owned delivery: `99dd96a22f7f42bad549afa405b13126fba7c526`; product head: `c6c445f372ca4785f5ee64eebe05ffc8c93ee420`.
- Read execution brief `docs/superpowers/specs/2026-10-21-tasks/audit-events.md`, original #59 in `2026-10-21-issue-contracts.json`, owner report at delivery head, and `/tmp/rosharan-audit-completion/reviews/audit-events-task.diff` (SHA-256 `8d107c77c4e590fa055278c541bfae670a304462009b3fad3ca3fce59c3a7c58`). Inspected all owned source/tests/operator documentation.
- Peer source/tests were read with `git show`, never from mutable peer trees: sessions `20a090533754f5c24f5ead7af0beefe36d5fe167` plus final service/repository `81d317cf323f311055dfc1d65029b3d4831aa6d5`; permission `447823dca3eec8316a33293424922cbd3d65e125`; purge `676177f873d7836c5253dcd509c9e595da300ab4`; guides `c8cd1f70fadb4048518b03a21a635ebafb27b221`; reports `352545d9f5479e3bef4e9371f2c5e5edaef0804d` / `3b09c397e0a2714f0cc233394e4d5a7a4547343e`. Middleware follow-up `ddec3456318f36992501184d1784680f9497a9f4` was additionally inspected to avoid reporting the already-fixed uncaught session-lookup error.
- Prior foundation reviews `88176b5` and `ed4acd1` were read. Their coercible-enum/changing-getter and closed-stderr fixes remain credited; those probes and the owner's 30-test suite were not blindly repeated. A coordinator follow-up also supplied scoped final session clearance `2952fe3d4a34688c00a1873b7f5a8388af4eb57b`, which was inspected; the authority fix remains credited, and the new lifecycle findings below concern separate paths in that same final `81d317c` source.

Line references below belong to the named immutable commit, not the helper branch's older route files.

## Findings

### F1 — P2: middleware skips the operation recorders and breaks auth/response correlation

**Locations:** `src/middleware.ts:13`, `:17` and `:19` at `20a0905`; still present at `ddec345:src/middleware.ts:23`, `:24`, `:26`, `:33`. Related shared-ID implementation: `20a0905:src/lib/auth.ts:16` and `:22`.

**Trigger:** a missing, invalid, expired or revoked session requests a private mutation such as POST `/api/admin/users` or POST `/api/war/clear`. Middleware returns 401 before `next()`, so the handlers' permission/purge denied-event paths never execute. Anonymous/invalid-cookie lookup emits no event either. A session refresh denial/revocation can emit a lifecycle event through `authRequestId(request)`, but middleware calls `apiError` with no ID, allocating an unrelated response UUID. The later error wrapper preserves that unrelated ID. The CSP lookup-error containment fix similarly calls `serverError('Request')` without the request's auth ID.

**Evidence:** source control flow above; a new isolated invocation of actual `ddec345` middleware with a denied-refresh auth shim returned `status:401`, `nextCalls:0`, and `requestIdMatchesAuthEvent:false`. Only framework registration, build-time env, auth and unrelated CSP/return-target dependencies were shimmed; actual pinned response helpers were used. This is a deterministic boundary probe, not full HTTP/session integration. The zero route-event count follows from `next()` never executing; no claim of a production capture is made.

**Impact:** unauthenticated mutation attempts are invisible to the promised event/denial-alert path, and existing auth events cannot be joined to the returned failure UUID. Direct APIRoute tests cannot establish this acceptance boundary.

**Minimal fix:** allocate/reuse `authRequestId(request)` at the middleware boundary and pass it to every middleware-owned response/error. Emit a fixed, allowlisted auth-access denial/failure event when middleware terminates authentication (extend the action schema explicitly if necessary), or centralize equivalent operation-denial recording without reading the body or logging the URL. Avoid double counting route-handled events. Add composed middleware + actual recorder tests for anonymous/invalid/revoked/refresh-denied/lookup-error cases at root and subpath; verify the shared UUID and denial threshold.

### F2 — P2: scheduled expiry revokes sessions without an audit event

**Locations:** `81d317c:src/lib/session-repository.ts:9`–`:15`; scheduler `20a0905:src/lib/sessions.ts:34`–`:40`; skipped later replay `81d317c:src/lib/session-service.ts:39`–`:40`.

**Trigger:** the minute maintenance sweep selects an idle/absolute-expired row whose `revoked_at` is null. Its UPDATE sets `revoked_at` and removes the credential, but returns only a count and never calls the recorder. A later cookie replay sees an already-revoked row and also emits no revocation event.

**Evidence:** immutable query and scheduler inspection; there is no recorder dependency or returned actor identity in this path. The existing event helper only covers `revokeRow`, which the sweep bypasses. This is a concrete missing adoption path, independent of route composition.

**Minimal fix:** return bounded, primitive actor/faction information for rows newly transitioned to revoked and emit post-commit `auth/revoke` events with generated background correlation IDs. Do not log row/authority objects, session handles, credentials or names; distinguish already-revoked credential cleanup from new revocation. Cover idle/absolute sweep success and failure with disposable-store tests and a real recorder assertion. If expiry is intentionally excluded from event coverage, narrow and justify the contract explicitly; the current code and report claim general revocation coverage.

### F3 — P2: refresh reservation errors bypass the failure event

**Location:** `81d317c:src/lib/session-service.ts:50` (same at `20a0905`); contrast validation catch `:54` and conditional-update catch `:63`–`:65`.

**Trigger:** a valid stored session requires refresh and `repository.beginRefresh` rejects, for example during a DB outage or reservation statement timeout. The already-known actor is available, but the rejection escapes before either refresh failure catch.

**Evidence:** new probe against the exact final service/cipher and pinned family predicates, using a synthetic in-memory repository whose `beginRefresh` throws: `rejected:true, securityEvents:0`. The owner's audit-order test covers `updateLive` and revoke persistence errors, not allocation failure. A middleware 500 is not an equivalent structured auth event.

**Minimal fix:** catch reservation failure and record `auth/refresh/failure` with the pre-reservation trusted identity and same request ID before preserving the existing failure behavior. Audit other early persistence failures under the same lifecycle contract; do not emit success before the conditional update commits. Add a reservation-rejection regression distinct from existing update rejection coverage.

### F4 — P2: stalled stderr buffers events without bound

**Locations:** `c6c445f:src/lib/security-events.ts:28`–`:34`, `:77` and `:83`–`:85`.

**Trigger:** the default stderr collector remains connected but stops reading. `process.stderr.write` returns false after its high-water mark; the recorder ignores that signal and resolves immediately. Subsequent events and JSONL overflow/failure diagnostics continue adding to the Writable's memory queue. The 256-write JSONL bound does not bound this default/fallback path.

**Evidence:** new child-process probe using exact immutable event/sink/alert modules, with stderr piped to a parent that deliberately never consumes it. After 30,000 sequential awaited auth-denial events, the child reported `queuedBytes:4507865`, `highWaterMark:65536`, `needsDrain:true`, exit 0. This bounded experiment demonstrates retained buffering, not measured OOM; sustained traffic can keep growing it. The prior EPIPE fix handles a disconnected collector, a different condition.

**Minimal fix:** implement a bounded stderr writer that respects backpressure with a bounded queue/deadline or an explicit drop policy and bounded loss diagnostic. Do not block committed requests indefinitely or recursively log drops into the same full stream. Test an open-but-unread pipe, recovery/drain and simultaneous durable-sink failure; keep the closed-pipe regression.

### F5 — P2: a FIFO blocks before the sink can reject nonregular files

**Locations:** `c6c445f:src/lib/security-event-sink.ts:33`–`:36`; awaited recorder sink at `security-events.ts:83`.

**Trigger/precondition:** the configured private directory contains an owner-created FIFO named for today's audit file. Although the directory is canonical mode 0700 and FIFO mode is 0600, `open(O_WRONLY)` waits for a reader before `file.stat()` can reject it. This requires a local/operator filesystem condition; no remote ability to create that FIFO is asserted.

**Evidence:** new real-temp-directory probe created exactly that FIFO with `mkfifo -m 600` and called the actual immutable sink in a child. At 500 ms its append remained unsettled (neither resolved nor rejected); the parent then killed the child to release the blocked open. No reader or artificial write delay existed. Following events queue behind it, while awaited requests and their subsequent alert call remain pending instead of using stderr fallback.

**Minimal fix:** open with nonblocking special-file protection, then retain descriptor-level regular-file/owner/mode/link checks (a pre-open lstat alone leaves a race). Ensure FIFO/device/nonregular paths reject promptly into the documented fail-open fallback. Add a bounded child-process FIFO regression; do not claim the existing symlink/hardlink tests cover this condition. A filesystem I/O deadline is a separate operational boundary if broader stalled-storage behavior must also be bounded.

## Actual callsite adoption reviewed

| Track / immutable evidence | Source verdict, independent of integration |
| --- | --- |
| Login `20a0905:src/pages/api/auth/login.ts:52`–`:72` | Login event follows revoke/session creation/JWT/cookie result. Verified upstream numeric identity is copied only on success; fixed session scope, shared request UUID, status-derived denied/failure. Failure/denial omit unknown identity. No request key, token, profile name or upstream URL is copied into the event. |
| Logout `20a0905:src/pages/api/auth/logout.ts:8`–`:19`; lifecycle `81d317c:src/lib/session-service.ts:28`–`:65` | Logout shares route correlation with durable revoke, and preserves failure response when revoke fails. Revoke success follows persistence; refresh success follows conditional live-row persistence, denial never claims success. Stored identity supplies lifecycle fields. Sweep/reservation omissions are F2/F3; middleware correlation is F1. |
| Permission `447823d:src/pages/api/admin/users.ts:23`–`:35`, `src/lib/admin-permissions-handler.ts:38`–`:78` | Fresh auth and shared UUID actually wired. Schema-validated target ID, fixed family scope/action, trusted actor; success only after upsert. Denied/failure handler paths exist, membership checked before success, no names/rosters/keys copied. Middleware preemption remains F1. |
| Purge `676177f:src/pages/api/war/clear.ts:3`, `src/lib/import-job-api.ts:81`–`:99`, `src/lib/import-job-store.ts:183`–`:206` | Real route delegates to recorder-equipped API. Success follows transaction resolution; preview has no destructive success. Safe selected range and committed removed association counts only; failure excludes counts. Physical deletion may be smaller due to other factions/legacy retention; documentation correctly describes that distinction. Transaction helper verifies COMMIT acknowledgement before returning. Middleware preemption remains F1. |
| Guides `c8cd1f7:src/pages/api/guides.ts:10`–`:51`, `src/lib/guide-store.ts:9`–`:31` | Real POST/PATCH share auth UUID, fixed family scope and verified actor. Success follows store completion; conflict/denied/failure are classified; no title/slug/content copied. Unchanged save is a successful operation, not claimed deletion. No guide delete route is claimed. |
| Reports `352545d` / `3b09c39:src/lib/report-handler.ts:23`–`:75`, `src/lib/report-runtime.ts:24`–`:26`, `src/lib/report-store.ts:13`–`:55` | Runtime uses shared auth UUID. Save/archive/legacy-name archive await the transactional store; operation strings are validated before selecting fixed actions. Scope is faction, identity from fresh auth, response/event correlation retained; no report name, snapshot, token or ID URL is serialized into events. Restore/version use explicit actions. Payout/history protections remain independent. |

These are actual source callsites, not merely proposed patches. They are absent from this helper-only branch by declared ownership, so composing the correct final owner ranges is still mandatory. The owner report's `2026-10-21-audit-events.md:37` statement that no required callsites remain unidentified is too broad in light of F1–F3.

## Per-criterion verdict

| Original #59 criterion | Verdict and evidence limits |
| --- | --- |
| Auth success/failure/revocation, permission changes and destructive operations emit structured, correlated events | **Incomplete:** direct handler adoption exists with post-persistence success, but F1–F3 leave concrete event/correlation gaps. Peer source composition and middleware-inclusive verification remain required. |
| Keys/cookies/tokens/secret URLs/arbitrary bodies/personal game data are not logged | **Satisfied within inspected event/alert paths:** primitive snapshot allowlist, fixed diagnostics, safe numeric identity/scope and generated/shared UUIDs; no arbitrary source object spread reaches serialization. Previously cleared coercion/getter defects remain closed. This is not a claim that unrelated application logs or a receiver's external configuration were audited. |
| Retention and sink failure behavior documented and tested | **Partially satisfied:** seven UTC days, exact private modes/UID/canonical path, no-follow, descriptor regular-file/single-link checks, retention filename selection, size cap and serialized 256-entry queue are implemented and covered by inspected tests. Fixed fallback and both-destination loss are documented; EPIPE is covered. F4/F5 leave availability failures outside that evidence. |
| Synthetic alert exercises operator path without real recipient contact in tests | **Satisfied at repository adapter/CLI level:** implemented generic HTTPS POST, no redirects/userinfo/fragments, bounded deadline plus abort, discarded/cancelled response body, fixed failure diagnostics, threshold/window and synchronous global cooldown. CLI default/`--dry-run` ignores recipient settings and uses its own mock transport; explicit `--send` is separate and tests inject mock fetch. No live-delivery claim or recipient contact was made. |

## Verification performed and remaining acceptance work

Executed four new, concern-specific probes on Node `v24.15.0`: stalled open stderr, private FIFO, refresh-reservation rejection, and middleware denial/correlation. Sources were loaded from `git show` and transformed with Node `stripTypeScriptTypes` into data-URL modules; no dependency install, application DB, network, real key or product edit was needed. The session probe extracted the unchanged pinned pure family predicates to avoid unrelated Drizzle/DB imports. FIFO and pipe probes used disposable children; FIFO temp storage was removed. Experimental TypeScript-transform warnings were the only harness diagnostics. Probe outputs are recorded under the corresponding findings; no new probe repeated the cleared sanitizer or EPIPE cases.

Owner-reported **30/30 focused helper tests and strict TypeScript green** remain attributed evidence, not a local rerun or whole-application result. Inspected tests have useful boundaries but do not close F1: login-audit calls the exported handler with `sessionService.create` mocked; admin-route uses a real JWT/recorder with session resolution and DB insertion mocked; guides invokes actual handlers with disposable DB/session; purge rollback invokes the API with injected trusted auth/store/recorder; reports handler audit cases inject store/auth, with separate owner-attributed APIRoute/DB evidence. None of those direct handler assertions demonstrates middleware's denied path. Conditional composition/DB test gates must be enabled explicitly and reported with skip counts during final validation.

Before issue closure:

1. Fix and independently verify F1–F5 at immutable replacement commits; preserve earlier coercion/accessor, EPIPE, rollback and refresh-fence regressions. Test new failure boundaries rather than only repeating the green owner suite.
2. Compose the final helper head and peer route/session/API/import/guide/report ranges, including final session reservation-fence changes, plus the middleware owner changes. Inspect the resulting middleware once after conflict resolution. Run the coordinator-authorized integrated checks with real disposable PostgreSQL, actual recorder, synthetic upstreams and mock-only alerts, root/subpath HTTP coverage, post-commit/rollback counts, shared auth/response/event IDs and redaction. Full-suite/build results were not produced in this review.
3. Operator work, separate from code omissions: provision collector retention/access/backup expiry or private persistent single-instance JSONL storage; schedule idle retention cleanup; configure an operator-owned HTTPS receiver and synthetic routing if alerts are desired. Optional alerts, memory-only global cooldown/reset, no retries, collector retention and both-sink event loss are documented tradeoffs, not newly invented blockers. No real receiver exercise is authorized by this review.

Crash limits remain explicit: file fsync is present, but this is not an atomic transaction outbox or tamper-evident ledger. Process/power loss between mutation commit and recording can lose an event; a partial append can leave an incomplete JSONL tail, and directory-entry power-loss durability is not established by file fsync alone. No crash-recovery or production filesystem guarantee is inferred from the focused tests.

Only this report is changed/committed. No nested workers, product edits, real credentials, `.env`/`.envBU` reads, user DB, network requests, dev server, recipient contact, push or issue mutations occurred.
