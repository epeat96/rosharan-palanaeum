# Independent integration audit review

**Verdict: CHANGES_REQUIRED.** The original F1 middleware omission/correlation, F2 scheduled revocation omission, and F3 reservation-exception omission are repaired in the inspected integration. Migration 0004 has no identified defect within this scope. One P2 adoption inconsistency remains: permission-handler rejections can claim grant intent before it is known, despite the newly adopted neutral action.

## Immutable scope and boundaries

- Reviewed head: `eed8f44949fa286239b685b462343ac9d2ab0120`.
- Integration fixes: `52b9dc603c6c9350831af5239f9d42d49a0dca04` and `fc0e8bfa8b511523cd487e8547ed4bc7256d487f`, both verified ancestors of the reviewed head.
- Audit adoption source: `db6a2b8fbefb0b2a88d337326a60531ff9ae29ca`, integrated as `bc21546867363a6dde8e51b1eace53842da2439e`; event/schema/operator-doc files compared equal between these commits.
- Original findings: `25fa638c749db08e527e1b906fe3210628c95016`, `docs/superpowers/progress/2026-10-21-audit-events-review.md`, F1–F3 only. F4/F5 sink review belongs to separate dispatch `ctx_8a7ac2daefa1` and was not repeated.
- Read applicable AGENTS.md, Orca worker instructions/skills, the integration progress report, all six pending SQL proposals, consolidated SQL/snapshot/journal, actual middleware/auth/session/permission adoption paths, and relevant focused tests.

Review probes ran against a `git archive` of the reviewed head at `/tmp/audit2-independent-eed8f44.456tPQ`, not the later worktree HEAD `756f51f5fed3d44db99e6397e26829b666c87002`. Blob hashes of middleware, session service/repository, permission handler, and migration matched the corresponding immutable Git blobs. The assigned worktree received dependencies via `npm ci --include=dev --no-fund --no-audit --ignore-scripts` (415 packages, exit 0); its unchanged lockfile matches the reviewed head, and the archive used a node_modules symlink.

## R1 — P2: unknown permission intent is still recorded as a grant

**Locations at the reviewed head:** `src/lib/admin-permissions-handler.ts:41`, `:48–53`, and its catch/event path; compare `src/middleware.ts:22–23`, `docs/operations/security-events.md:17` and `:77`.

**Trigger:** an authenticated family member without leadership submits POST `/api/admin/users` with a revoke body. Middleware admits the valid session; the actual permission handler rejects leadership before reading the body. Its action defaults to `guide_edit_grant`, so the resulting denial falsely specifies grant intent. A fresh-auth denial inside the handler and malformed input also retain this default. The equivalent anonymous middleware rejection correctly uses `guide_edit_change`.

**Independent observation:** actual middleware + actual JWT/auth/fresh-auth + actual permission handler + real recorder, with only session resolution replaced by a synthetic trusted session, produced:

```json
{"status":403,"requestedIntent":"revoke","bodyUsed":false,"recordedAction":"guide_edit_grant","eventCount":1,"correlated":true}
```

The actor was the authenticated member, the UUID matched the response, there was no mutation, and middleware did not double-log the route rejection. Separate handler probes returned the same grant/denied classification for malformed leader input (400) and null fresh authentication (401). Thus this is an action accuracy/adoption defect, not an identity leak, unauthorized mutation, duplicate event, or correlation failure.

**Minimal reproducer**, from the reviewed checkout with dependencies installed:

```sh
node --import tsx --input-type=module <<'JS'
import { createPermissionMutationHandler } from './src/lib/admin-permissions-handler.ts';
import { createSecurityEventRecorder } from './src/lib/security-events.ts';
const events = [];
const unused = async () => { throw new Error('must not run'); };
const handler = createPermissionMutationHandler({
  authenticate: async () => ({ id: 123, factionId: 55523, name: 'fixture', position: 'Member' }),
  getKey: unused, fetchRoster: unused, persist: unused,
  recordEvent: createSecurityEventRecorder({ stderr: line => events.push(JSON.parse(line)) }),
});
const request = new Request('https://fixture.invalid/api/admin/users', {
  method: 'POST', body: JSON.stringify({ userId: 456, can_edit_guides: false }),
});
const response = await handler(request);
console.log({ status: response.status, bodyUsed: request.bodyUsed,
  action: events[0].action, outcome: events[0].outcome });
JS
```

Observed: 403, body unused, `guide_edit_grant`, `denied`. Expected: the already-allowlisted `guide_edit_change` until schema validation establishes grant/revoke intent. Keep the existing specific action after validation; do not read the body before authorization. Align the old documentation allowance at line 77 with the neutral action contract at line 17, and cover unknown-intent denials/failures plus validated grant/revoke paths. This closes the requested guide-permission enum consistency gap without changing authorization behavior.

## Cleared scoped paths and independent evidence

