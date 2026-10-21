# Independent final product/UI integration review — 2026-10-21

**Verdict: CHANGES_REQUIRED.** Three P2 product findings are listed below. W1–W4 are **ADDRESSED** in the explicitly reviewed immutable fix; the new archive continuation is a separate remaining seam. This is a source/product verdict, not release approval or whole-issue acceptance.

## Immutable source and ownership

- Initial candidate: `334906cfd2e86e707dd12a599f3a2385fa13b86f`, aggregate against accepted upstream `02059f1ef2859082b79ceaa3f096c68d7f846bda`; package `/tmp/rosharan-audit-completion/reviews/final-candidate-334906c.diff`.
- Final W1–W4 usable aggregate supplied by integrator: **`c272c6ca268eb94da72a924e1e7f96bd24b2601a`**. Reviewed owned test `1d072bd07dc294bca026c3804f019d58a8a16db7`, product `46ae266c5883362f2a54949071d8fea9f45cddc7`, and report `51d24ed6b7f6cb28aafee9009feacf9e83b3b166`; integration adoption has no other product delta from the initial candidate. This is the final functional source reviewed here.
- Also inspected the complete production delta through **`45d51fbe3b51faaadd9c1178dbdee36a4b6ee360`**: only War and Dashboard page-title h2→h1, including War's emoji removal. These two routes' heading correction is acknowledged below; later fixes remain outside this verdict.
- Read frozen acceptance criteria for all 22 issues, completion plan, source mapping/integration report, and relevant independent review collection `291527b0281a858ac8a2fcf3671ebd3f10ca4453`, including original W1–W4 review `9913e6b372209ae8a769e3c649a39e85063fa0d7`, session/editor/dashboard/import/mobile re-reviews and native accessibility report. Consulted the AGENTS-required Astro components/framework/styling guides.
- Live Run `run_ed3d150be0e2`, Task `task_6fa644cc5444`, Dispatch `ctx_d6e6889407b6`, worker `term_936c2edc-e342-4eee-90b8-da7abd6536dc`. Only this report is changed. No product edits, nested agents, user environment/keys, existing DB, Torn/payment/alert activity, push, issues, deploy, build, image, full suite or dev server.
- Coordinator explicitly requested this CHANGES_REQUIRED delivery before the one combined final fix wave finishes. Backend B1 (stale payout acceptance lacks locked report identity/revision) and B2 (worker startup role validation) are independently owned findings, not duplicated here. Their PayoutPanel/parent changes require the later scoped review.

## F1 — P2: a late archive acknowledgment marks another account's report archived

**Locations at c272c6c:** `src/components/WarReport.tsx:692–701`, especially the captured-ID check at 694 and updater at 695–696; `src/components/war/ReportHistory.tsx:125–148`, especially the awaited JSON and eventual `onArchived(entry.id)` call. Payout lock consumes the corrupted flag at `WarReport.tsx:686–690`.

**Exact trigger:**

1. Verified user 12345/faction 55523 opens current saved report A.
2. Choose Archive, then Confirm archive; hold the successful PATCH `/api/war/reports/id/A` response's JSON continuation.
3. Sign in as user 67890 in the same faction. W1 correctly resets the account-bound parent state and remounts history.
4. Open current saved report B under the new account, then release A's old response.

**Observed actual-component behavior:** before release, `Report ID B · Revision 1`, `payoutRequiresReload=false`; afterward, `Report ID B · Revision 1 · Archived, read-only`, `payoutRequiresReload=true`. B was never archived. The old history instance calls the captured parent callback after unmount; the callback compares A's captured ID, then stamps whatever report object is current. Report B's payout actions are incorrectly locked until authoritative reload. This does not assert any PostgreSQL mutation of B or authorization bypass.

Independent executable probe: `/tmp/rosharan-final-product-ctx_d6e6889407b6/independent-archive.test.ts`; output `independent-archive.log`. From that directory, `node --import tsx --test independent-archive.test.ts` exits **1**, expected assertion `true !== false` for B's false archive lock. It executes the real parent, history, summary and payout handlers with held synthetic HTTP JSON and modeled keyed effect cleanup. The fixture's A/B identifiers are synthetic; no backend is used. The archive completion needs current report/account ownership, including inside the state updater, and obsolete history continuations must not publish into another account's view.

## F2 — P2: library Edit controls still depend on removed browser identity flags

**Locations:** `src/pages/index.astro:21–29`; `src/components/GuideLibraryCard.astro:21`; `src/components/GuideControls.tsx:3–5`; `src/lib/client-session.ts:7–11,21–24`.

