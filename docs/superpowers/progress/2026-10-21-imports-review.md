# Independent imports review — #19 / #28

Verdict: **changes requested for one P2 finding** in the final pre-write session check. The durable job, retention, atomic-clear and shared-admission architecture otherwise satisfies the reviewed backend contracts. This report does not close either issue or establish whole-application acceptance.

## Scope and provenance

- Original base: `13519c71ee07f1a414746042faf461d87af26904`.
- Owned product/test head: `122e6ba277bd7b672d48716f434eff0e493590a2`; delivery report: `944a4e5`.
- Reviewed owned commits: `bc496b8`, `1d16e4e`, `676177f`, `122e6ba`, `944a4e5`. Peer-helper composition commits are dependency context, not this owner's changes or integration authorization.
- Immutable review input: `/tmp/rosharan-audit-completion/reviews/imports-task.diff`, SHA-256 `7898377056ad49f6d98a175393ac156e95b4009050654b44c72eee71a17bf339`.
- Read the task brief, original issue-contract JSON for #19/#28, full owner report, implementation, focused fixtures, and relevant session/body/transaction/upstream dependencies in this checkout. No product changes, nested workers, pushes or issue changes were made.

## Required finding

### R1 — P2: session revocation/replacement during the final proof still permits a page write

**Location:** `src/lib/import-job-worker.ts:67–71`, specifically the awaited `verifyImportCredential` at line 69 followed by `commitPage` at line 71. `ImportJobStore.commitPage` fences the lease and cancellation, but does not check session liveness or credential version.

**Trigger:** a page has been fetched; the second `getCredential` returns the original live key; while the final `/v2/user` identity proof is in flight, the session is revoked/expires or its key changes. The proof can still return the same valid Torn owner/faction. The worker commits that old page without reading the session again. The await includes network/body processing and shared database admission, so this is a concrete asynchronous boundary.

**Observed evidence:** an isolated PostgreSQL fixture used the real encrypted `sessionService`, its real PostgreSQL repository, and `getSessionTornKey`. The synthetic final proof handler called `sessionService.revoke(session.id, session.tokenId)` before returning a valid identity response. After `runImportJob`, `getSessionTornKey` returned `null`, but attack ID77 existed and attacks had status `completed`; revives then failed on the revoked session. Separate accessor-contract probes changed the key during the same final proof and likewise committed the attack page. Controls revoking/replacing the key during the data fetch wrote **zero** attack rows and failed the attack stage.

```text
during-data/revoked:         rawAttacks=0 attacks=failed    job=failed
during-data/replaced:        rawAttacks=0 attacks=failed    job=failed
during-final-proof/revoked:  rawAttacks=1 attacks=completed job=failed
during-final-proof/replaced: rawAttacks=1 attacks=completed job=completed
actual encrypted revocation: accessor=null, persistedAttacks=1,
                            attacks=completed, revives=failed
```

**Impact/severity:** P2 correctness/security-lifecycle gap: one page, its retention association and progress can be persisted after the final session/key authority has gone away. Fresh Torn owner/faction proof still applies, so this is not evidence of cross-faction deletion or writes under another Torn user's identity.

**Minimal fix:** re-read the exact session credential **after** the final awaited identity proof and reject absent/changed keys before `commitPage`; retain committed earlier pages and the unchanged checkpoint for the rejected page. Add regression cases that revoke, expire and replace the credential during that final proof, including a last revive page which would otherwise finish the job. If the intended promise is strict revocation at transaction commit, additionally fence the session's live state/credential version in the page transaction; a separate accessor check cannot make that stronger promise atomic.

**Minimal reproduction recipe:** create the pending import/session tables in an isolated database, create an encrypted session and queued job, then run the actual worker with `getCredential: getSessionTornKey` and a synthetic `fetchApi`. Return one attack at time10 for the data request. On the second identity request, await `sessionService.revoke(id, tokenId)`, then return `{profile:{id:7},faction:{id:55523}}`. Assert no attack/ownership/counter/checkpoint commit; the reviewed code instead persists that attack. No live Torn service is needed.

## Criterion-by-criterion disposition

“Pass” below is a backend/source review verdict, with new execution identified explicitly. The owner's 54-test results are reported evidence, not a claim that this reviewer reran that suite.

