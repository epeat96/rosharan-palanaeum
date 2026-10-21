# Independent guides scoped-fix review — round 1

**Verdict: G1 ADDRESSED; G2 ADDRESSED; G3 ADDRESSED.** No new critical or important defect found in the scoped fix. This clears the three owned editor findings; final combined CSP/session/schema and publication acceptance remains with the coordinator.

## Source and dispatch

- Original independent review: `162a5cbd0e33e5b3af7d2d7387f3f25012f7cb98`, supplied as `/tmp/rosharan-audit-completion/reviews/guides-review.md`.
- Fix baseline: `e7c25d65f317f6802ec3710a175a01cbf21ced29`.
- Reviewed fix: `5507352cfba2c36c48e31314d4547657644cf288`; delivery HEAD: `819516ae297170e375e99720574c715425f2a159`.
- Read `/tmp/rosharan-audit-completion/reviews/guides-fix1.diff`, the exact committed product diff, owner report `docs/superpowers/progress/2026-10-21-guides-fix1.md`, and the changed regression cases. Reviewed product source is unchanged from the fix object.
- Live Orca Run `run_ed3d150be0e2`, Task `task_bdb835f62370`, Dispatch `ctx_9536726d2ed6`; reviewer terminal `term_70e97926-c2b3-469a-93fd-52713eb6677b`, coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231`.
- Ownership: this report only. No product edits, nested workers, dependency installation, real credentials, external network, user database, server, push or issue changes.

## Exact verdicts and failure triggers

| Finding | Verdict | Source and independent evidence | Failure trigger checked |
| --- | --- | --- | --- |
| **G1 — stale verification / operation continuation** | **ADDRESSED** | `GuideEditor.tsx:36–52,76–103,130–133,143–195`: identity and form-operation generations fence dispatch and all success/error/finally effects after both fetch and JSON parsing; reset cancels captured form work; logout/account mismatch are terminal; unmount invalidates generations and removes listeners. Independent held-JSON probes for save and preview emitted **zero** content requests after newer B verification, retained the account-change lock/reset, and left no stored A draft. A stale JSON rejection did not replace a newer ready identity. | A submits/previews; its identity fetch resolves but JSON is held; newer B is verified and clears A; release A JSON. Baseline emitted **one** content request in each case; fix emitted zero. Late save/preview body parsing after reset likewise must not navigate, expire the current identity, render old preview, clear the new draft, or replace errors/loading. |
| **G2 — obsolete autosave after return to baseline** | **ADDRESSED** | `GuideEditor.tsx:29–30,63–72,135,214` and `guide-drafts.ts:21–25`: comparison uses field values and ordered tags; clean persistence removes this guide's obsolete entry only after initialization and with no pending recovery. Independent direct-revert/reload and recovered-revert probes removed the entry; repeated verification preserved an offered unrecovered draft. | Edit title, allow autosave, restore all published fields, reload. Baseline retained `Transient title`; fix removed the entry and offered no recovery. Mount with an existing draft and verify repeatedly before choosing recovery: that offered entry must survive. Recovering and then reverting title/content to the publication must also clear it despite different field insertion order. |
| **G3 — first success after initial 401** | **ADDRESSED** | `GuideEditor.tsx:94–103`: recovery initialization lives in every successful current verifier, guarded by `draftCheckedRef`, before ready state. Independent initial-401 → same-account **focus** success passed both with and without a draft; later session revalidation did not reread a replacement stored draft or overwrite ongoing edits. Owner regression cases additionally cover login-event initiation and superseded mount verification. | First mounted verification returns 401; same-account focus revalidation succeeds without reload. Baseline stayed locked without a draft and offered zero recovery buttons with a draft. Fix unlocked or offered recovery as appropriate; later successful verification preserved current work. |

No scoped finding remains NOT ADDRESSED. Owner tests cover create and edit plus response-fetch delays; independent probes concentrate on edit mode and the additional JSON-parsing continuation boundary rather than repeating those suites.

## Independent focused Chromium probes

A temporary Node/esbuild harness bundles the exact real React editor with `createRoot`, uses root `BASE_URL`, and ignores CSS. It uses existing React/esbuild/Playwright dependencies from `../audit2-guides/node_modules`; it does not install or link dependencies into this worktree. Owner is synthetic `123/55523`, immutable guide slug is `stable`, published revision is `3`, and the seeded recovery revision is `2`.

All document/script requests to `http://guide-rereview.invalid` are fulfilled by Playwright or aborted; `window.fetch` is replaced by an in-browser deterministic response boundary. Each synthetic response captures identity at call time and can hold or reject its fetch or JSON promise independently. The harness exercises actual DOM, storage, navigation and mounted/unmounted React callbacks; these are client continuation probes, not proof of HTTP transport, server authorization, database mutation or rollback. No Astro server or actual network is used.

