# Independent guides review — #36

**Verdict: request changes.** Three owned editor defects remain: one P1 account-transition race and two P2 draft/recovery defects. Shared-module integration and foundation F1 are separate pending work, not additional defects charged to this implementation.

## Scope and provenance

- Immutable base: `13519c71ee07f1a414746042faf461d87af26904`.
- Reviewed implementation: `c8cd1f70fadb4048518b03a21a635ebafb27b221`; delivery report: `e7c25d65f317f6802ec3710a175a01cbf21ced29`.
- Read the task brief, original #36 body in `docs/superpowers/specs/2026-10-21-issue-contracts.json`, implementation checklist, delivery report, full owned diff at `/tmp/rosharan-audit-completion/reviews/guides.diff`, and actual owned source/tests. No peer commits were imported.
- Only this review document changes. No product edits, nested workers, credentials, external network, database, dev server, dependency installation, push or issue changes were used for this review.

## Findings

### G1 — P1: a stale identity response resumes a save after an account switch was detected

**Location:** `src/components/GuideEditor.tsx:57–65`, especially line 65; continuation at lines 128–131; switch handling at lines 61–62 and 83–87.

**Trigger:** Account A has unsaved work and clicks Save Changes. Hold the resulting `/api/users/me` response containing A's identity. A sign-in event then triggers a second verification, which returns account B: the component correctly clears the draft/form and displays “A different account is signed in.” Release the earlier response for A. `verify()` only checks `switched.current` before its fetch, so the obsolete response sets `identity='ready'` and returns true. The original submit closure proceeds with A's captured fields despite the detected switch.

**Observed:** In real Chromium with the exact component, the switch first reset the title to `Published title` and sent zero writes. Releasing A's held response then emitted a PATCH containing `title: "Account A draft"`, `originalSlug: "stable"`, `expectedRevision: 3`, while the intercepted current-account state was B (`999`). Save Changes became enabled again and the account-change alert disappeared. The probe deliberately returned 409 rather than publishing; it proves the outgoing request and stale UI restoration, not an actual database write. The production route authenticates the current cookie (`src/pages/api/guides.ts:21`), so a capable B would supply the authority/attribution for that unintended request.

**Impact:** Observing and clearing an account switch does not prevent the previous account's in-flight draft from being submitted under the new session. This also defeats the component's terminal `switched` guard and can enable editing that cannot subsequently persist or save.

**Minimal fix:** Fence verification and save continuations with an identity generation. Invalidate it synchronously on login/logout/account-change events, lock immediately, and reject obsolete completions after both fetch/JSON awaits and before preview/save requests or success side effects. Recheck `switched.current` after asynchronous verification. The shared client-session store already demonstrates generation fencing; a server-side expected-editor identity check can additionally bind a draft to its intended verified account without treating that client value as authorization. Add the delayed-A/newer-B ordering as a regression test.

### G2 — P2: reverting all fields to the publication leaves the previous draft recoverable

**Location:** `src/components/GuideEditor.tsx:42–46` (early return at line 43); autosave effect at line 103.

**Trigger:** In edit mode, change `Published title` to `Transient edit`, allow autosave, then manually change it back to `Published title` with every other field matching the publication. The component now considers the form clean but skips persistence without removing the previous stored draft.

**Observed:** The real DOM had no unsaved-changes status, while localStorage still contained `Transient edit`. After remount/reload, the editor offered recovery and Recover draft restored `Transient edit`, resurrecting the change the user had reverted. The final probe completed successfully with no page errors.

**Impact:** Navigation with a clean form silently retains an obsolete draft; later recovery restores a state that does not represent the user's last work. The same stale entry can outlive a manual undo until expiry/discard/save.

**Minimal fix:** Once draft recovery has been checked and no recovery choice is pending, remove this guide's stored draft when the current form equals its baseline. Preserve the existing pending-recovery guard so mounting with clean baseline fields cannot delete an undisplayed draft. Test edit → autosave → manual revert → reload, expecting no recovery offer.

### G3 — P2: successful reauthentication cannot initialize recovery after an initial failed verification

**Location:** `src/components/GuideEditor.tsx:70–76`, with focus/session-event paths at lines 82 and 87 and the permanent lock at line 143.

**Trigger:** The editor's first identity check returns 401 (or another verification failure), then the same account signs in in another tab and the mounted editor receives the session login event or focus revalidation. Later `verify()` succeeds, but only the mount promise initializes recovery and sets `draftChecked`; that original promise has already returned at line 71.

