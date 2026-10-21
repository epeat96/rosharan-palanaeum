# Independent sessions/auth/client review — #11 / #12 / #38 / #45

Verdict: **changes required** for two owned P2 client consistency regressions. Server authorization/revocation is not bypassed by either finding. This review does not clear the combined application or close the issues.

## Reviewed boundary and evidence

- Base `13519c71ee07f1a414746042faf461d87af26904`; delivered HEAD `4dec048dd84682104cbe84c22ad5d3b3278b6e01`.
- Owned sequence: `baf85c8`, `0900187`, `836707b`, `81d317c`, `20a0905`, `4dec048`. Audit/body/reader composition commits on this branch are dependencies, not sessions-owned changes.
- Immutable package `/tmp/rosharan-audit-completion/reviews/sessions-task.diff`, SHA-256 `2afb46f010bf51f40512f0ffe6b0f5ab030badede9c369d6d90b9d5c12d627b3`; compared its owned paths/changes with final source. Read the task brief, original issue JSON, audit completion plan, owner plan/report, implementation and focused tests.
- Earlier refresh-order findings F1/R1 were independently cleared at `81d317c` by `2952fe3`; that clearance is carried forward, not re-earned here. Reader and audit primitive fixes were separately cleared; no repeat probes or owner-suite reruns.
- New evidence: two isolated Node v24.15.0 commands reproduced the concrete client concerns below, with synthetic users/Responses and no network, database, server, dependencies installation or real keys. No product files changed.
- Owner evidence remains **owner evidence**: 36 targeted tests including disposable actual PostgreSQL, three-base Chromium fixture, and Astro check with zero errors. The fixture imports production auth components/routes but substitutes middleware/pages/Torn transport, so it cannot establish final middleware/layout/CSP/peer integration.

## Owned findings

### S1 — P2: logout completion is not a session-generation boundary

**Exact lines:** `src/lib/client-session-store.ts:46-54`, especially the unconditional publishes at 51-53; permitted concurrent refresh at 29-42. Real refresh triggers are `src/lib/client-session.ts:47-49`. `ApiKeyManager.tsx:15` stays mounted after successful logout, so the effect is visible without navigation.

**Trigger:** start logout (generation advances once), then a focus/visibility/poll refresh while revocation is pending. The `/me` response may be produced before revocation but delayed in transit. Resolve logout successfully, then deliver that old `/me` response. Logout completion never advances generation, so the refresh passes its revision check and restores the former name and all capability bits after confirmed sign-out. Separately, a logout started for A can finish after a newer B login has been invalidated/refreshed; its unconditional publish erases B's verified state. Global logout notification and `UserProfile.tsx:7` navigation also need to respect whether that logout still owns the active generation.

**Observed:** the first schedule ended `authenticated`, user A, all four management/edit booleans `true`, after logout had returned `true` and published anonymous. The second ended `{status:'anonymous',user:null,reason:'logout'}` after user B had already been verified.

**Minimal fix:** give logout an operation generation, prevent or fence refreshes during the active operation, and advance the generation on settlement before publishing its outcome so refreshes launched during logout cannot land afterward. Ignore an old logout's state changes and stale notifications/navigation when a newer login/switch owns the store; account for real browser Set-Cookie ordering when defining the superseded-operation result. Add both deterministic deferred-response schedules to the store tests. Preserve truthful failure/retry behavior.

**Reproduction of both schedules** (executed directly against the delivered TypeScript, exit 0 confirming the undesirable outcomes):