| Concern | Finding and evidence |
| --- | --- |
| F1 middleware early stops | `src/middleware.ts:9`, `:20–25`, `:34–48` reuse `authRequestId(request)` for failure/denial events and responses. POST permission/purge paths select fixed actions without parsing the body or copying URL/target/header input. Boundary events omit unestablished identity. Route-handled rejection remains single-recorded. Neutral permission intent is correct here; R1 is the downstream handler inconsistency. |
| F3 refresh reservation | `src/lib/session-service.ts:50–52` saves pre-reservation trusted identity and catches `beginRefresh` rejection. Twelve independent composed cases (POST/PATCH × permission/purge/guides × root/subpath) used the actual service, cipher, JWT, auth UUID, middleware and recorder with a rejecting in-memory repository. Each emitted exactly one refresh/failure plus the appropriate distinct boundary event(s), all sharing the response UUID; no route ran, body was unread, no validation/network/update fallback ran, and SQL/key/name/header canaries were absent. Only the lifecycle event carried the verified stored actor. |
| F2 sweep concurrency and post-commit ordering | Actual `postgresSessionRepository` and `runSessionExpiryCleanup` ran four concurrent callers over 1,009 stored credentials: 1,005 valid newly expired actors, one expired malformed identity, and three previously revoked rows with old ciphertext. Batch results were `[1000,0,9,0]`; all credentials cleared, exactly 1,006 new-revocation successes, 1,005 distinct known actors, no duplicate identity or correlation UUID, no old-revocation replay, and a repeat sweep cleaned zero. Each known-actor success was checked against committed state through a separate DB connection before recording. Malformed numeric/string/object identity fields were omitted. |
| F2 DB failure | A real PostgreSQL login granted SELECT but no UPDATE produced SQLSTATE 42501 through the actual repository/sweep. Exactly one generic auth/revoke/failure event was recorded with no actor or SQL, role, password, table/error detail. A separate rejecting-query probe also retained its exception and produced no invented success. The scheduler catches with a fixed message. |

The distinct auth/access and permission/purge records describe separate categories for one stopped request; the probe checks one of each, not a single total event for those paths. Source inspection confirms the scheduler delegates to the audited wrapper and that success follows the repository's autocommitted query resolution. This does not promise transactional-outbox or crash-exactly-once delivery.

## Consolidated migration review

**CLEAR within this scope:** `drizzle/0004_audit_completion.sql`, snapshot and journal preserve the six proposals. Five preexisting tables plus sessions, five import tables, and three shared-budget tables give 14. Session refresh fencing/hashed-token uniqueness, import range/status/kind/active-session constraints, report UUID/revision/trust/versions protections, guide revision and nullable editor metadata, and participant/time indexes are present. The report UUID uniqueness constraint is equivalent to the proposal's unique index. Explicit descending NULLS LAST agrees with the exported schema/snapshot. Journal entries are ordered 0–4, and snapshot `prevId` matches snapshot 0003.

The independent migration probe built the tracked 0000–0003 baseline in the new database, seeded data, applied the complete journal twice, and checked all 14 table/column inventories against snapshot 0004, all 13 declared secondary indexes, all declared CHECK constraint names, and five migration-ledger entries. It did not repeat the owner's pg_dump/restore or whole runtime-role suite.

All four DML backfills were checked against data:

1. Attack and revive retention INSERTs created both legacy markers and zero fabricated faction ownership rows. After adding real adoption associations for these rows and associations for two new control rows, actual `ImportJobStore.previewClear`/`clear` removed two associations per kind but physically deleted only one new raw row per kind. The two legacy rows survived.
2. `updated_at = created_at` retained original seconds and null timestamps exactly; original `created_at` was unchanged. New report creator/editor/parent/archive metadata stayed null, revision 1, versions `[]`, and trust `legacy-unverified`. Guide publication timestamp/author/content remained unchanged and editor/update fields stayed null.
3. Object-only provenance rewriting preserved the complete singular `payout` object, accepted distribution/revision/history/uncertain acknowledgement and other nested JSON, while replacing the forged top-level provenance with legacy-unverified. SQL null, empty array, nonempty array, number and string snapshots were unchanged. No source payout field or historical editor/owner was invented.

## Probe receipts, limits and disposition

Own PostgreSQL: container `audit2-independent-456tPQ`, dynamically assigned `127.0.0.1:32775`, fresh `audit_probe` database and synthetic credentials, image `postgres:16-alpine@sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea`. No existing database or reserved ports 5459/5468 were accessed. Container stopped/removed after verification.

Both final commands exited 0: `node --import tsx independent-probe.ts` and `node --import tsx boundary-followup.ts`, run from the archive directory. Their six JSON result records establish the observations above; these are independent assertion probes, not a claim that six repository tests or a whole application suite passed. The first probe's initial run failed because its fixture inferred `$1-1` as int32 for a millisecond timestamp; the fixture was corrected to `$1::bigint-1`, only the new probe DB was reset, and the full probe then passed. No application source changed.

Local evidence retained in the archive directory:

| File | SHA-256 |
| --- | --- |
| `independent-probe.ts` | `7d6f55367120bccbf49207acf9dfba9bf7cf3a534996f1003a3b44fcc41cdff4` |
| `boundary-followup.ts` | `3c8ab39d624f0878637ca7779382bb999fcfc8084ee95eeab014d895cf85a67e` |
| `independent-probe.log` | `d35d721a0ba71b51ee650aa49766f90480d1da73628ae6ff12b86ad389606459` |
| `boundary-followup.log` | `da3ecdf0a816ca0eeca2485f81451f5cce9ca4a1f9c083ed49e18c2003d44154` |

The integration report's existing fresh/pg_dump-restored/runtime-role 1/1 and focused 19/19 results remain attributed owner evidence, not independent reruns. No whole-app suite, production browser/build, real upstream/recipient call, environment-file/key read, nested agent, push or issue mutation occurred. Only this review report is committed. Repair and independently recheck R1; F4/F5 clearance and final security/product/production acceptance remain separate coordinator gates against the latest fixes.
