# Independent final backend/security integration review

**Verdict: CHANGES_REQUIRED** for the aggregate through `334906cfd2e86e707dd12a599f3a2385fa13b86f`. Exactly two new P2 cross-layer defects, B1 and B2, are independently reproduced below and accepted by the coordinator as blocking. The previously outstanding permission-audit R1 is independently CLEAR at `bc5aa18`. No integration or deployment approval is given; the coordinator assigned subsequent fix verification to a fresh scoped final-wave reviewer in `msg_d7f581b75313`, explicitly superseding this dispatch's earlier wait-for-fix instruction.

## Immutable scope and evidence authority

- Aggregate production baseline: upstream `02059f1ef2859082b79ceaa3f096c68d7f846bda` through initial candidate `a2f4b883a4958be08ac1af157eba3d77d3f2c7fb`.
- Last reviewed aggregate head: `334906cfd2e86e707dd12a599f3a2385fa13b86f`. Between the initial candidate and this checkpoint, production changes are the neutral permission action (`bc5aa18b657bd30da04726c9f28d3c70e10463da`), release-policy/provenance repairs (`4299872`), and guide CSS selector correction (`334906c`). The latter is bounded outside server authority/data behavior; no whole-app build/image result is inferred.
- Read the completion plan, frozen 22 issue contracts, original `2026-10-21-ux-security-mobile-review.md` OWASP 2025 assessment, integration report/source-to-integration mapping, and coordinator ledger. Prior independent reports/decisions are taken from immutable documentation checkpoint `291527b` and their named source objects, rather than mutable peer worktrees.
- Review covers session/auth authority and credentials, API/body/origin/base-path boundaries, shared Torn admission, durable jobs/retention/deletion, report/snapshot/payout integration, guides/permission policy, schema/migration and runtime/operator/CI adoption. Intentional session lifetimes/logout-cookie policy, family guide sharing, participant-based raw READ, protected legacy retention, final-SQL expiry linearization, fail-open bounded audit delivery, and manual-screenreader limitation are retained.
- Exact-source scratch archive: `/tmp/audit2-final-backend.ykY8gI`, initially extracted with `git archive a2f4b883...`; existing integration dependencies are linked read-only. Separate archive `delta-bc5aa18` holds the permission checkpoint execution context. Both temporary dependency links were removed at cleanup; archives and executable probe source remain for the fix owner. No product source was changed in this review worktree.

## B1 — P2: stale payout acceptance silently binds to a replacement report

**Initial-candidate locations:** `src/components/war/PayoutPanel.tsx:227`, `src/lib/payout-handler.ts:25`, `src/lib/payout-store.ts:15–23`. The panel sends `action`, report **name**, budget, distribution and remainder; neither saved-report ID nor report revision reaches the locked persistence boundary. The store resolves whatever current row has that name/faction, then accepts against its current eligible-member set.

**Reproducer, using actual PostgreSQL, ReportStore, payout handler/service/store:**

1. Create a signed/server-generated report named `Same name`, revision 1, source range 100–200, eligible roster member 7. Load it, representing the displayed report from which a leader prepares a $100 payout.
2. Another valid leader operation replaces that report using its ID and `expectedRevision:1`, with a trusted snapshot for range 300–400 and the same eligible member. It becomes revision 2; no accepted payout exists yet.
3. Submit the still-open revision-1 panel's normal accept envelope: `{action:'accept',name:'Same name',budget:100,remainder:0,distribution:[{memberId:7,shares:1,enabled:true,amount:100}]}`.
4. The actual payout handler returns **200**. Reload shows revision **2**, range **300–400**, carrying that accepted $100 payout. A further valid replacement with `expectedRevision:2` now returns **409** because the stale acceptance has frozen the newer snapshot.

Observed output:

```text
STALE_ACCEPT: viewed revision=1 range=100..200; accepted HTTP=200 onto revision=2 range=300..400; replacement now locked HTTP=409
```

**Impact:** a leader's accepted plan is attached to a different source snapshot than the one reviewed, without conflict, and the new report becomes locked by accepted history. This is a report-revision/acceptance seam, not an objection to editable allocations/shares, a forged snapshot, an anonymous write, or an assertion of money transfer. Existing row locks prevent JSON loss but do not establish which snapshot the acceptance was intended for. The previous reports review reasoned accept-versus-replace history preservation; this counterexample specifically exercises replacement winning before a stale acceptance.

**Required contract:** acceptance must carry the displayed saved report's stable ID and expected **report** revision, validated against the faction-scoped row under its existing `FOR UPDATE` lock before mutation. Missing/malformed binding must fail safely; stale/wrong binding must conflict and require reload. Wire current saved metadata through WarReport/PayoutPanel and preserve unknown-outcome locking. Keep per-recipient payment revisions distinct; accepted legacy confirmation/correction and archive/history behavior must remain intact. Cover both accept-versus-replace lock orderings: accept-first protects payout from replacement; replace-first rejects the stale accept without a payout write.