**Exact trigger:** use a valid editor session with `can_edit_guides=true` and cleared/absent localStorage, then open the guide library. Shared session startup intentionally removes `rosharan_can_edit_guides`. Every card Edit link starts `hidden`; the library script reveals it only when that removed flag equals `true`, and listens only for retired `rosharan_auth_success`. The verified GuideControls component renders Add New Guide but never synchronizes the card Edit links. Subsequent verified login/permission notifications cannot restore them. With browser storage blocked, the same inline script additionally throws an uncaught `SecurityError` at its initial `getItem`.

**Observed behavior and limits:** the intended library editing affordance remains absent for verified editors, including cookie-valid/blocked-storage users, contrary to the shared verified-session workflow. Detail-page Edit still works; this is not a claim that all editing is impossible or that the server grants unauthorized access. A leftover forged legacy flag can affect visibility only; server authorization remains authoritative.

Independent probe `/tmp/rosharan-final-product-ctx_d6e6889407b6/independent-library.mjs` executes the exact inline source in a VM: absent legacy flag/current session event produces **0** link-unhide calls, the only registered event is `rosharan_auth_success`, and denied storage throws `SecurityError`. It exits **0** because it asserts those observed defects. This is exact-script/DOM-boundary evidence plus source tracing, not an actual production-session browser pass. Use the verified capability for card controls and remove the obsolete storage/event path; ensure revocation hides controls as well as granting them.

## F3 — P2: core routes omit their top-level page heading

**Locations at c272c6c:** `src/pages/index.astro:15`, `src/pages/roster.astro:15`, `src/pages/admin.astro:21`, `src/pages/war.astro:9`, `src/components/dashboard/Dashboard.tsx:49`; shared `src/layouts/BaseLayout.astro:66` supplies main but no h1.

**Trigger/behavior:** open Guides, Roster, Admin (with leadership authority), War or Dashboard and navigate by level-one heading. Their page titles are h2 and there is no h1 in these composed routes. This defeats the agreed page-title/heading contract for core destinations. Guides detail, guide editor, Login and Accolades already supply h1 and are not included.

The integrator independently observed **h1 count 0 on actual production /war**, stopping its root browser run; that is integrator-attributed evidence, not my browser run. Source inspection independently confirms the full five-route scope. Prior isolated shell/component accessibility fixtures supplied their own h1, so those passing checks do not clear the actual routes.

**Partial correction explicitly inspected:** `45d51fb` promotes War and Dashboard titles to h1. Guides/Roster/Admin remain unresolved at that inspected hash. Dashboard's existing `.dashboard-heading h2` font-size selector also needs the corresponding h1 adapter to preserve presentation; integrator acknowledged that narrow follow-up. No visual redesign is requested. Final rendered root/subpath route coverage remains with integration after the combined fixes.

## W1–W4 scoped dispositions

| Finding | Disposition | Explicitly inspected behavior/evidence |
| --- | --- | --- |
| W1: permission recovery relabels an old report | **ADDRESSED** | Verified user+faction identity, original `reportOwner`, matching metadata and mount/request/generation checks prevent reattaching old data. Store subscription handles a verified account switch without a DOM login event. Different user, different faction, combined switch and held report JSON are covered. Exact-origin payout caches retain pending/uncertain/monotonic state across outages and account round trips; they are not reset into unlocked state. |
| W2: held import source POST after unmount | **ADDRESSED** | Import start checks mount, current operation and current verified identity after resolving source and before POST, then fences JSON/effects. Scoped cancel/retry, source JSON under a switched parent, unmount, duplicate clicks and an old handler retry after an unacknowledged write are covered. Already-sent work is not represented as rolled back. |
| W3: current payout ACK contaminates historical revision | **ADDRESSED** | ACK still updates its original current cache, but excludes visible historical state. Tests cover history already displayed and history JSON waiting when the ACK arrives, followed by current-report reconciliation. |
| W4: fetched-only outcome diverges from live Accolades | **ADDRESSED** | Import source lookup retains loaded outcome/report/token/snapshot ID and explicitly instructs Load Report if refreshed context differs. Authoritative same-range Load replaces outcome and live Accolades snapshot together; Save As sends the new outcome and trusted token. This is the coordinator-approved accepted approach. |

I read the complete W1–W4 product diff, focused race fixtures, helper boundaries and owner report rather than relying on the owner pass count. An immutable scratch composition extracted initial334906c and overlaid only committed owned product/tests from46ae266. SHA-256 checks matched aggregatec272c6c exactly for both production files: WarReport `94d43ee19b81762a79fb2c98d646fdfe5299e0919d340d120b09b908f0c2ce9a`; ImportJobsPanel `3ccfc22bb93f80ffcbd516aae23deda953632beaf4da8640d77f386151ee42cd`.