**Observed:** With a valid stored draft, the first request returned 401 and the second returned the original verified account/capability. The session-expired alert disappeared, but Save Changes remained disabled, Recover draft count stayed zero, and no alert explained the lock. A full reload caused the third verification to discover the same stored draft and display recovery.

**Impact:** Reauthentication or restored access leaves a mounted editor unusable, with recovery inaccessible until an undisclosed reload. This is distinct from ordinary expiry after a successful initial draft check, which retains `draftChecked=true`.

**Minimal fix:** Initialize recovery exactly once after the first successful, current-generation identity verification, regardless of whether it was initiated on mount, focus, session notification or retry. Keep the form locked until that initialization finishes and do not reread/overwrite ongoing edits on every focus. Test initial 401 → same-account login event → recover without reload.

## Per-criterion verdicts

| Contract / criterion | Verdict and evidence |
| --- | --- |
| #36: refresh/navigation recovers unfinished drafts and warns before discarding | **Not fully satisfied: G2/G3.** Normal recovery, beforeunload and cancelable explicit discard exist in `GuideEditor.tsx:68–110,157–165`. Owner's three DOM scenarios exercise ordinary reload/navigation/401 recovery and confirmation. New probes expose stale manual-undo recovery and the first-check reauth lock. |
| #36: preview and publication share sanitization/formatting | **Pass by source review; runtime evidence is owner-reported.** `src/pages/api/guides/preview.ts:19` and `src/pages/guides/[slug].astro:33` both call `renderGuideMarkdown`; both editor/read page import `guide-content.css`. The renderer allowlists HTML and attributes, strips executable protocols/handlers through sanitize-html, and applies external-link protections including backslashes. Owner evidence includes malicious markup in actual preview DOM. No new concern justified repeating those tests. |
| #36: correct edit labels and no silent overwrite of a different guide | **Server targeting/labels pass; account transition fails G1.** Create uses POST, edit uses PATCH with original immutable identity/revision (`GuideEditor.tsx:129–131,146,184`). `guide-store.ts:10–11` atomically declines duplicate creates; lines 18–30 reject identity changes and compare the revision on the write. Owner's actual PostgreSQL concurrent scenario reports one winner and one conflict. G1 still submits the wrong account's captured work after a detected switch. |
| #36: explicit slug policy and meaningful revision attribution | **Store/policy pass, subject to integration and G1.** Read-only slug/message in `GuideEditor.tsx:172–174`; route rejects mismatch at `api/guides.ts:35–36`. `guide-store.ts:27–30` updates editor ID/name/time and increments revision only on changed fields, preserving original author/date. Read page displays later attribution (`[slug].astro:75–78`). Account-continuation intent remains defective under G1. |
| Verified user/faction/base/guide draft isolation, 24-hour expiry and no raw credentials | **Structurally sound; transition incomplete G1/G3.** `guide-drafts.ts:22–26` constructs allowlisted payloads; lines 39–48 reject owner/guide/revision/expiry mismatch; lines 51–65 isolate/prune by normalized base and account/faction. Stored metadata has no Torn key/cookie/token field. Expiry is from the last edit, not an invented refresh time. Explicit account-change clearing works until the stale continuation in G1. |
| Fresh cookie-only authorized writes before bounded parsing, safe typed fields | **Owned adoption passes; integrated execution remains provisional.** Publication route calls `requireFreshUserAuth`, then `getCanEditGuides`, before `readJsonBody` (`api/guides.ts:21–28`), with 10s timeout and shared 1,100,000-byte limit. Editor sends same-origin cookies, no key header. Preview authenticates/capability-checks before bounded read; it uses ordinary session auth because preview does not mutate publication. Actual validator source at the report's baseline strips forged metadata and rejects malformed types/reserved slugs. |
| Audit actor/correlation and safe failures | **Owned adoption passes; shared delivery pending.** `api/guides.ts:11–19,45–47` records verified actor/faction, family scope, request correlation and safe response outcome without guide content/identifiers. Reported recorder source catches sink/alert failures so logging cannot change the mutation result. Owner route scenario asserts correlation/redaction and unavailable-table handling. |
| Shared family guides / root and subpath compatibility | **Source policy preserved; full-app browser acceptance pending.** Read/edit/new routes keep family auth and existing leadership/faction-scoped delegation helpers; no faction ownership filter was added to guides. Owned navigation/API calls use the configured base via `warControlsUrl` or normalized Astro base. Draft namespaces normalize trailing slashes. No production subpath/CSP browser run was performed here or claimed by the owner. |