## B2 — P2: supported import worker bypasses the runtime-role startup guard

**Initial-candidate locations:** `compose.prod.yml:64` (direct worker command), `scripts/import-job-runner.ts:10–25`; contrast `scripts/deployment-start.mjs:6–9` and `scripts/deployment-db-role.mjs:1–9`.

The web entrypoint validates production configuration and calls `assertRuntimeRole` before importing the server. The new supported worker command (`node dist/import-worker/runner.mjs`) imports the database/session modules and begins claims directly. It never executes that role guard. Database URL syntax/key validation does not reject an administrative/owner database login.

**Independent actual-source probe:** use only a newly created disposable PostgreSQL container and apply the committed migrations. Call actual `assertRuntimeRole` with its synthetic superuser connection: it rejects. Invoke actual `scripts/import-job-runner.ts --once` with the same connection, production mode and newly generated independent test signing/encryption material: it exits **0**, claims a queued fixture job and changes it to `failed` after detecting its absent session fence. No Torn request occurs because the fence fails before credential/network access. A separate NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS role with public-table DML and schema USAGE passes the guard and runner control.

```text
UNSAFE_WORKER: web role checker rejects admin; runner exits0 and claims/mutates job to failed without network (missing session fence).
DML_CONTROL: checker accepts restricted role and current runner exits0.
```

**Impact:** the configured worker can continue operating with owner/admin credentials while the equivalent web startup correctly refuses them, leaving an elevated runtime service outside the established DML-only fail-closed boundary. This is not a claim that supplied Compose credentials are elevated or that worker code issues DDL. A normal successful migration creates/grants the intended restricted role; the supported standalone command and independent worker restart still need the same startup rejection boundary.

**Required contract:** before any claim, healthy heartbeat or worker/session activity, validate production runtime configuration and apply the existing role assertion to the worker connection, with bounded safe startup diagnostics and nonzero rejection. Retain secret-free healthcheck-only mode and a working restricted-role worker. Prefer one shared startup policy over divergent web/worker checks; owner implementation choice remains open.

## Prior findings and remaining seam review

| Area | Disposition at the reviewed head |
| --- | --- |
| Foundation F1 refresh ordering | Cleared by prior independent `2952fe3` for source `81d317c`; aggregate uses the refresh-version SQL fence and conditional live updates. No stale-authority resurrection newly identified. |
| Session S1/S2 logout/client continuation | Prior scoped CLEAR `84d7b87` at source `360ee14`; aggregate retains captured-session revocation/credential NULL and no logout Set-Cookie. No new server lifecycle defect identified. |
| Body-reader F2 and API fixes | Prior CLEAR `ed4acd1`/`dce19e0`; bounded reader and payout-specific allowance are adopted. Auth remains before body reads on privileged writes. No bounded-body allocation suite repeated. |
| Imports final-proof/session fence R1 | Prior scoped CLEAR `8336194` at `628844c`; inspected integrated worker/store capture, final proof, exact key/fence, session row lock, final SQL expiry check and acknowledged-transaction helper. Lock order, retention, cancellation, lease and unknown-COMMIT recovery remain composed. Originating-session ownership/reimport after reauthentication remains intentional. |
| Reports deep-read R1 | Prior CLEAR `53c6fa2` at `b4c678e`; integrated optional metrics require finite numbers. Signed snapshot/faction checks, server-owned trust column, immutable history/archive and accepted-plan replacement protection remain; B1 is the new acceptance binding gap. |
| Guides G1–G3 | Prior CLEAR `744f18f` at `5507352`; server publication uses fresh authority, family policy, shared sanitizer and CAS. No guide product edits or client-suite repetition. |
| Audit F1–F5 adoption/sink | Prior helper CLEAR `db6dc1a` and integration review `2d8e968` inspected. Middleware access stops, scheduled credential cleanup and refresh-reservation exceptions use safe events. Accepted fail-open/overload/power-loss limits remain. |
| Permission audit R1 | **Independently CLEAR at `bc5aa18`**: exact one-line handler action starts neutral until parsed boolean, docs agree, auth-before-body unchanged. Executed actual-recorder `tests/integration-final/permission-intent.test.ts`: **3 passed, 0 failed, 0 skipped**; covers anonymous/member/auth exception/malformed JSON/schema and specific postcommit grant/revoke. |
| Torn/cookie/base/API seams | Inspected fixed-host/path proxy allowlist, reconstructed pagination, physical-request shared reservation/owner proofs, encrypted server key access, issuer/audience/nonce session validation, safe return-target/base boundary and private no-store error reconstruction. No new key leak, external redirect, faction bypass or shared-retention deletion identified. Existing origin protection is retained; no new browser-origin execution is claimed. |
| Consolidated migration/runtime grants | Read all six pending proposals against 0004/exported tables/journal. Legacy raw protection and object-only provenance backfill preserve accepted payout JSON; all durable tables exported. Own disposable fixture applied committed 0000–0004 successfully; coordinator fresh/restored/DML evidence remains attributed, not rerun. B2 is the new startup adoption gap. |
| Release policy/provenance | Known independent `5617257` R1/R2 are not duplicated. Inspected adopted `4299872` delta binding expected image subtree and populated Alpine/Node scan coverage; final scoped independent release re-review/evidence remains coordinator-owned. No image scan/build run here. |
| Frontend/native/global gates | Known war UI W1–W4 remain owner/coordinator fix scope, not new findings here. Guide CSS correction changes only selector syntax. Whole-app production root/subpath tests, final images and screenreader issue 31 remain separate gates; no false pass claimed. |

