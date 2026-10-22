# Final whole-branch review — armored command archive

Date: 2026-10-22. Review execution: **SUCCEEDED**. Reviewer made no product, index, HEAD, or branch changes and dispatched no helpers.

Reviewed base `ab9072d9b6560224ee044debf27b49c1dc7fe08a` through exact HEAD `6ecd14f33146bae41324a2ee0cfef4e49fafaef5` (58 changed files, 2,078 insertions / 169 deletions). The approved `docs/superpowers/specs/2026-10-22-armored-command-archive-design.md` and `docs/superpowers/plans/2026-10-22-armored-command-archive.md` are binding. Applied the supplied `requesting-code-review/code-reviewer.md`, including reasonable-user expectations and actual-severity grading.

## Strengths

- **The integration preserves the existing behavior boundary.** All production changes in the range are styles, shared UI markup, guidance, icons, and the new effects subsystem. `WarReport.tsx`, `ImportJobsPanel.tsx`, and `ReportHistory.tsx` retain their request builders, handlers, UTC range logic, revision/conflict barriers, import cancellation/retry controls, provenance, raw/snapshot distinctions, and row-local destructive confirmations. AuthGate changes only its form classes (`src/components/AuthGate.tsx:39`); no backend, dependency, schema, secret, auth policy or CSP policy changed.
- **The visual contract is explicit and composable.** Palette, muted text, control border, focus and decorative seam have separate roles (`src/styles/global.css:69`). Components-layer panel primitives expose opt-in 16/24px insets without padding scroll wrappers or defeating caller utilities (`src/styles/global.css:116`). Operational headings use sans-serif while page identity retains Cinzel. The war workflow has three peer h2 stages, retained range guidance, meaningful idle import copy and an empty live region without an empty bordered box (`src/components/WarReport.tsx:738`, `:860`, `:879`; `src/components/war/ImportJobsPanel.tsx:251`; `src/components/war/ReportHistory.tsx:28`, `:227`).
- **Consent and persistence are independent of identity.** The server snapshot is unknown/still, and browser resources are acquired only after mount (`src/components/effects/EffectsExperience.tsx:7`, `:21`, `:25`). Parsing accepts exactly on/off, keys normalize root/subpath installations, exceptions leave a usable current-document choice, and external changes never echo-write (`src/lib/effects-preference.ts:5`, `:30`, `:38`, `:48`). Independently inspected `src/lib/client-session.ts:8`, `:19`, `:25`: login/logout/session changes remove only legacy credential/draft keys and do not remove the new preference. The effects storage listener ignores the session notification key and other installation keys.
- **Native modal behavior is carefully integrated.** The approved copy, off-first focus, Escape/close decisions, keyboard containment, useful focus restoration, cross-tab obsolete-prompt dismissal and queued-close/reopen guard are present (`src/components/effects/EffectsExperience.tsx:57`, `:81`, `:94`). The narrow/enlarged fix uses internal scrolling and breakable action content rather than hiding document overflow (`src/styles/effects.css:19`). Actual login and authenticated shells mount the same island once (`src/pages/login.astro:18`; `src/layouts/BaseLayout.astro:61`).
- **The renderer owns bounded resources and contains failure.** The 32/12 ambient budget, 12 oldest-replaced transient budget, <=24 drawing FPS and <=1.5 pixel ratio are explicit (`src/components/effects/atmosphere.ts:39`, `:42`, `:53`, `:91`). Off/hidden/reduced-motion teardown releases canvas/listener/RAF ownership; synchronization resets elapsed time to avoid catch-up (`:25`, `:79`). Startup, drawing, resizing, context loss and synchronization failures converge on cleanup plus the error signal. Component failure suppresses motion and the sight while retaining the saved switch state (`src/components/effects/EffectsExperience.tsx:22`, `:71`). The prior synchronization leak is fixed in current code; coordinate-based lifecycle assertions also close the prior weak eviction/resume tests (`tests/effects/atmosphere.test.ts:63`, `:77`, `:100`).
- **Layering and legacy regression checks are meaningful.** Small local shell CSS raises real content above z0 decoration without trapping it in a header context (`src/styles/app-shell.css:2`, `:25`). Tests temporarily make the canvas hit-testable to establish paint order rather than relying only on pointer-events:none (`tests/command-archive/integration-browser.mjs:130`). Legacy suites explicitly choose off or dismiss the real modal when storage is blocked; their original session/payout/error assertions remain. Dedicated continuity tests stay unseeded (`tests/command-archive/integration-browser.mjs:79`). Production CSP tests retain arbitrary inline-script/handler rejection and check both actual shells plus installation-prefixed cursor fetches (`tests/csp/browser.mjs:49`, `:72`, `:82`).