```js
import assert from 'node:assert/strict';
import {createClientSessionStore} from './src/lib/client-session-store.ts';
const a={id:123,name:'A',factionId:55523,position:'Leader',hasCredential:true,
 can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true};
let doneLogout,doneMe;
const s=createClientSessionStore({load:()=>new Promise(r=>doneMe=r),
 logout:()=>new Promise(r=>doneLogout=r),clearLocal(){},notify(){}});
const exiting=s.logout(), refreshing=s.refresh();
doneLogout(Response.json({success:true})); assert.equal(await exiting,true);
assert.equal(s.getSnapshot().status,'anonymous');
doneMe(Response.json(a)); await refreshing;
assert.equal(s.getSnapshot().status,'authenticated'); // BUG
let doneOld;
const t=createClientSessionStore({load:async()=>Response.json({...a,id:456,name:'B'}),
 logout:()=>new Promise(r=>doneOld=r),clearLocal(){},notify(){}});
const old=t.logout(); t.invalidate('switch'); await t.refresh();
assert.equal(t.getSnapshot().user.id,456);
doneOld(Response.json({success:true})); await old;
assert.equal(t.getSnapshot().status,'anonymous'); // BUG
```

Run with `node --input-type=module` on stdin in the reviewed checkout. Existing `client-state.test.ts` covers refreshes begun *before* invalidation and notification ordering; neither schedule above is covered.

### S2 — P2: a previous account's delayed API denial invalidates the new account

**Exact lines:** `src/lib/api-client.ts:8-9`; unconditional `invalidateSession` delegates to `src/lib/client-session.ts:54` and `client-session-store.ts:19`.

**Trigger:** A starts an API request; another tab signs in as B; the shared store handles the switch and successfully verifies B; A's old request later returns 401/403 (e.g. A was revoked by replacement). `apiFetch` has no captured session generation and invalidates B as expired/denied. B's profile and actions disappear and a misleading reauthentication link is shown until a later revalidation. New login state is specifically protected against stale `/me` responses but not other API responses.

**Observed:** source-executing VM probe ended `{status:'anonymous',user:null,reason:'expired'}` after B/id456 was verified. Used `node --experimental-vm-modules --input-type=module`, `stripTypeScriptTypes` on the actual `src/lib/api-client.ts`, an `import.meta.env.BASE_URL='/'` initializer, synthetic URL/invalidation dependency exports, and deferred fetch; the invalidation export called the actual `createClientSessionStore`. Sequence: verify A → call actual `apiFetch` → invalidate switch/verify B → release A's fetch as 401 → observe anonymous. Exit 0; Node's VM/type-strip experimental warnings are harness warnings. No browser/runtime integration claim is made by this probe.

**Minimal fix:** expose a credential-free session revision, capture it before dispatching API requests, and apply unauthorized invalidation only if the same revision is still current (or revalidate the current cookie instead). Keep current-generation 401/403 invalidation immediate and preserve unsaved fields. Cover delayed 401 and 403 across login/logout/permission changes with deterministic tests. Do not expose nonce or raw cookie to accomplish correlation.

## Per-criterion verdict

“Owned supported” means source inspection plus the identified owner evidence supports this boundary; it does not assert this reviewer reran that evidence. “Gated” requires integration evidence; “blocked” includes a reproduced owned defect.