| Criterion | Verdict and evidence |
| --- | --- |
| #19: A cannot remove B's retained data | **Pass.** `import_ownership` is keyed by kind/event/faction, independent of participants. Clear removes only the authorized faction's selected associations. Both clear and page commits take the same transaction advisory lock before raw retention decisions; another faction's association prevents raw deletion. Owner fixtures cover shared IDs and concurrent B import/A clear. |
| #19: selected range and counts | **Pass backend.** Inclusive event-time filtering, positive integer `from < to`, maximum31 days. Preview and clear return exact faction/range; `removed` counts associations and `deleted` counts physical raw rows. Preview binds session/user/faction/range/revision/counts with five-minute expiry. Imported coverage changes revision even if counts do not change. |
| #19: atomic attack/revive deletion | **Pass.** Both association/raw deletes, preview consumption and faction revision use one bounded `runDbTransaction`. Owner's real PostgreSQL second-delete trigger test verifies rollback and reuse of the same confirmation after removing the fault. No report/payout table is accessed. |
| #19: explicit scope and unauthorized UI hiding | **Backend pass; UI integration pending.** Fresh session/leadership check precedes body parsing. The reviewed server contract supplies explicit preview/confirmation. Rendered controls and destructive copy belong to war-ui integration and were not browser-tested here. |
| Legacy retention, including later A/B adoption | **Pass.** Migration backfills every preexisting raw ID. A duplicate with no known ownership is protected before adoption; no code removes its legacy marker. Later A/B adoption cannot turn unknown provenance into exclusive deletable ownership. Owner fixture explicitly covers post-migration unowned ID900 adopted by both factions and retained after both clears. |
| Orphan-only deletion and confirmation failure semantics | **Pass.** Raw deletion is restricted to removed IDs with no other-faction owner and no legacy marker. Range/actor/revision/expiry checks precede mutation; rollback preserves the one-use confirmation. |
| #28: stage/pages/rows/partial/last update | **Pass backend.** Jobs/stages and next cursors are DB-backed. Raw rows, associations, page/row/inserted/duplicate counts and checkpoint share one transaction. New PostgreSQL trigger probe failing association insertion left raw rows and page counters at zero; retry succeeded. Rendering is delegated. |
| #28: duplicate starts and reload | **Pass backend; browser integration pending.** Faction lock plus partial unique active-session/faction index serializes starts; reused response returns the existing job's actual range. List/get require exact user/session/faction and list is bounded to20. Owner concurrent-start/default-session fixtures are substantive. No new browser reconnection claim. |
| #28: completed attacks survive revive failure; revive-only retry | **Pass backend.** Retry rejects completed stages and revives before completed attacks, preserves counters/cursors, resets only incomplete stages and rejects another active session/faction job. Worker skips completed attacks. Owner actual-engine fixture verifies no attack re-fetch on revive retry. |
| #28: cancellation and restart | **Pass.** Pending cancellation settles immediately; running cancellation fences `commitPage`, retains prior pages and is settled cooperatively. New real-PG probe cancelled after a committed attack page, expired its lease, reclaimed it and settled cancellation without reading credentials; the committed raw row survived. |
| Leases and stale writers | **Pass.** UUID lease tokens, 60-second deadlines, 10-second heartbeat, row locks and status/token/time predicates fence stale writers. Claims use `FOR UPDATE SKIP LOCKED`; expired running jobs are reclaimable. Owner two-process kill/restart evidence was inspected rather than repeated. |
| Uncertain COMMIT outcomes | **Pass.** New tests let real PostgreSQL COMMIT succeed and then reject its client acknowledgement. A middle attack page retained page1/checkpoint20 and failed truthfully; a completed attack stage retained terminal cursor and requeued; completed revives left the whole job completed. No committed stage was demoted or lost. |
| Session/owner/faction/key replacement before each page write | **Partial / R1 required.** Both fresh identity proofs enforce numeric owner/faction equality, and data-fetch-time replacement/revocation controls block writes. The final-proof session race remains. Worker access does not extend browser idle lifetime. Expired/revoked originating sessions cannot be rebound to a new session. |
| No raw keys persisted | **Pass.** Jobs store opaque session/user/faction references and numeric cursors; session credential storage uses the supplied cipher. Shared reservations/aliases persist SHA-256 key fingerprints, not keys. New shared-budget probe inspected stored rows for synthetic key absence. Safe persisted errors use bounded allowlisted messages. |
| Shared admission across web and worker | **Pass in reviewed composition.** Both use `fetchTornApi`; shared wrapper reserves before every physical fetch, including cold proof, and awaits owner registration before releasing successful proof. Known-owner reservations aggregate aliases in PostgreSQL, with existing per-key/local limits retained. Owner two-OS-process fixture exercises the actual shared boundary. |
| Bootstrap transfer/recycling, cooldown and cleanup | **Pass.** `was_bootstrap` remains charged after owner transfer; global20/minute and unknown-key10/minute are independent from the known-owner60 limit. New DML-only probes tested unknown-key rejection, global bootstrap rejection after successful proofs, transfer to one owner across two aliases, retained cooldown after alias removal, and clock-advanced expiry/cleanup of all three shared tables. |
| Shared DB outage and bounded upstream behavior | **Pass source/owner evidence.** Shared admission translates DB failure to safe503 before physical network access. Existing local proof/waiter/concurrency bounds and 10-second/4MiB physical fetch limits remain in the wrapped fetcher. Owner outage fixture was inspected; no real network was used here. |
| Inclusive pagination from fc3a415 | **Pass.** Pagination utilities are unchanged; the job worker fetches `from == to` and advances a short stationary cursor without skipping a saturated second. New durable-worker probe fetched cursors10 and20 and retained both rows. |
| Production JS startup/health/SIGTERM | **Pass focused runtime.** New probe built the independent JS bundle and launched it under a role with schema USAGE and table SELECT/INSERT/UPDATE/DELETE only. It claimed/failed a revoked-session job without Torn, wrote mode0600 health, passed the actual `--healthcheck`, exited0 on SIGTERM and removed health state. Web-only operation cannot execute jobs. |
| Body/auth/audit boundaries | **Pass source and inspected owner fixtures.** Real shared body helper is used with16384 bytes/5000ms after auth; exact payload/stage types are checked. Purge success is emitted after committed clear; failure events carry no success counts. Detailed sink/session behavior remains the respective dependency owner's scope. |