## Issues

### Critical — must fix

None found.

### Important — should fix

None found.

### Minor — nonblocking

**M1 — Base-layer cursor rules miss the actual DaisyUI command-button behavior.**

- **References:** `src/styles/effects.css:46`–`:55`; actual consumer `src/components/war/ImportJobsPanel.tsx:273`–`:279`; current synthetic assertions `tests/effects/browser.mjs:48`–`:55` and plain-button fixture `tests/effects/fixture/src/pages/index.astro:13`. The installed DaisyUI button utility supplies `cursor:pointer` and disabled `pointer-events:none` at higher cascade precedence.
- **Trigger:** saved/explicit on, fine pointer plus hover, forced colors off, in the actual war shell. Enabled `.btn` command buttons use the hand cursor instead of the sight. When such a button becomes disabled, hit testing skips it and its parent inherits the targeting sight, rather than presenting the requested native disabled cursor.
- **Independent evidence:** focused Chromium probe at exact HEAD against the isolated actual `/war` shell. Fetch Data and Load Report both resolved `cursor:pointer`; Fetch Data with its disabled attribute set resolved `pointer-events:none`, and `elementFromPoint` at its center returned the action-group DIV with the targeting-cursor URL. Setting the actual button's disabled attribute was a presentation-only DOM probe of the same state selected by its existing disabled expression, not a product-file change. The settled disabled text/background were readable `rgb(170,184,197)` / `rgb(36,50,64)`. Evidence is retained at `/tmp/command-archive-final-actual-cursor-probe.json` and summarized below.
- **Impact and severity:** inconsistent opt-in cursor presentation and a small explicit native-disabled-cursor/spec gap. Disabled semantics, visible disabled styling and action guards remain intact; no accidental activation, blocked workflow or data risk was observed. Therefore **Minor**, not a merge blocker.
- **Fix:** reconcile ordinary auto/pointer command cursors and native disabled cursors with the actual component utility layer while preserving text/resize/drag/dialog/forced-color semantics. For genuinely disabled native buttons, a hit-testable native cursor can be provided without enabling the action; do not remove barriers on aria-disabled links/buttons unless their activation semantics remain protected. Add an actual-shell test of the cursor at the hit target, not only computed style on a plain fixture button.

Successful focused observation:

| Actual element/state | Computed cursor | Pointer events | Center hit target cursor |
| --- | --- | --- | --- |
| Fetch Data, enabled | pointer | auto | pointer |
| Load Report, enabled | pointer | auto | pointer |
| Fetch Data, disabled | pointer | none | targeting SVG, 16 16, auto (parent DIV) |

**M2 — The post-200%-text switch-reachability claim exceeds its automated assertion.**

- **Reference:** `tests/command-archive/integration-browser.mjs:154`–`:156`.
- **Trigger/impact:** a future enlarged-text layout could cover or clip the persistent switch while retaining `scrollWidth <= innerWidth`. The current assertion would pass; its earlier normal-size hit test does not prove the enlarged state remains operable. This is a coverage gap, not an observed current product defect. The separate enlarged native-dialog test remains meaningful and does operate/dismiss its off action.
- **Fix:** after enlargement, focus/scroll the persistent switch into view, verify a useful hit target or keyboard focus, operate it, and assert the preference/eligibility changes. The coordinator's corrected, hydrated current-reachability probe passed at 320×740 and 320×256 with 200% text and reduced motion: the whole 86.8px switch was visible, keyboard-focused, hit-testable, outlined, and persisted on after Enter. I inspected both result rows in `/tmp/command-archive-root-switch-qa-hydrated.log`; this establishes today's behavior without adding a durable regression assertion at this HEAD.