## Probe provenance and limits

Executed with Node `v24.15.0` and read-only existing dependencies. Disposable container: `audit2-final-backend-pg-b409636f`, ID `2dc1e7ddd70c4323d2378df0acfef2209762836055fbe00ce55488cbc43e8ce7`, existing local `postgres:16-alpine` image, dynamically allocated loopback port **32776**. No reserved integration port, user DB/env/key, live Torn, real recipient or payment link was used.

- `/tmp/audit2-final-backend.ykY8gI/probe.ts`: B1 actual handler/transaction/source replacement, plus rejecting-role control. SHA-256 `6d45cabfb9cf92d642a30ebbd1e615f4546afee70536b6ee909e53af4b6b583b`. `node --import tsx probe.ts`: exit 0 with the incorrect-acceptance observations above.
- `/tmp/audit2-final-backend.ykY8gI/worker-role-probe.mjs`: B2 actual worker child, rejected-role job mutation and restricted-role control. SHA-256 `7e095cae85bb4791b6ce96569ec9a57d8ab470f81e4b1f1d92cbb713de5c1c7c`. `node worker-role-probe.mjs`: exit 0 with observations above. These are negative behavioral probes, not assertions that candidate behavior is correct.
- Permission checkpoint: `cd /tmp/audit2-final-backend.ykY8gI/delta-bc5aa18 && node --import tsx --test tests/integration-final/permission-intent.test.ts`: exit 0, 3/3 pass, zero skip.

Reproduction of B1 needs a disposable pool, the committed migrations, and these actual exported functions: generate a one-member trusted roster snapshot for 100–200, `ReportStore.save(create)`, `load`, prepare the documented accept envelope, `save(replace, expectedRevision:1)` for 300–400, and invoke `createPayoutHandler` with `updatePayoutLocked`. B2 requires an empty/disposable migrated DB and the actual runner under both an elevated and restricted role; do not reuse application data or credentials. The scratch files preserve complete executable probes for the assigned fix owner.

No full test suite/check/build/image, nested worker, push, issue mutation, deployment or production claim. Review findings were durably sent to coordinator and integrator in `msg_d9125a60d567` and `msg_d578dc154166`; permission clearance and strengthened probe results in `msg_9338ba9282da`. The final-head request was sent via blocking Orca question `msg_155120f348a2`; it remained pending when the coordinator explicitly redirected settlement to this current-head CHANGES_REQUIRED review. No later B1/B2 fix source was claimed reviewed or cleared. Complete findings/contracts and exact probe paths were also sent directly to the final-fix owner `ctx_4e686b196063` in `msg_1036c5e7e090`.

Live provenance: Run `run_ed3d150be0e2`, task `task_99a200b62641`, dispatch `ctx_b409636fc327`, worker `term_b20196b1-7494-4862-985c-38e2bbb194c2`, coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231`.

## Final disposition and cleanup

B1 and B2 are the complete new required-finding list; permission R1 is cleared, and the accepted prior policies/clearances above are retained. Final-fix ownership is `ctx_4e686b196063`; the coordinator will commission one fresh scoped review after backend and product fix lists are complete. That next review must inspect exact adopted sources for acceptance ID/report-revision binding, both transaction orderings, current/legacy payment integrity, worker startup rejection and restricted-role success. This dispatch deliberately makes no final CLEAR claim for fixes it has not seen.

`docker rm --force audit2-final-backend-pg-b409636f` returned the exact owned container name; a subsequent `docker ps -a --filter name=audit2-final-backend-pg-b409636f --format '{{.Names}}'` returned no rows. Thus its database, fixture role/data and process are removed; no server/worker/container remains owned by this review. Both scratch dependency symlinks were removed, without mutating dependencies. Preserved probes require a newly allocated disposable DB and read-only dependency link before reuse; their old port is historical evidence, not permission to connect to a future occupant.

Only this report is committed. Staged-path and whitespace checks are run before its final commit; worker_done carries its resulting immutable commit with the original live lifecycle IDs exactly once.
