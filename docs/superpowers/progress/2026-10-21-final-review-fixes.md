# Combined final-review fix wave — 2026-10-21

The assigned B1/B2 backend findings and F1/F2/root portion of F3 product findings are implemented and focused verification is green at final owned code head `e31af11c0296e6521f01ef7edcb963fd2cbc9ff3` (including the scoped reviewer’s deferred-updater follow-up). This is implementation evidence for the coordinator's single scoped re-review, not final integration, deployment, image, or whole-issue approval.

## Scope and immutable source

Initial worktree source: `1174e36377f720a6150dc3eba870c98f46dcb0c3`. Backend findings are the complete B1/B2 list in review `ebd4dc3d9f25037705b5be93e686968af944cf31`; product findings are the complete F1/F2/F3 list in `ab9dd2d09825b0a5ae6f1cb4922a1e958f8b3fdb`. Coordinator message `msg_4ca4ced6b87f` explicitly confirmed the complete five-finding scope and that W1–W4 are independently addressed. No nested agents, speculative findings, schema/migration, CSP, authentication/session policy, audit-sink, or production privilege-policy changes were made.

War UI was adopted before editing parent plumbing. Original W-owned tests/product are `1d072bd07dc294bca026c3804f019d58a8a16db7` / `46ae266c5883362f2a54949071d8fea9f45cddc7`; integration equivalents `54f2eea` / `c272c6ca268eb94da72a924e1e7f96bd24b2601a` became local prerequisite copies `9ac92cd` / `0ec4348`. These are **dependencies, not owned final-wave commits**. The integrator already has their equivalents and must not cherry-pick the dependency copies or this entire branch.

Owned commits, in order:

| Commit | Ownership |
| --- | --- |
| `9ed22fa` | RED tests for missing/stale payout identity and actual compiled-worker role rejection. |
| `47625f4` | RED actual parent/Summary/Panel identity envelope and 409/reload test; realistic UUID fixture metadata. |
| `9267b3c` | B1 acceptance binding, B2 shared runtime startup validation, minimal handler/body fixtures and actual DML worker fixture. |
| `6a96b62` | RED archive-origin/uncertainty and verified library capability tests; archive transport fixture. |
| `666c657` | F1 parent/history continuation guards, F2 verified library controls, root portion of F3. |
| `bf9cbd8` | Existing integration/deployment fixture adapters, preserving current security and state contracts. |
| `83a23d1` | Scoped review follow-up RED: defer an archive functional updater across a verified-account change and reload of the same report ID. |
| `e31af11` | Recheck captured verified origin and current saved/historical context inside both deferred functional updaters. |

The report itself is a later documentation-only commit. Integrator-owned War/Dashboard/Roster/Admin heading adapters (`8cdfcd6` as supplied) and serial CI test enablement are separate; this worker did not copy or edit them.

## B1 — acceptance binds the displayed saved snapshot

Wire contract for **accept only**:

```json
{
  "action": "accept",
  "name": "Saved report name",
  "reportId": "11111111-1111-4111-8111-111111111111",
  "expectedReportRevision": 1,
  "budget": 100,
  "remainder": 0,
  "distribution": [{"memberId": 7, "shares": 1, "enabled": true, "amount": 100}]
}
```

`reportId` is the displayed saved report UUID, normalized to lowercase. `expectedReportRevision` is the displayed positive safe-integer **report** revision. Missing/malformed expectations return 400 before storage. The existing faction/name-scoped transaction selects UUID and revision with the report data under `FOR UPDATE`; it compares **both** before calling the mutation or writing payout JSON. A mismatch returns useful 409/reload guidance and cannot freeze the replacement. The endpoint forwards the parsed expectations explicitly to that locked store boundary.

WarReport forwards `currentSaved.id/revision` through Summary as `savedReport`; PayoutPanel includes these exact values in acceptance and disables acceptance without saved metadata. The existing client 409/unknown-outcome handling keeps the draft and locks mutation/payment actions until an authoritative reload. Changed eligibility still resets a draft; unchanged eligible data preserves manual edits across reconciliation.

Confirm/correct retain `expectedRevision` as the per-recipient **payment** revision, independent of report revision. Accepted payout history already prohibits report replacement, including under the same lock; requiring new report-revision expectations for those legacy payment operations would unnecessarily break supported confirmations after archive/metadata changes. Name/faction authorization, authoritative trust/eligibility/names, frozen budget/distribution/history, explicit correction reasons, and manual payment confirmation are unchanged.