**Historical diagnostics — informational, no new finding:** the supplied final check records 24 existing hints, and production builds retain documented optional-icon/Shiki/CSP-style diagnostics. They are already tracked baseline noise; there is no new check error/warning or failing build attributable to this range. I do not recommend unrelated cleanup as a merge gate.

## Plan alignment and boundary assessment

| Required behavior | Assessment and source basis |
| --- | --- |
| SSR stillness/native cursor and no unapproved flash | Satisfied by server snapshot, false initial eligibility, closed SSR dialog and motion-only canvas subtree; JS-disabled browser assertion is present (`EffectsExperience.tsx:7`, `:14`, `:112`; `tests/effects/browser.mjs:156`). |
| Storage parsing, failed reads/writes, one-document choice, cross-tab valid/invalid/clear | Implementation matches the state table; idempotent initialization plus local choice prevents exception-driven prompt loops. Cross-tab key/null handling and close-event guard are explicit. Preference and browser tests exercise the relevant failures/transitions. |
| Reduced motion, pointer/forced-color media, visibility, failure and teardown | Choice is distinct from eligibility; reduced motion allows the static sight; coarse/forced-color environments fall back; lifecycle cleanup/no-catch-up are directly implemented and tested. Actual component-button cursor cascade has Minor M1. |
| Native dialog, layering, keyboard, reflow | Native top-layer dialog, off focus, keyboard handling and restoration inspected; internal scroll/reflow fix fits the approved intent. Actual-shell layers and enlarged-dialog evidence support it. Persistent enlarged-switch automation has Minor M2. |
| Readability, spacing, content area, labels and tables | Shared tokens/primitives and relevant caller changes match the plan. Roster labels remain associated with existing IDs/handlers; table sort semantics and focusable scroll wrappers are retained. History/loaded-panel geometry coverage was added, closing the earlier Task2 coverage limitation. |
| Root/subpath, local assets, strict CSP | Default BASE_URL flows into one shared controller; normalized keys isolate deployments. Vite imports an external local SVG with native fallback and centered hotspot. Source and recorded production tests cover root and both subpath spellings without a policy relaxation. |
| Auth/import/report/payout preservation | No changed backend, request, business-state or permission contracts in the range; independently checked session cleanup interoperability. Existing actual-parent and disposable-production regression assertions remain meaningful. No migration/dependency change is required. |

The Task4 responsive-dialog fix is a justified implementation correction, not an unapproved design change. Existing descriptive labels/domain names remain; the new no-job copy correctly avoids claiming the cache is empty. No significant plan deviation or defective plan requirement was found.

## Review method and evidence