Temporary evidence, available to the coordinator:

- `/tmp/rosharan-audit-completion/reviews/guides-rereview-1-probe.mjs`
- `/tmp/rosharan-audit-completion/reviews/guides-rereview-1-probe.log`
- `/tmp/rosharan-audit-completion/reviews/guides-rereview-1-baseline.log`

Commands from this worktree:

```sh
node /tmp/rosharan-audit-completion/reviews/guides-rereview-1-probe.mjs --baseline --primary-red
node /tmp/rosharan-audit-completion/reviews/guides-rereview-1-probe.mjs
```

The baseline is loaded directly from `git show e7c25d65f317f6802ec3710a175a01cbf21ced29:src/components/GuideEditor.tsx` into the in-memory bundle; no product source is swapped or edited. Final baseline result: **0 pass, 5 fail**, all expected product assertions: stale save/preview each sent one request, reverted autosave remained, same-account focus success left the clean editor disabled, and stored recovery was absent. An earlier baseline save probe navigated on its synthetic success response before the no-write assertion; its synthetic save status was changed to 409 so the final run reports the unintended request directly. The no-draft reauthentication assertion was also made immediate rather than waiting for an intentionally disabled input.

Final fixed-source output:

```text
PASS G1 JSON-held A verifier blocks save after B
PASS G1 JSON-held A verifier blocks preview after B
PASS G1 obsolete verifier JSON rejection cannot replace ready state
PASS G1 save JSON-held 200 cannot affect reset/new draft
PASS G1 save JSON-held 401 cannot affect reset/new draft
PASS G1 preview JSON-held 200 cannot affect reset/new draft
PASS G1 preview JSON-held 401 cannot affect reset/new draft
PASS G2 baseline revert clears autosave and reload does not offer recovery
PASS G2 offered recovery survives verification; recovered baseline clears
PASS G3 initial401 then focus initializes once draft=false
PASS G3 initial401 then focus initializes once draft=true
PASS G1 unmount fences late save JSON and removes session listeners
{"baseline":false,"passed":12,"failed":0}
```

Every fixed-source scenario also asserted zero browser page errors. The unmount case preserved the pre-unmount draft, suppressed late-save navigation, and observed no additional identity fetch calls after subsequent session/focus events. Source review confirms the BroadcastChannel is closed along with listener removal. No new callback stale effect or listener/channel leak was found.

## Preserved contracts and limits

- Already-sent saves retain a visible uncertain-outcome notice when invalidated. Independent reset cases held JSON for both 200 and 401 save responses, started a new draft, then released the obsolete response: no navigation, identity expiry, storage clearing or old error occurred, and the uncertainty notice remained. The request may already have committed; generation fencing and ignoring its response do not abort or roll back that mutation.
- Both fetch and JSON failure paths check current generations before changing UI. Preview generation additionally prevents an obsolete preview's finally handler from clearing a newer preview's loading state; the owner has a focused real-HTTP-boundary regression for that schedule. Form reset invalidates operations while permitting the current identity verifier to unlock the clean form.
- Scoped diff changes only the editor, the field-equality helper, tests and reports. Server CAS, immutable identity, publication attribution and auth/body/audit code are unchanged. Save payload still uses the original slug and captured expected revision; recovery still restores the stored revision. No server-side validation/CAS/attribution regression is indicated by this diff, and no database claim is inferred from synthetic responses.
- The owner's **23 targeted tests and TypeScript pass** are reviewed owner evidence, not relabeled independent runs. No whole-suite, PostgreSQL, TypeScript, build, sanitizer or composed-application rerun was warranted by the scoped change. Final review verification also checks report whitespace and that only this report is committed.
- A cookie/account change with no observable session/focus signal after verification cannot be bound by client generations alone; an already-sent mutation remains uncertain. These stated limits are preserved rather than treated as newly fixed server contracts. Final root/subpath/CSP, integrated session/logout without a mounted editor, schema and publication acceptance remain coordinator responsibilities.