Real PostgreSQL tests use actual ReportStore create/load/replace and payout handler/service/store. They exercise replace-first stale rejection, wrong UUID with current revision, current acceptance, cross-faction 404/no write, accept-first replacement denial, and a waiting stale accept after a replacement acquires the lock. Legacy-shaped confirm/correct still work after archival and retain two history entries/payment revision 2. Existing 1000-recipient full-row BMP and escaped-surrogate acceptance/body-limit tests remain green with the actual expected identity fields.

## B2 — the actual worker shares the web startup policy

`scripts/deployment-db-role.mjs` now exports `validateRuntimeDatabase()`: it calls the existing production `runtimeConfig()`, opens a bounded client, calls unchanged `assertRuntimeRole()`, and closes the client. Both deployment-start and the independently compiled worker use this helper before importing application modules. No administrative/owner/DDL policy was relaxed and there is no skip guard or test bypass.

The worker discards an earlier health marker, validates, then imports database/session/job code and begins claims. Rejection exits nonzero with a constant safe diagnostic, before job mutation or health success. `--healthcheck` remains configuration-independent and does not connect. Existing claim/retry/lease/quota logic, signal handling and the processing loop are unchanged.

The actual bundled `runner.mjs --once` is executed against new disposable superuser, table-owner, public-schema-CREATE and restricted DML logins. Each unsafe role is also rejected by the actual shared role checker; process exit is nonzero, the entire queued job row remains identical, and a deliberately planted previous health marker is absent. The DML control passes, processes the missing-session-fence job to failed without obtaining a credential or calling upstream, exits zero, and removes its marker. Diagnostics are checked against synthetic URL/signing/encryption/password material.

The existing real encrypted runtime fixture now creates a separate DML-only login after schema setup and grants schema USAGE/table DML/sequence usage. Its routes and spawned production bundle use that login; no guard is mocked. Encrypted-session authority, revoked-session job processing, private health-file permissions, healthcheck success, SIGTERM drain, and marker removal still pass.

## F1 — archive completion stays with its origin

ReportHistory now checks mounted state, operation attempt, and the captured verified-origin callback after asynchronous transport and JSON boundaries. Origin changes invalidate its pending generation; unmount invalidates both archive and history continuations. A stale completion cannot invoke the old parent callback or publish a success/error message into the replacement history mount.

The parent callback independently checks the current account/generation, live saved ID and historical context; both functional updaters recheck the captured verified origin and current saved/historical context at execution time, and the metadata updater also compares the current object's ID. A same-account A completion cannot mark B archived, and an old-account completion cannot lock the new account's report.

For current-origin transport/body/5xx ambiguity, the UI says the update outcome is unconfirmed and asks for authoritative reconciliation. It does not claim rollback or archive success. The matching report's existing payout cache receives a reload barrier; successful current archival locks that matching report as well. Successful responses are checked for the expected report ID and valid revision. A bounded 4xx refusal retains ordinary refusal handling. Already-sent server work is never represented as cancelled by client invalidation.

## F2/F3 — verified library controls and root heading

The index script subscribes to the shared verified session snapshot and refreshes it. Card Edit links become visible only for an authenticated verified `can_edit_guides` capability and hide immediately on invalidation, demotion, account change, logout or unavailable authority. The obsolete localStorage authority and retired auth-success event are removed; blocked storage is no longer accessed by this consumer. Backend guide authorization remains unchanged.

The root page title is now h1 with the existing classes. Four other route headings belong to the integrator. Astro component/framework/routing guides were consulted before related edits. Actual root/subpath rendered-page/browser and visual verification remain integrator-owned.

## RED → GREEN evidence

Retained local logs are under `/tmp/final-review-*.log`; they contain synthetic fixture material only. They are supplementary: the committed tests and commands below are reproducible evidence.