Reviewed production hunks and changed test/harness files in bounded passes using the exact Git range, then current numbered source where boundary context mattered. Read the approved spec/plan, task reports/reviews (including Task3 fix re-review), and progress ledger; used their results as recorded evidence rather than adopting their verdicts. Independently inspected session cleanup, actual shell stacking context, component utility cursor interaction, and test initialization boundaries. Consulted the repository-linked Astro [components](https://docs.astro.build/en/basics/astro-components/), [framework components](https://docs.astro.build/en/guides/framework-components/) and [styling](https://docs.astro.build/en/guides/styling/) guides.

- **Fresh reviewer checks:** exact HEAD confirmed; `git diff --check ab9072d..6ecd14f` produced no errors; product checkout status remained clean. The successful focused actual-shell cursor probe above completed with exit0, with external traffic blocked and synthetic API responses only. All reviewer-owned browsers/background servers closed in `finally` through the existing isolated-server helper (`astro dev --background` / `astro dev stop`). No full suite/build was duplicated.
- **Probe limitations disclosed:** preliminary dynamic `.btn` markup in the effects-only fixture lacked generated DaisyUI class CSS, so it was discarded as evidence of actual component precedence. An initial actual-shell attempt timed out waiting for an ancillary profile Leave control in its minimal stub; its `finally` closed resources, and the final probe omitted that unrelated target and completed. Neither diagnostic is described as a product regression. A later mobile-fixture lock at port52700/PID82130 belonged to the coordinator and was left untouched.
- **Recorded broad results, not reviewer reruns:** root final verification supplied by the coordinator is 944 pass / 94 skip / 0 fail, check 0 errors / 0 warnings / 24 baseline hints, root build green. Task4 records serial root/subpath shell/mobile/theme/payout checks (16 each), both original war workflows, 16 war geometry scenarios, both effects browser runs, six production CSP configurations, three-base encrypted-session coverage, and root/subpath disposable-production smoke/combined checks. Inspected the final unit log summary, CSP six-result log, selected layer JSON and assertion code; no broad result was inferred from a skip.
- **Representative visuals personally inspected:** `/tmp/command-archive-root-qa/consent-320x256-200-reduced.png`, `/tmp/command-archive-integration-evidence/root-war-1440-on.png`, `/tmp/command-archive-integration-evidence/root-war-320-on.png`, and `/tmp/command-archive-integration-evidence/production/subpath-admin-320-on.png`. These show readable structured content, mobile wrapping, persistent switch, dock separation and a reachable focused off action in the deliberately tiny enlarged dialog. The viewport-sized dock appears partway through a full-page mobile capture because it is fixed; source/scroll-clearance assertions support access to content behind it while scrolling. Static captures cannot prove the OS cursor or particle motion.
- **Contrast/geometry evidence boundaries:** theme tests compute actual composited sample colors and standard insets; production metrics primarily establish document overflow/landmarks/screenshots, not every panel's exact inset. Some snapshots capture disabled-color transitions; the successful settled probe independently confirmed readable disabled command colors. No claim of complete raster-pixel or every-state production contrast auditing is made.

## Recommendations

Route M1 to the effects/integration owner when polishing cursor behavior; retain native action barriers and verify the actual hit target at effects on/off. Add the focused M2 regression assertion when that test next changes. Keep the existing baseline diagnostic record rather than broadening this UI branch into unrelated maintenance. The coordinator has elected to route both minors to one final fix worker followed by one scoped re-review; that follow-up does not change this verdict on the exact reviewed HEAD.

## Declined to judge

Every behavior considered but set aside is listed here; these are validation/scope limits, not silently waived product defects:

- Whether the user's currently running Docker application serves this exact branch — this review targets committed code and isolated fixtures, and deployment/launch provenance belongs to the coordinator's final handoff.
- A new exhaustive security/backend correctness audit of unchanged auth, import, report and payout internals — no such code changed; this review judged changed boundaries, session-storage interoperability, retained handlers/contracts and relevant existing regression evidence.
- Physical screen-reader announcements, real-device safe areas/virtual keyboards, OS-rendered cursor rasterization, and Firefox/WebKit-specific native-dialog behavior — available execution evidence is Chromium plus source/recorded screenshots, not physical assistive-technology/device testing.
- Real GPU/driver-loss recovery and measured responsiveness on every low-power device — synthetic failure tests establish error containment/resource ownership and source enforces budgets; no hardware-fault or performance lab measurements exist here.
- Exact contrast and exact panel geometry for every dynamically supplied guide/report/status state in production — source roles, computed sample checks, targeted actual-parent geometry and representative production visuals were judged; the evidence does not enumerate every content/state combination.
- Remediation of pre-existing 24 typecheck hints, optional-icon/build diagnostics and the previously intermittent security-child deadline — unchanged baseline concerns are documented, and the supplied final full run has zero failures; they are outside this UI review's corrective scope.
- Main-checkout conflict/merge state — a separately owned coordinator gate, not a fact established by this reviewer. The completed current 200%-text persistent-switch probe was assessed from its supplied log above; M2's test-coverage merits remain independently judged.

## Assessment

**Ready to merge? Yes — with the two nonblocking Minor findings recorded above.**

The implementation substantially fulfills the approved design and preserves the operational contracts, with credible actual-shell/root/subpath/CSP/session coverage and sound failure/resource handling. The demonstrated remaining cursor presentation mismatch and enlarged-switch assertion gap do not prevent safe use of authentication, imports, reports or payouts; no Critical or Important finding remains in this reviewed range.

**Execution outcome: succeeded.** The requested read-only whole-branch review and durable report are complete. The coordinator owns disposition of minors, any final targeted fixes and the authorized local-main merge; this reviewer did not merge or publish anything.