## Revision/conflict behavior inspected

- Duplicate create is an insert with conflict-do-nothing, not an upsert. PATCH has no creation path; missing guide yields 404 and immutable-identity mismatch yields 400.
- A read already showing a different revision returns conflict before comparison (`guide-store.ts:23`). A meaningful edit also compares expected revision in the UPDATE predicate (`:30`), so an intervening writer cannot be overwritten after the read.
- A current-revision no-op returns unchanged at the read and performs no update (`:24–26`), preserving attribution/revision. An overlapping update after this read does not imply a lost write: the no-op can precede that writer. No defect is asserted solely because the no-op does not issue another CAS statement.
- Recovery sets `expectedRevision` from the stored draft, not the newer publication (`GuideEditor.tsx:162`). The route checks stale revision even if submitted fields happen to equal the current row, so recovery is not an implicit rebase or stale no-op success. Opening the latest editor can show recovery again; the user must deliberately compare/copy/discard before applying changes to the latest revision. G2 concerns the stored *field state*, not a revision increment error.

## New probes and evidence limits

Two in-memory Node/esbuild + real Chromium probe scripts exercised the three specific concerns above. They imported the exact reviewed component, React and Playwright from the existing `../audit2-guides/node_modules`, defined root `BASE_URL`, ignored CSS for this behavioral probe, and used `createRoot` with verified owner `123/55523`, slug `stable`, revision `3`. Every browser request to the synthetic origin `http://guide-review.invalid` was intercepted by Playwright, including the document; no DNS/network, cookies, server, credentials or database was used. Bundles used `write:false`; no probe or product files were created.

Observed final output:

```text
REVERT {"dirtyLabel":[],"stored":["Transient edit"]}
REVERT_RELOAD_RECOVERED Transient edit
SWITCH_BEFORE_RELEASE {"title":"Published title","writes":0}
SWITCH_AFTER_RELEASE writes=[{currentAccount:999, body:{title:"Account A draft",slug:"stable",originalSlug:"stable",expectedRevision:3,...}}], buttonDisabled=false, errors=[]
REAUTH_WITHOUT_RELOAD {"checks":2,"saveDisabled":true,"recoveryButtons":0,"alerts":[],"drafts":1}
REAUTH_AFTER_RELOAD {"checks":3,"recoveryButtons":1}
```

The first harness attempt incorrectly waited for an enabled form after remount even though the intended recovery screen disables it; that harness wait timed out and was corrected. Both final scripts exited 0. These are client-state/outgoing-request reproductions, not proof of a live cross-account database mutation. No routine repeat of the owner's 5 pure, 3 DOM, 2 actual-PostgreSQL scenarios, 11 discovery tests or composed Astro check was run. Their recorded results were reviewed with their fixture limitations, not relabeled as independent execution.

## Pending integration, separately from owned defects

The source branch intentionally lacks shared session/body/validation/audit modules and cannot be assessed as a standalone integrated application. The delivery report identifies a removed temporary composition: validation `7581d3ef2c132c57510932ecf29db1c1df37b7c9`, final reader `fd2896f8f244e60b21e5cb53221a47cb01fb0613`; sessions baseline `baf85c8`, browser/authRequestId `0900187d312f42499b47de92aa2229131c581276`, final service/repository/SQL `836707b96d8a6b101261eff39b6794f181e4422e`; audit baseline `500f8af`, guide enums `204761421c511638a288158bda923997e1e6bc5d`, final recorder/sink/alerts `ac29899714e999bfa82459756a72ac933ea0dcb4`. Relevant auth, validator, recorder and reader contracts are available as committed objects and were inspected directly. Missing local imports are therefore an integration dependency, not a new G4.

The reported composition's browser-session version does not itself prove global explicit-logout draft clearing with no mounted editor. A later available session commit, `0659be56eeb3b23e81087c41785eda1d8d900ad2`, does contain prefix-wide removal in `src/lib/client-session.ts`'s logout `clearLocal` callback. That is static dependency proof only: the coordinator must select/integrate its final reviewed equivalent and verify logout without an editor. It does not repair G1/G3 in this independent component.

Foundation **F1 remains assigned to its existing owner**. Its fix, final shared-helper versions, consolidated session/guide migration, and final root/subpath/CSP application checks must precede acceptance. The owner's temporary-composition 0-error Astro check and PostgreSQL route evidence remain provisional until that final integration; no additional broad repeat is requested from this reviewer. Fix G1–G3 with focused regression cases, then validate the final composed application's identity lifecycle and publication path.
