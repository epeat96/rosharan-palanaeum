# Armored command archive — implementation evidence

Date: 2026-10-22. User approved design and execution with supervised parallel Orca worktrees and coordinated local merging. No push or publication was requested or performed.

## Delivered work

| Workstream | Result | Review and evidence |
| --- | --- | --- |
| Shared theme | Carbon/gunmetal/armor surfaces, parchment text, brass identity, cyan focus; 16px/24px opt-in panel insets and readable operational typography | `4c9095d`; independent task review accepted; 18/18 contrast assertions and rendered root/subpath checks passed |
| War workflow | Three peer stages, labelled progress, readable disabled date values, wrapping history, message-only status chrome | `e92a5da`; independent task review accepted; original import/report/payout workflow and actual-parent geometry checks passed |
| Effects | Installation-scoped persisted preference, opt-in native modal, global switch, bounded particles and local targeting cursor | `6fae098` plus `3dd5224`; independent review and failure-cleanup rereview accepted |
| Shared-page integration | One effects mount in each real shell; login, navigation, dashboard, roster, guides, admin and accolades readability/spacing; responsive consent | `f84461d` and `6ecd14f`; independent task review accepted |
| Final integration | Final cursor/interaction fixes `3dead869`; local merge recorded below | Whole-branch and scoped final reviews accepted; both final Minors closed |

Auth, API, database, import/report and payout behavior is preserved. No runtime dependencies were added and CSP was not relaxed. Effects never start before an explicit or saved on choice. Close/Escape saves off. Reduced motion suppresses decorative movement; coarse pointers and forced colors retain native cursors. Preference is local to the browser and normalized installation base.

## Verification

The pre-final-fix integration identity was `6ecd14f33146bae41324a2ee0cfef4e49fafaef5`, based on approved-plan baseline `ab9072d9b6560224ee044debf27b49c1dc7fe08a`.

- Independent root `npm test`: 1038 tests, 944 passed, 94 skipped, zero failures. Log `/tmp/command-archive-root-final-tests.log`.
- Independent root `npm run check`: 424 files, zero errors/warnings; 24 existing hints. Log `/tmp/command-archive-root-final-check.log`.
- Independent root `npm run build` and `BASE_PATH=/palanaeum npm run build`: successful. Logs `/tmp/command-archive-root-final-build-{root,subpath}.log`.
- `node tests/command-archive/run-browser.mjs`: root 16/16 and subpath 16/16 shared/mobile/theme/payout checks; original war workflow 2/2, actual geometry 8 scenarios per deployment, focused effects 2/2. Log `/tmp/command-archive-integration-evidence/browser-matrix-final-verified.log`.
- `node tests/csp/browser.mjs`: six production configurations (root, both subpath forms, report-only/enforce), actual shells with effects on, local bundled cursor retrieval, unauthorized inline rejection in enforce mode. Log `/tmp/command-archive-integration-evidence/csp-final.log`.
- Real encrypted disposable-session suite passed across root and subpath variants, blocked storage and cross-tab/reauth scenarios. Guarded disposable production smoke and actual shared-page browser suites passed at root and subpath. Logs `sessions-browser-final.log` and `production-browser-final.log` in the evidence directory. Production geometry covers document containment and screenshots; exact panel insets are measured in the focused actual-component fixtures.
- Root directly checked consent at 320×740 (100%/200% text) and 320×256 (200%), with reduced motion: contained dialog, visible focused off action, usable sign-in after dismissal. Root header switch at 320×740/256 with 200% text: Tab reachability, whole control in viewport, pointer hit, solid focus outline, Enter activation and saved on state passed. Logs `/tmp/command-archive-root-consent-qa.log` and `/tmp/command-archive-root-switch-qa-hydrated.log`.

At final product commit `3dead869e062f78032bdfe83d2266a62e6ed12f6`, root independently reran the full suite: 1038 tests, 944 passed, 94 skipped, zero failures (`/tmp/command-archive-final-fix-full-tests.log`). The scoped fix owner passed the expanded root/subpath mobile/theme/payout/integration suites (18 each), focused effects browser (1 each), effects tests (13), and typecheck (0 errors/warnings, 24 existing hints). Logs `/tmp/command-archive-final-fix-{browser,effects,check-final}.log`; final computed command-cursor and enlarged-switch JSON lives in `/tmp/command-archive-final-fix-green/`. Root and `/palanaeum` builds also passed at this exact product commit (`/tmp/command-archive-final-fix-build-{root,subpath}.log`). After merging, the full suite passed again on local `main`: 944 passed, 94 skipped, zero failures (`/tmp/command-archive-merged-tests-serial.log`). An initial merged run repeated the known eight-second adversarial stderr-child timeout while browser checks overlapped; its isolated 4/4 checks and the serial full rerun passed without changes. The merged product tree exactly matches the reviewed integration tree.