Executed `node --import tsx --test tests/war-ui/races.test.ts`: **22 passed, 0 failed, 0 skipped**, exit0, retained `fixed-races.log`. Then executed four selected original-trigger tests against a separate exact334906c source archive using the same fixed test/harness: **0 passed, 4 failed**, all expected behavioral assertions: old report retained after recovery; historical unpaid payout rewritten paid; fetched-only outcome changed without snapshot; unmounted import emitted one POST. Output `baseline-exact.log` retains these genuine negative controls. Two earlier partial-overlay/setup attempts were discarded: wrong scratch git cwd caused missing baseline files, and mixed old parent/new import props did not faithfully exercise W4. Only the full exact-source baseline is used for the four-trigger claim.

These are real component-body/handler tests with controlled HTTP/session observer input and modeled React hooks/keyed cleanup, not a real browser, cookie, BroadcastChannel transport or PostgreSQL proof. The owner's 112-test/composed Astro check results remain owner-attributed; no full suite or check was repeated here.

## Other reviewed seams and guide CSS adapter

Selected production seams from the aggregate, rather than rereading fixture bulk:

- Login/return/429/credential copy/profile/logout: safe local return validation, retained destination on failed login, explicit rate-limit response, encrypted-server credential/HttpOnly signing copy, least-selection guidance, verified profile, logout retry and current-operation navigation guards remain present. Prior session race re-review is carried forward. F2 identifies the remaining library consumer outside that migration.
- Navigation/mobile: shared skip/main/focus styles, named navigation/current-page state, semantic theme/contrast tokens, 44px primary controls, content/dock shared safe-area clearance, wrapping/reflow and short-viewport dock behavior remain in source. F3 identifies actual page heading composition gaps. No new visual preference finding is asserted.
- Roster: validator covers required status description/last-action relative and member shape, independent faction store retains last good data and actionable errors, filters remain independent. Permission notification re-review was carried forward without rerunning it.
- Guides: authoritative identity checks, terminal account-change reset, draft recovery/autosave cleanup, current-generation preview/save, shared sanitizer and CAS/immutable slug policy remain present. Prior G1–G3 re-review is carried forward; F2 concerns library entry controls, not that cleared editor work.
- Dashboard: loading/fresh/zero/stale/permission/reconnect/unavailable source distinctions, bounded stale age and session-switch clearing are present. Prior non-JSON denial correction is carried forward; no invented live chain KPI is claimed.
- War/history/jobs/raw purge/payout: trusted source/outcome/snapshot, explicit save conflict/revision actions, bounded history/raw pages and source-labelled cache, partial stage progress/reconnect/retry/cancellation, typed preview-bound purge and accepted/unknown/pending payout barriers were traced. F1 is a concrete remaining archive-to-parent continuation gap; known B1/B2 are intentionally not repeated.

Guide CSS adapter334906c was verified independently in actual headless Chromium without a server/network: `independent-css.mjs` loads the exact `src/styles/guide-content.css`, renders a table with a separate thead and four tbody rows, and asserts backgrounds **transparent / rgba(255,255,255,0.03) / transparent / rgba(255,255,255,0.03)**. Exit0. The corrected `.prose-guide tr:nth-child(even) td` therefore applies the intended alternating row-cell treatment. The integrator's actual upstream Astro7.4 root-build pass is attributed to integration, not rerun here.

Scratch probes, exact archives and logs are retained under `/tmp/rosharan-final-product-ctx_d6e6889407b6/`; existing installed dependencies were borrowed read-only through scratch symlinks. No dependencies were installed in this review worktree and no local product source was swapped.

## Evidence limits and handoff

Actual production synthetic-browser plus real disposable DML PostgreSQL root/subpath integration is integrator-owned and was underway at review. Its then-current root run reached backend/report/payout checkpoints but stopped on the actual War h1 failure; partial success is not a full production-browser pass. Owner-isolated HTTP/component tests above are distinguished from that work. Remote CI, image/release inputs and backend gates have separate reviewers and were not awaited for this source verdict.

**Issue31 manual native VoiceOver criterion remains BLOCKED / UNVERIFIED evidence.** The prior native provider exposed no owned browser window, so no actual VoiceOver launch/navigation/rotor/speech was observed. Prior keyboard/browser accessibility-tree checks at1280/320/390 are useful but do not satisfy that manual criterion. The asynchronous user QA question remains pending. This is an acceptance-evidence limit, not an invented code defect or a fake pass. Physical mobile devices, safe-area hardware and real mobile keyboards also remain untested here; source CSS and desktop browser viewport checks cannot establish them.

Complete findings were sent promptly to the coordinator and directly to final fix Dispatch `ctx_4e686b196063` (archive probe, library probe and exact locations). The coordinator accepted F1 into the same final wave, assigned root library/heading to that worker, and other route-heading adapters to the integrator. Required next step is the single scoped review of combined backend/product corrections and final actual route/browser evidence; **this report does not clear those future changes or close any issue**.