| Evidence | Observed result |
| --- | --- |
| `FINAL_REVIEW_REAL_PG=1 node --import tsx --test tests/final-review/payout-identity.test.ts tests/final-review/worker-role.test.ts` before fixes | RED: missing expectations 200 vs 400; stale and replace-first accept 200 vs 409; unsafe actual worker exits 0. Two existing safe controls passed; five counted failures include the failing parent subtest. Log `/tmp/final-review-red.log`. |
| Same command after B1/B2 | 7 passed, zero failed/skipped, actual compiled worker and separate dynamic-loopback PostgreSQL fixtures. Log `/tmp/final-review-green-backend.log`. |
| Actual parent/Summary/Panel selected new test before UI forwarding | RED: sent `reportId` is undefined. Log `/tmp/final-review-red-panel.log`. |
| Panel/handler/bounded-body composition after forwarding | 58 passed, zero failed/skipped. Log `/tmp/final-review-green-panel.log`. |
| New archive/library tests before product fixes | 5 RED: cross-account and same-account wrong report locked; uncertain archive not locked; absent legacy flag hides editor controls; blocked storage throws. Log `/tmp/final-review-red-product.log`. |
| Same product tests after fixes | 5 passed, zero failed/skipped. Log `/tmp/final-review-green-product.log`. |
| Product tests + actual parent/Summary/Panel + W1–W4 races | 76 passed, zero failed/skipped. Log `/tmp/final-review-composed-product.log`. |
| Existing encrypted-session runtime fixture, launched with a new disposable fixture URL | 1 passed, zero failed/skipped, actual restricted-role production worker health/drain. Log `/tmp/final-review-runtime-green.log`. |
| Existing CI payout-route fixture, new owned loopback PG `127.0.0.1:32782`, migrations applied | 1 passed, zero failed/skipped, actual route/ReportStore/row-lock concurrency and archival/history assertions. Log `/tmp/final-review-ci-payout.log`. |

Broad focused command at the initial complete code head `bf9cbd8`:

```sh
FINAL_REVIEW_REAL_PG=1 node scripts/run-tests.mjs \
  tests/final-review tests/payouts tests/payout-ui-review \
  tests/payout-uncertainty tests/contracts/payout-body.test.ts \
  tests/war-ui tests/war-controls tests/integration tests/deployment \
  tests/imports/worker-build.test.ts
```

Exit 0: **248 tests, 241 passed, 0 failed, 7 skipped** (`/tmp/final-review-focused-green.log`). Skips are explicitly opt-in Docker context/archive restore, CI payout integration (run separately above), real browser parent, historical fixed-port live payout HTTP/PG fixtures, and raw PostgreSQL keyset integration. No skipped test is counted as a pass. `git diff --check` passed.

The single scoped reviewer then requested an origin check inside the queued updater as well as before enqueueing. A new actual-parent scheduling test deferred the archive updater, switched verified account, restored/reloaded the same report ID as active, then released the old updater. It failed with `payoutRequiresReload: true !== false` (`/tmp/final-review-red-deferred-updater.log`, RED commit `83a23d1`). The four-line/two-line guard refinement is `e31af11`; both functional updaters now recheck origin and current saved/historical context when they execute. Rerunning archive/library + actual parent/Summary/Panel + W1–W4 composition passed **77/77, zero failures/skips** (`/tmp/final-review-green-deferred-updater.log`). This is a bounded F1 refinement within the same scoped review, not another audit or fix wave. No other product source changed after `bf9cbd8`.

An earlier broader focused run had 10 failures caused by obsolete fixtures; these were not hidden. Deployment startup needed independent encryption to reach its intended bad-JWT assertion; crypto roundtrip needed a valid family/sid/jti and now explicitly rejects a bare token; parent VM lacked window/session APIs/faction/saved metadata; synchronous WarReport import UI no longer exists. Narrow fixture adapters keep the actual parent/session and durable ImportJobsPanel boundary. Import UI assertions now cover committed counts, stage-only retries, retained completed attacks, cooldown guidance, pending revives, and reconnect barriers after unknown writes; exact request-bound range/backoff wording belongs to the retired flow and was not restored. The real CI payout fixture takes UUID/revision from its actual create response, preserving member/faction/concurrency/history assertions. No production auth, permission, role or mutation guard was changed for fixtures.

## Resource ownership, review and remaining limits

Every PostgreSQL instance was newly created by this worker using the existing disposable helper: unique container names, ephemeral `127.0.0.1` ports, no volumes, committed migrations and synthetic identities/material. Reserved ports 5459/5468 and peer databases were not used. The CI adapter run used only the worker-created 32782 instance. All worker-owned containers/roles/databases were removed by fixture cleanup; final container inventory was empty for these helper names. No real Torn transport, payment navigation, user key, push, issue mutation or deployment was performed.

The only borrowed dependency access was an untracked read-only-use node_modules symlink to an existing installation; it is removed before delivery. Worker-build/runtime output directories created in this fresh worktree are removed before delivery. No dev server was started, and no browser port was claimed.

The coordinator owns the single scoped backend/product re-review of these immutable commits. The integrator owns full-suite/check/build, actual root/subpath production browser, CI adoption and final images. None is claimed here. The library tests execute the actual index script and real verified session store with controlled DOM/network; archive/parent tests run actual component bodies and handlers with modeled keyed hooks/effects, not native browser/VoiceOver. Issue 31 manual native screenreader and issue 34 physical-device QA remain **UNVERIFIED**, and this report closes neither whole issue.
