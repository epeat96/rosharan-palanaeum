# Early foundations review — 2026-10-21

Review result: **changes required in three delivered helpers** (one P1, two P2). This is an independent early helper review, not final clearance of #11/#12/#15/#38/#45/#46/#59 or the integrated application. The coordinator was notified of all three findings and reported that implementation owners are preparing fixes; those fixes are not reviewed here.

## Immutable scope and authority

Requirements: `docs/superpowers/plans/2026-10-21-audit-completion.md` Global constraints and `docs/superpowers/specs/2026-10-21-tasks/{sessions,api-contracts,audit-events}.md`; relevant original issue contracts were also inspected. Source context for unchanged dependencies was pinned to `13519c71ee07f1a414746042faf461d87af26904`. This review worktree began at `feb62f9f6f104f7110c23184ad9a7dcbba1571ba` (coordination documentation above that source base).

Reviewed immutable packages in `/tmp/rosharan-audit-completion/reviews/`:

| Package | Source commit | SHA-256 of package |
| --- | --- | --- |
| `sessions-core.diff` | `baf85c81a759c80a4c146cc22536d46ffcea43ac` | `725cacafefac8f03a175361d072c064f777c6c205456cc423d0b9353b13bcabb` |
| `request-body.diff` | `7581d3ef2c132c57510932ecf29db1c1df37b7c9` | `c5f9abe00d8e8b7ba9b777ff098a281e0570eb00419072230a8d39d9e31fdd47` |
| `audit-events.diff` | `500f8aff8cb1b5674d34925a04c2d8c54842cbba` | `a75dff35eb1dc2a5cb52fca64b578b5b52ec712d7b2008a640cbbad72165da7a` |
| `audit-events-followup.diff` (coordinator-added scope) | `204761421c511638a288158bda923997e1e6bc5d` | `b46129bcebba67fba5ba5d7d3f5e31bb272a68e0ea8a6d33c6c90db7692c7145` |

Exact changed source objects inspected: session/auth/JWT/return-target/credential/repository/schema modules, `.env.example`, deployment configuration and proposed sessions SQL in the sessions package; request-body and api-validation modules; security-events, security-event-sink and security-alerts modules; the follow-up synthetic CLI and operator documentation; and their packaged tests. Unchanged dependency inspection used `git show 13519c7` for `permissions.ts`, `torn-api.ts`, `upstream-client.ts`, `upstream-fetch.ts` and `upstream-policy.ts`. No mutable implementation-owner working tree was used.

## Findings

### F1 — P1: older membership responses can restore newer-demoted authority

**Location:** `src/lib/session-service.ts:43` at `baf85c8`, with `src/lib/session-repository.ts:18` (authority timestamp comparison).

**Trigger:** two overlapping forced/stale authority refreshes for one session. The earlier upstream request captures Leader authority and stalls; a later request returns Member and persists the demotion; then the earlier Leader reply completes. `patch.verifiedAt = now()` labels the earlier reply with the later completion time, so the repository's monotonic timestamp check accepts it and overwrites Member with Leader. Existing revocation checks do not prevent this because an ordinary same-faction demotion does not revoke the session.

**Evidence:** a deterministic new in-memory probe used deferred validation replies, synthetic credentials, the actual extracted service/cipher, the pinned permission predicates, and a repository double implementing the PostgreSQL `GREATEST`/authority comparison and live-row predicates. Output:

```text
newer validation: Member verifiedAt 1000100
older validation completes last: Leader verifiedAt 1000200
cached request after demotion: Leader
worker credential after demotion: synthetic-only
```

This proves stale authority restoration in the delivered service, not a real upstream/DB result. The worker result applies to the reviewed leader-gated accessor; a later owner message announces a change to the original all-family-member import policy, outside this package. Restoring cached leadership remains a defect regardless of that later worker policy.

**Smallest required correction:** order authority writes by validation initiation or an explicit generation/version, with safe handling of equal timestamps, rather than response completion time; alternatively serialize/coalesce per-session validation. An older result must never overwrite a newer demotion, and the returned authority must respect that ordering. Add a deterministic two-refresh regression in which the newer demotion completes first, including equal-clock starts and cached subsequent access. Merely replacing completion time with a millisecond start timestamp while retaining an unsafe equal-timestamp overwrite is insufficient.

### F2 — P2: bounded body bytes retain memory proportional to chunk count

**Location:** `src/lib/request-body.ts:44` at `7581d3e` (shared pending interruption promise created at line 35).

**Trigger:** a valid bounded JSON body arrives in many small chunks. Every `Promise.race([reader.read(), interrupted])` registers another reaction on the same still-pending `interrupted` promise. Winning the read does not detach its losing reaction. The fixed byte buffer therefore does not prevent per-chunk retained allocations. Zero-byte chunks can increase the chunk count without spending the byte budget.

**Evidence:** a new isolated Node v24.15.0 probe streamed JSON `0` followed by spaces, used `maxBytes:300000`, `timeoutMs:10000`, and measured heap growth after explicit GC immediately before EOF:

| Chunks | Payload bytes | Retained heap growth before EOF | Elapsed |
| --- | --- | --- | --- |
| 1 | 300000 | about 3 MiB | 27 ms |
| 100000 | 100000 | about 55 MiB | 121 ms |
| 300000 | 300000 | about 165 MiB | 325 ms |

All returned parsed `0`. This establishes helper memory amplification well inside its byte/time limits; it does not claim a production HTTP-adapter exploit or measured process OOM. Concurrent authorized requests and larger configured limits can amplify the availability cost.