| Original criterion | Verdict and evidence/remaining gate |
|---|---|
| #11 leaving/demotion bounded | Owned supported: 5-minute refresh, exact user/faction revalidation, invalid membership revocation; DB authority supplies position. Carried refresh-fence clearance; owner PG/demotion tests. Final consumers must use these helpers. |
| #11 sensitive mutations refresh authority | Gated: `requireFreshUserAuth` forces upstream validation and has no outage fallback; owned payouts adapter uses it at `payouts.ts:7`. Other mutation owners must adopt it (see G2). |
| #11 logged-out/revoked token rejected | Owned supported server-side: hash-backed nonce check, live conditional update, DB revoke and ciphertext NULL; owner PG/replay401 evidence. S1 affects UI, not copied-token validity. |
| #11 consistent expiry/reauth preserving work | Blocked/gated: owned controls invalidate 401/403 and profile opens reauth in a separate tab without reload; S1/S2 break state consistency; actual editors/report state and production redirects remain peer gates. |
| #12 no default raw localStorage persistence | Owned supported: transient key input/login body only, legacy key removal; no Torn key JWT/cookie payload or owned browser storage/log call. Peer clients must stop demanding legacy storage (G1). |
| #12 cookie-only requests carry no key | Owned supported helper/adapters: `apiFetch` strips key/faction headers; proxy and war lookup resolve encrypted live-session keys. Full request graph gated on G1/G2. |
| #12 truthful signing/storage/retention/revocation copy | Owned supported: shared CredentialNotice distinguishes signed HttpOnly cookie and encrypted server key, 7d/12h and logout/replacement/Torn revocation; report specifies rotation/backups. Runtime retention implementation supported, deployment wiring gated. |
| #12 minimum permissions and clearing | Owned supported UI: basic/faction, members, attacks/revives/rankedwarreport selections and settings links; explicit key deletion action; real Torn permissions not exercised. Server deletion supported; S1 blocks reliable post-clear UI. |
| #38 valid cookie with storage unavailable | Owned supported profile/guide-controls/key-manager and cookie credential adapters; owner blocked-storage Chromium. Entire features/navigation gated on legacy consumer/layout adoption G1. |
| #38 failed logout clears local state and tells truth | Owned supported ordinary failure: legacy credentials/drafts cleared before fetch; 503/network failure retains retry/cookie and states uncertainty; server revokes/deletes before cookie removal. Concurrent settlement blocked by S1. |
| #38 401/403 invalidate stale UI and offer reauth | Blocked by S1/S2; current-generation direct invalidation and new-tab reauth are present, but delayed responses can restore/erase the wrong state. Peer direct fetch consumers must participate. |
| #38 cross-tab login/logout consistent | Blocked by S1/S2 for adversarial timing; source contains credential-free BroadcastChannel/storage fallback and focus/visibility polling, owner ordinary two-tab flows passed. Peer nav must consume the shared store. |
| #45 expired guide/named report deep link | Owned login supported; gated on CSP middleware/BaseLayout actually supplying safe original path+query. This checkout's uncomposed middleware still drops returnTo. |
| #45 root/trailing/nontrailing subpaths | Owned helper/login supported; owner three-base fixture evidence. Final production middleware/layout/CSP composition pending. |
| #45 no external/malformed open redirect | Owned supported: length/control/slash/backslash/dot/nested encoding/base containment/API-login loop checks in pure return-target helper; server resolves prop and client validates again. No new bypass identified. |
| #45 failed login/retry keeps destination | Owned supported: stable server-sanitized returnTo prop; error does not navigate/reset it, success navigates immediately. Owner fixture covers retry for all bases. |

## Additional lifecycle and callsite conclusions

The row contains a UUID plus SHA-256 nonce digest, encrypted credential and immutable actor/faction scope. Reads consult the DB and enforce 7-day absolute and 12-hour idle limits. Refreshes reserve a DB version before upstream validation; conditional commits recheck revocation/expiry. The old JWT alone cannot authenticate; claims have issuer/audience, HS256 and typed identity/session/time checks. No new regression found in these mechanisms; no new race probe was run against already-cleared refresh ordering.

AES-256-GCM uses random IVs and session/user AAD. Production requires a canonical 32-byte key independent of JWT_SECRET, with bounded previous-key ring; previous-key reads reencrypt and missing/tampered keys revoke. Logout/replacement revokes the old row before deleting cookie/retaining a replacement key. Expired credentials are denied immediately and maintenance clears bounded batches after first DB use and every minute. Startup/offline/backups remain documented operational retention constraints.

`getSessionTornKey(sessionId,userId,factionId)` verifies exact trusted scope before the internal credential lookup; immutable scope plus revalidation prevents moving a job to another actor/faction. Its `touch=false` path does not update browser idle time. Final durable job persistence/resume behavior belongs to imports integration, not this helper review.