## Review findings and practical limits

All implementation workstreams received independent source/spec reviews. Effects startup or later canvas-clear failure initially leaked listeners/backing store; fixed in `3dd5224`, verified red/green and independently rereviewed. The dialog initially overflowed at 320px with 200% text; integration fixed its spacing/wrapping and checked both shells at 320×256. The final whole-branch review found no Critical/Important issues. Its two Minors (actual DaisyUI cursor precedence/disabled hit targeting and enlarged-switch test coverage) were addressed together in `3dead869`. The regression failed before the fix and passed afterward at root and subpath; actual disabled commands reject activation/focus, and explicit resize/drag/dialog cursors and media fallbacks remain covered.

An early adversarial security-event subprocess exceeded its existing eight-second deadline during concurrent CPU load; isolated checks and subsequent complete suites passed without source/deadline changes. Two initial root manual switch probes used the wrong role and then acted before hydration; the corrected probe waits for effects-ready and passed. Existing optional-icon/Shiki/CSP build diagnostics and type hints remain; no new check errors/warnings were introduced. Skipped tests require optional integration environments; the explicitly run disposable browser/database checks above are recorded separately. This is automated and visual Chromium evidence, not assistive-technology user testing or a low-power hardware performance certification.

Representative screenshots: [desktop war](armored-command-archive/desktop-war.png), [mobile war](armored-command-archive/mobile-war.png), [first-visit consent](armored-command-archive/consent.png). These synthetic-fixture screenshots show the reviewed integration before the final cursor-only fix; cursor artwork is not captured by normal screenshots. Full local evidence remains under `/tmp/command-archive-integration-evidence` and `/tmp/command-archive-root-qa` and may be removed by normal temporary-file cleanup.

## Rulings I made

1. Run the three implementation tasks in parallel despite SDD's generic serial default: the user explicitly requested parallel isolated worktrees and approved ownership prevented file conflicts. If wrong, cross-task interface mismatch would require integration rework.
2. Preserve Orca's configured agent model defaults: the version-matched orchestration guide requires omission unless the user named a model. If inadequate, escalate a concrete stuck task rather than duplicate it.
3. Start shared-page integration while the effects renderer fix was reviewed, deferring its merge/mount until acceptance: theme/war contracts were reviewed and the fix changed no public interface. Possible cost was small integration rework; acceptance gates remained unchanged.

## Integration, cleanup and local use

Merged into local `main` as **`dbb404ab4a0d63ffc9fdad81bbf1b254e09e96cb`** with ordinary merge history. No push/publication. Three clean, fully merged task worktrees and their task branches were removed through Orca. The integration worktree/branch is preserved because Orca explicitly retained its settled final-fix terminal as `user_takeover` / `user_owned`; no forced release or deletion was attempted. The run has no reclaimable terminals (12 released, 1 retained). Unrelated worktrees are untouched. All owned fixture/probe servers and browser contexts are stopped; disposable integration containers were cleaned. The original app, healthy DB and healthy import-worker containers remain running. `.env` and database data were not modified.

The actual Docker-served `/war` page was verified after refreshing the user-provided browser tab: one effects control, three numbered stages, four equal 24px panel insets, gunmetal `#171F28`, and no page overflow at 1244px. Its fresh consent modal was left open without answering for the user. A separate isolated 390px Chromium context verified actual login consent, 16px form padding, static reduced-motion sight, native disabled submit cursor, targeting cursor after entering a synthetic key locally (no submission), choice continuity after reload, and zero page errors. The first login probe incorrectly expected a targeting cursor on the correctly disabled empty-key submit button; the corrected enabled/disabled probe passed. Evidence: `/tmp/command-archive-actual-docker-war.json`, `/tmp/command-archive-actual-docker-login.png`.

Final reports: [whole branch review](armored-command-archive/whole-branch-review.md), [fix acceptance](armored-command-archive/final-fix-review.md).

Refresh `http://localhost:4321/war`. On a fresh browser choice, select Enable effects or Keep effects off. The visible Effects switch changes the choice immediately and persists it in localStorage for that installation. Source-mounted Docker development uses the merged files; no environment reset, migration, or database reset is needed for this UI change.