**Smallest required correction:** keep a constant number of interruption reactions, for example one outer deadline/abort race around the bounded read operation, while preserving per-iteration elapsed/abort checks and nonblocking cancellation. Add focused high-chunk-count/zero-byte-chunk coverage that detects retained per-read state; retain the existing stalled-read, total-time, abort, UTF-8 and oversize regressions.

### F3 — P2: coercible enum object crosses the credential-free audit boundary

**Location:** `src/lib/security-events.ts:39` and `:42` at `2047614` (`:35` and `:38` at `500f8af`). The follow-up leaves this sanitization logic unchanged.

**Trigger:** runtime input supplies an object for `event.event` with string coercion returning an allowed event name. `Object.hasOwn(actions, event.event)` and `actions[event.event]` coerce the object and pass the allowlist. The supposedly safe event then retains the original object, and `JSON.stringify(safe)` serializes its enumerable fields.

**Evidence:** the actual recorder, reconstructed from the immutable original package plus follow-up, was called with:

```js
const eventName = { toString() { return 'auth'; }, apiKey: 'SYNTHETIC_SECRET' };
await record({ event: eventName, action: 'login', outcome: 'denied' });
```

The captured sink line included:

```json
{"version":1,"event":{"apiKey":"SYNTHETIC_SECRET"},"action":"login","outcome":"denied"}
```

The line above omits only timestamp/requestId for readability. A cyclic coercible event object can also make serialization throw outside the sanitizer's catch. This is a runtime sanitizer contract defect; no current route passing attacker-controlled executable objects or actual credential disclosure is established. Ordinary correctly typed literal callsites are unaffected.

**Smallest required correction:** read enum fields into local values, require primitive strings before lookup, and build the output from those validated primitive values. Reject object/array/boxed/coercible enum values without serializing them; add a secret-bearing coercible-object regression and a cyclic-object rejection/no-throw case. Apply equivalent primitive validation to every copied enum field so the credential-free boundary remains explicit.

## Test inspection and limits

Owner tests were inspected, not rerun for repetition. New probes only addressed the concrete concurrency, retained-memory and runtime-allowlist concerns above. Probe modules were extracted from the packages into `/tmp/foundations-review-probes`; the audit follow-up was applied there to the two changed helper files. Execution used Node's `stripTypeScriptTypes` with data-URL module imports; the service probe used only the exact pure family/leadership predicates extracted from pinned `permissions.ts`, avoiding its unrelated Drizzle imports. The memory probe used transform mode because the body error class uses a TypeScript parameter property. No product code was changed for these probes.

Meaningful existing boundaries observed in the packaged tests:

- Sessions: wrong bearer nonce, hashed nonce/encrypted row, worker actor/faction mismatch, revoke/credential deletion, absolute/idle boundaries, five-minute and forced refresh, upstream failure, owner/faction changes, concurrent revoke, cipher rotation/tamper/binding, and production key configuration. The concurrent-revoke test does not cover overlapping authority updates (F1), and its repository double uses `Object.assign` rather than the SQL ordering rule. Cipher rotation is tested directly; service-level row re-encryption and real PostgreSQL behavior are not evidenced by this package.
- JWT: signer strips unknown raw fields and validates issuer/audience in the verifier. Several purported wrongly typed claim cases omit required `exp`, so they reject before independently proving the claim-type checks; add correctly signed, otherwise-valid tokens varying one typed claim. The implementation's type checks were inspected, but browser/cookie/DB replay integration is pending.
- Request body: absent/false/oversized Content-Length, exact bytes/split UTF-8, malformed JSON/encoding, stalls, total deadline, pre/during abort, cancellation that never settles, consumed/erroring streams, and programmer limits are covered. The tiny-chunk exact-limit case has only 13 bytes and cannot expose F2.
- Events/sink/alerts: nested secret stripping, invalid combinations/numerics/correlation, safe fallback diagnostics, unavailable stderr, real temporary-file retention boundary/permissions/symlink/hardlink/cap behavior, concurrent cap writes, denial threshold/window/cooldown, failed/status/redirect delivery, and never-resolving mocked transport are covered. Follow-up CLI tests distinguish recipient-free default/dry-run and mocked explicit send. They do not exercise coercible enum values (F3). The 256-write queue overflow path is implemented but has no dedicated packaged regression; avoid claiming it was exercised.

Static inspection found independent current encryption-key validation, retained-key decryption and AES-GCM owner binding; live-row checks prevent post-revoke resurrection; request headers cannot replace the session's credential; worker access checks actor/faction; and JWT verification checks HS256, issuer/audience and live-session identifiers/types. These observations are limited by F1 and the test gaps above and are not clearance of the whole authentication flow.

Pending integration is **not** reported as a delivered-helper defect: frontend credential removal/cross-tab/blocked-storage/unsaved-work behavior, final login/logout/me and consumer route adoption, auth-before-body/DB composition across routes, route event callsites/correlation, final schema migration, production env/volume adoption and root/subpath browser behavior. The audit follow-up supplies actual adapter/CLI/operator retention guidance; external collector retention and recipient delivery remain operational facts, not repository-test evidence.

No browser, real credentials, real network recipients, user DB writes, migration execution, full test suite, Docker build or real upstream behavior was exercised. No existing `.env` or `.envBU` was accessed. No nested workers were started. Only this report is committed; owner fixes require a separate immutable scoped re-review before integration clearance.