Owned proxy lines 17-26 authenticate, reserve proven actor, fetch the live encrypted key and preserve the roster path allowlist; injected headers do not choose credentials. Owned war lookup lines 11-17 likewise resolves cookie authority/key and returns 401 on missing key; neither getter falls back to a header. Their repeated resolves fail closed if the second lookup finds revocation. Owned payouts adapter passes the forced-fresh helper into the existing locked handler. No additional owned adapter regression identified.

The new AuthGate SSR guard (`AuthGate.tsx:20-21,41,45`) keeps its key input/submit disabled until hydration; ApiKeyManager's initial loading snapshot disables its key input. The standalone login has one semantic main/h1, label/error association and 44px input; no private content is mounted behind a modal. Source and owner delayed-hydration browser evidence support this boundary; production CSP still must hydrate it.

## Exact cross-task gates (not newly claimed owned defects)

1. **G1 — peer client adoption and mounted data:** in this deliberately uncomposed checkout, `GuideEditor.tsx:43-44` refuses to save without the removed localStorage key; `roster-view-state.tsx:7`/`roster-client.ts:24-29` and `AdminPanel.tsx:20-21`/`roster-permissions.ts:74-80` still require/read it. `pages/index.astro:21-28` still uses cached permission/old event. Guides/mobile/war/dashboard/API owners must integrate cookie-only/shared-store calls, permission notifications, identity-switch data invalidation and mounted unsaved-work preservation. Exercise actual editor/admin/roster/war workflows with blocked storage and account switches; the synthetic textarea fixture is not that evidence.
2. **G2 — mutation and job consumers:** the uncomposed `api/guides.ts:9`, `api/admin/users.ts:23`, `api/war/reports/index.ts:22`, `api/war/reports/[name].ts:23`, `api/war/clear.ts:9` still use cached-read authority; admin POST lines 30-31/import-handler lines 43-44 still require raw-key headers. Integrate owning tracks' forced-fresh mutations and session-bound import/job accessor. Verify demotion/outage/revocation against real final mutation/job paths, exact actor/faction persisted job scope and explicit reauth/recovery after credential deletion; do not infer adoption from the helper's existence.
3. **G3 — middleware/layout/CSP:** current `middleware.ts:13-21` has auth outside the downstream try and redirects without returnTo; `BaseLayout.astro:26-27` also drops it and navigation is server-prop based. These are other owners' composition responsibilities. Integrate safeReturnTarget and safe auth outage handling, reactive navigation, private no-store, strict production hydration and root/subpath routing. Verify fresh/expired/deep-link/error/retry flows against the actual production middleware and layout.
4. **G4 — schema/runtime/release:** consolidate the sessions proposal/export including `refresh_version`, then run fresh/restored disposable migrations and restricted runtime-role checks with the final combined schema. Wire identical independent encryption key rings to all web/job processes, generator/Compose/runtime startup, rotation/restart and cleanup retention. Migrate bare-JWT test fixtures to live session rows; run final combined checks/builds/browser/CSP/consumer validation. This review did not use a user DB or launch a server.
5. **G5 — audit cross-layer routing:** already identified elsewhere: reservation failure at `session-service.ts:50` is outside the refresh audit catch; scheduled purge (`sessions.ts:34-36`, repository purge) does not emit per-policy revocation outcomes; middleware denial/request-ID correlation also needs cross-layer completion. These findings were explicitly routed separately in the dispatch and are **not cleared here**. Audit primitive/reader clearance does not clear these callsites. Login/logout success/failure callsites otherwise carry allowlisted IDs and sanitized events; no raw key/JWT/cookie/name logging found in owned paths.

## Limits and handoff

Only this review document is changed/committed. New evidence is limited to the three deterministic schedules in two local commands; there was no new PG/browser/build/check suite, network request, production deployment, live Torn permission test, physical-device or screen-reader test. Both new findings were sent to the live coordinator before completion. Re-review S1/S2 fixes with focused timing tests, then clear G1-G5 against the final composed candidate before calling the four issues complete.