## Independent execution and limits

Executed `npm ci --include=dev --no-fund --no-audit` in this worktree:415 packages installed, no package/lockfile changes. New review probes were scratch scripts `/tmp/imports-review-probes.mjs` and `/tmp/imports-review-session-runtime.mjs`; both completed with exit0 after fixture setup corrections. The runtime fixture initially rejected a deliberately low-entropy synthetic encryption key and URL search-path option; corrected fixtures used random synthetic secrets/passwords and a role-configured search path, preserving production validation.

The probes used only the newly created, labeled `audit2-imports-review-pg` PostgreSQL16-alpine container on127.0.0.1:5462. They created/dropped their own schemas and DML roles. Finalization removed that disposable container. All upstream responses were synthetic; the actual standalone runner processed only a revoked session, which cannot reach Torn. No user DB, real key, `.env`/`.envBU`, live network import, whole-app build, Docker image build, or global suite was used. `git diff --check` passed before report commit. Only this report is committed.

The owner-reported54 targeted tests, real two-process quota/restart tests, and runtime evidence were read in context. This review deliberately added association-boundary rollback, post-crash cancellation, actual rejected COMMIT acknowledgements, final-proof revocation controls, and DML-only runtime/cleanup probes rather than rerunning the owner's whole suite.

## Integration gates

1. Route R1 to the imports owner and rerun its final-proof regression before accepting the lifecycle contract.
2. Consolidate/export both schema modules, pending SQL fragments and migration journal under coordinator ownership. Preserve the explicit legacy-retention backfill; schema generation alone cannot reconstruct it. Verify fresh/restored disposable migrations and runtime DML grants.
3. Build/supervise `node dist/import-worker/runner.mjs` separately from web with the same validated DB/session encryption settings, writable health path, healthcheck and stop grace. Focused runner success does not establish the final Docker/Compose integration.
4. Preserve the intentionally retained participant-authorized shared-cache read policy. A successful clear may leave shared/legacy rows visible; UI must explain association removal versus physical deletion and display the selected faction/range. Do not treat that visibility as a backend ownership defect.
5. Verify actual UI polling/reload/retry/cancel/partial progress and hidden unauthorized destructive controls in the final app. Cross-track migrations, UI, root/subpath browser acceptance, deployment images and final issue closure remain coordinator work.
