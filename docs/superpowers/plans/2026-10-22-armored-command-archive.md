# Armored Command Archive Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Execution:** Completed on 2026-10-22; merged into local main as `dbb404a`. Final reviews, validation, known limits, and retained integration-workspace ownership are recorded in [the completion report](../progress/2026-10-22-armored-command-archive.md).

**Goal:** Deliver the approved Torn command-archive identity, readable shared UI and war workflow, plus opt-in particles, motion, and a targeting cursor with persistent global control.

**Architecture:** Three independent implementation workers own the shared theme, war presentation, and effects subsystem in Orca child worktrees. One integration owner combines their commits in a separate integration worktree, wires both document shells, and completes shared-page presentation. An independent reviewer checks the integrated branch before the verified result merges into `main`.

**Tech Stack:** Astro SSR, React, TypeScript, Tailwind 4/daisyUI 5, native dialog and browser storage, CSS/local SVG, bounded Canvas 2D, Node test runner and Playwright. No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-10-22-armored-command-archive-design.md`

## Global Constraints

- Torn is the primary identity. Roshar contributes heraldry and restrained traces of magic.
- Palette: carbon `#0C1015`, gunmetal `#171F28`, armor plate `#243240`, steel `#91A4B5`, field parchment `#ECE8DE`, tactical brass `#D6B16B`, Stormlight cyan `#79D8ED`.
- Content panels use 16px padding on mobile and 24px at wider widths; keep edge-to-edge wrappers separate. Preserve 44px targets, 16px inputs, safe areas, dock clearance, tabular figures, root and subpath deployment.
- Normal text contrast is at least 4.5:1; large text and necessary control/focus boundaries at least 3:1. Retune semantic status pairings when required by the new surfaces.
- First render is still with the native cursor. Effects require a saved or explicit `on` choice. The visible global switch and first-visit modal operate on the same preference.
- Storage key: `rosharan-effects:v1:<normalized-base>`; root base `/`, subpaths have no trailing slash. Values are exactly `on` and `off`; absent/invalid means unknown.
- Modal copy is exactly the approved copy in the spec; Keep effects off receives initial focus. Close/Escape persist off. Storage errors never crash or repeat a dismissed prompt in the current document.
- Renderer caps: 32 desktop / 12 mobile ambient particles, 12 transient marks, 24 FPS, pixel ratio at most 1.5. Pause on hidden documents, reduced motion, and off; clean up all owned resources.
- Native text, resize, drag, disabled, dialog, coarse-pointer, and forced-color cursors remain usable. Reduced motion permits a static sight but suppresses all decorative movement.
- Do not change auth, API/state contracts, database/schema, secrets, container data, CSP restrictions, or dependencies. Preserve all war/import/report/payout semantics.
- Consult the repository's linked Astro guides for related work. Start owned fixtures with `astro dev --background`; stop them with `astro dev stop`. Do not take over the user's server or browser session.

## Review Focus

1. Storage getters/setters can throw, and clearing storage in another tab can invalidate a preference: maintain a usable still page, correct modal state, and no repeat-prompt loop. Task 3 owns these tests.
2. Saved on plus reduced motion, forced colors, pointer changes, or tab visibility changes must not produce an ineligible cursor/animation or overwrite the saved choice. Tasks 3 and 5 own these tests.
3. Full-document login and deployment subpaths can omit the shared shell or break cursor asset URLs: both actual documents must mount once and preserve the same installation-scoped preference. Tasks 4 and 5 own these tests.
4. CSS layer changes can unexpectedly alter table wrappers, disabled fieldsets, long report names, and narrow/zoomed layouts: verify actual geometry and composited colors, not just palette tokens. Tasks 1, 2, and 5 own these tests.
5. A consent dialog can steal or strand keyboard focus, and effect-layer stacking can block interaction or cover data: verify native modal behavior, focus restoration, hit testing, and disabling during use. Tasks 3 and 5 own these tests.

## Ownership and published interfaces

| Owner | Files | Contract |
| --- | --- | --- |
| Theme worker | `src/styles/global.css`, `tests/theme/contrast.test.mjs`, `tests/theme/browser-check.mjs`, `tests/theme/fixture.html` | Preserve existing tokens; publish `.theme-panel-body`, `.theme-section-title`, and `.theme-field`. Primitives live in overridable layers. |
| War worker | `src/components/WarReport.tsx`, `src/components/war/ImportJobsPanel.tsx`, `src/components/war/ReportHistory.tsx`, war presentation tests | Consume the three published classes; preserve requests, handlers, state barriers, ARIA contracts, and full metadata. |
| Effects worker | `src/components/effects/*`, `src/lib/effects-preference.ts`, `src/styles/effects.css`, `src/assets/targeting-cursor.svg`, `tests/effects/*` | Export default `EffectsExperience({ basePath?: string })`; it renders the switch, modal, and decorative layer. Importing/mounting is the integrator's responsibility. |
| Integration owner | `src/layouts/BaseLayout.astro`, `src/pages/login.astro`, `src/styles/app-shell.css`, shared navigation/dashboard/roster/guide presentation and fixture setup | Own shell placement, layout stacking, persistent visible labels, integration tests, final merge and evidence. Never edit worker-owned files while their dispatch is active. |
| Independent reviewer | Read-only integrated branch; findings via Orca | Review spec coverage, readability, behavior, and resource cleanup; fixes return to an assigned owner. |

Theme contract details: `.theme-panel-body` is opt-in padding of 1rem below 40rem and 1.5rem from 40rem; `.theme-section-title` is a readable sans-serif section heading, distinct from decorative page titles; `.theme-field` is a minimum-width-safe vertical label/control group with an 8px gap. `--theme-text-muted`, `--theme-border` (control border), chart aliases, safe-area tokens, and the existing primitive names remain available; add `--theme-focus` for cyan focus and a separate decorative-separator token. Theme owns foreground/surface/focus token values; effects consumes them rather than copying a second palette.

Effects controller test interface: export `normalizeEffectsBase(basePath: string): string`, `effectsStorageKey(basePath: string): string`, `parseEffectsChoice(value: string | null): EffectsChoice`, and `createEffectsPreferenceStore(options: { basePath: string; getStorage: () => Pick<Storage, 'getItem' | 'setItem'> | null })`. `EffectsChoice` is `'unknown' | 'on' | 'off'`; `EffectsSnapshot` exposes `{ choice: EffectsChoice; persistenceError: boolean }`; store methods are `getSnapshot(): EffectsSnapshot`, `subscribe(listener: () => void): () => void`, `initialize(): void`, `choose(choice: 'on' | 'off'): void`, and `receiveStorageValue(value: string | null): void`. Browser listeners belong to the mounted experience, not import time. The renderer exports `startAtmosphere(canvas: HTMLCanvasElement): () => void`; call it only when eligible, and call its returned cleanup when eligibility ends or the component unmounts.

`EffectsExperience` defaults `basePath` to `import.meta.env.BASE_URL`, imports its own effects styles and local SVG through Vite, and updates root attributes `data-effects="on|off"`, `data-effects-motion="on|off"`, and `data-effects-cursor="on|off"`. Unknown resolves visually to off. The motion/cursor attributes express eligibility, not a different stored choice. Mount exactly once in each actual document shell; standalone render fixtures can pass `basePath` explicitly.

## Task 1: Shared armored theme and readable primitives

**Files:** Theme ownership above. **Consumes:** approved palette/spec. **Produces:** published CSS classes/tokens; measured contrast evidence.

- [x] Add a failing contrast assertion for the focus token and necessary control borders on every theme surface; preserve existing status/chart/muted assertions. Run `node --test tests/theme/contrast.test.mjs` and record the failure attributable to the missing/new contract.

  ```js
  for (const surface of surfaces) {
    meets('--theme-focus', surface, 3);
    meets('--theme-border', surface, 3);
  }
  ```
- [x] Implement the palette, separate text/control/decorative tokens, readable status fills, Cinzel page identity with sans-serif operational headings, and the three published classes. Put overridable primitives in the appropriate CSS layer; preserve existing caller compatibility and avoid global automatic padding.
- [x] Extend the existing rendered theme probe to assert the same surface modifier can be overridden deliberately, padded versus edge-to-edge geometry, readable disabled values, and cyan focus. Assert 16px/24px insets at 320/1280px and contrast thresholds of 4.5/3 against actual computed surfaces.
- [x] Run token tests plus the supported theme browser fixture lifecycle from `tests/theme/README.md`; use an owned port. Publish exact CSS contract and any cross-page cascade risks to the coordinator.
- [x] Commit only theme-owned files as `feat: add armored command archive theme` and report SHA, commands/results, and stopped fixture evidence.

## Task 2: War presentation and workflow hierarchy

**Files:** War ownership above; add `tests/war-ui/presentation.test.tsx` and `tests/war-ui/layout-browser.mjs`; extend existing war browser fixtures only within this ownership. **Consumes:** published theme classes. **Produces:** three-stage UI and focused rendered checks.

- [x] Add a failing presentation test asserting peer `h2` titles `1. Select a war or UTC range`, `2. Import data if needed`, `3. Review the report`, a retained empty live region without bordered status chrome, and readable import/history metadata. Run `node scripts/run-tests.mjs tests/war-ui/presentation.test.tsx` to confirm the missing behavior.
- [x] Apply the opt-in panel-body and field/title primitives to selection/import/review/history. Remove subtree opacity on disabled manual fields. Keep all UTC/source/import/report/payout business logic and existing action names/accessible contracts intact.
- [x] Add connected/no-job guidance, labelled attack/revive progress rows, primary/secondary action hierarchy, and report-name-first history with naturally wrapping names and separate readable timestamp/ID detail. Preserve all counts, errors, confirmations, and cancellation/retry availability.
- [x] Add rendered actual-parent geometry checks at 320/390/430/768/1440px, landscape, and 200% text: equal peer insets, 44px actions, no page overflow, long names wrap, and no empty status box. The browser test accepts `WAR_UI_BASE_URL` and runs against the existing synthetic war fixture with its established API stubs; external requests stay blocked.
- [x] Run `node scripts/run-tests.mjs tests/war-controls tests/war-ui tests/payout-uncertainty` and the existing/new war browser checks using an owned background fixture. Root/subpath integration checks wait for theme integration; report this explicitly if the local branch does not yet contain the theme commit.
- [x] Commit only war-owned files as `feat: clarify war command workflow` and report SHA, verification, and stopped fixture evidence.

## Task 3: Persistent effects preference, native dialog, renderer, and cursor

**Files:** Effects ownership above; separate component/controller/renderer responsibilities under `src/components/effects/`. **Consumes:** semantic theme tokens and the published root attributes. **Produces:** `EffectsExperience` and preference-store interface above.

- [x] Add `tests/effects/preference.test.ts` first. Assert root/subpath normalization/key separation; `null`, empty, and junk parse to unknown; on/off persist exactly; throwing storage getters/readers/writers yield safe state; failed writes still update the current document; subscriptions notify changes; external valid/invalid/null values update the snapshot without echo-writing. Run `node scripts/run-tests.mjs tests/effects/preference.test.ts` and record the initial failure.

  ```ts
  assert.equal(effectsStorageKey('/'), 'rosharan-effects:v1:/');
  assert.equal(effectsStorageKey('/palanaeum/'), 'rosharan-effects:v1:/palanaeum');
  assert.equal(parseEffectsChoice('enabled'), 'unknown');
  const store = createEffectsPreferenceStore({ basePath: '/', getStorage() { throw new Error('blocked'); } });
  store.initialize();
  store.choose('off');
  assert.deepEqual(store.getSnapshot(), { choice: 'off', persistenceError: true });
  ```
- [x] Implement the preference module and native dialog/switch in `EffectsExperience.tsx`. Initial SSR snapshot is still/unknown. Use approved copy and initial off-button focus; Escape, close, and off persist off; on persists on; cross-tab updates dismiss an obsolete prompt or reopen after explicit invalidation. Catch persistence failures and show concise feedback. No auth coupling or import-time browser access.
- [x] Implement a bounded renderer in `src/components/effects/atmosphere.ts` and its styles: 32/12 ambient particles, 12 transient marks, 24 FPS, pixel ratio cap 1.5, margins/below-content placement, pause/cleanup, sparse embers and dust. Use a local Vite-imported cursor SVG with four steel brackets, brass center, cyan detail, and precise hotspot. Native browser cursor positioning has no animation lag.
- [x] Gate decorative motion on on/visible/no-reduced-motion. Gate the static sight on on/fine-hover/no-forced-colors, preserving text/resize/drag/disabled/dialog cursors. Renderer/context failure disables the custom cursor and leaves a usable still page. Off removes resources and restores native pointer immediately.
- [x] Add `tests/effects/browser.mjs`, opted in with `EFFECTS_BASE_URL`, and small fixture pages/config under `tests/effects/fixture/` rendering the actual component. Exercise fresh/on/off/invalid storage, dismissal, two-tab changes, blocked writes, reload, reduced-motion/media transitions, touch/forced-color cursors, hidden-tab resume, focus restoration, no pointer interception, and context failure. Add lifecycle tests for bounded scheduling/teardown where DOM probes cannot establish cleanup.
- [x] Run `node scripts/run-tests.mjs tests/effects`, the opted-in browser suite at root and a subpath through an owned `astro dev --background` fixture, and `npm run check`. Commit only effects-owned files as `feat: add opt-in command archive effects`; publish mounting instructions, exact exports, test results, and stopped fixture evidence.

## Task 4: Shell integration and shared-page usability

**Files:** Integration ownership above; update the established mobile fixture initialization to save off except in first-visit tests; theme worker owns theme initialization. Add `tests/command-archive/integration-browser.mjs` and focused shell integration assertions. **Dependencies:** setup and baseline below precede all workers; shell code changes and combined checks require reviewed task 1–3 commits. Independent shell source inspection can proceed during the wave.

- [x] Create an Orca-managed `command-archive-integration` worktree from the approved plan commit. Prepare dependencies using existing installed packages or `npm ci --include=dev --no-fund --no-audit` where needed.
- [x] Before dispatching implementation, run clean-baseline `npm run check` and `npm test` in the integration worktree. Record pre-existing failures separately; do not reset user data to repair a baseline.
- [x] Place the three independent workers in child worktrees from that same baseline. Each receives this plan, the spec, exact ownership, baseline commands, lifecycle obligations, and the no-backend-change constraints. Start the full independent wave before waiting.
- [x] Review each worker diff and claimed tests. Integrate theme, then war and effects commits into the integration branch; use explicit branch/commit identities and normal merge/cherry-pick operations, resolving conflicts only in the assigned integration checkout. Update task checkboxes/evidence after verified integration.
- [x] Add failing shell/browser assertions: both actual login and authenticated documents expose exactly one Effects control/integration; the shared preference survives login/navigation/reload; cursor URLs work below a subpath; fresh consent receives focus and its dismissal restores useful focus. Reuse existing synthetic auth/CSP facilities; do not create production login bypasses.
- [x] Mount `EffectsExperience` in `BaseLayout`'s header and the standalone login shell; add local shell styling for sane layering, mobile control wrapping, armor framing, main gutters, and safe areas. Keep effect canvas below content without covering interactive layers. Preserve production CSP and compiled script handling.
- [x] Apply shared presentation roles across navigation/dashboard/roster/guides/admin/accolades, including persistent visible roster labels and readable table headings where needed. Keep APIs, handlers, permission states, numeric definitions, and guide prose intact. Touch only integration-owned files until workers settle; route fixes to their owners if necessary.
- [x] Run shell/effects integration checks, `npm run check`, and relevant existing theme, mobile, table, war, session, payout, and CSP tests. Extend the root/subpath rendered checks to actual login and authenticated shells. Commit as `feat: integrate armored archive experience` with verification evidence.

## Task 5: Independent review, final verification, and merge

**Files:** Read-only review of integrated branch; fixes remain assigned to implementation owners. Evidence: `docs/superpowers/progress/2026-10-22-armored-command-archive.md`.

- [x] Dispatch one independent Orca reviewer against the integrated branch after tasks 1–4. Require spec coverage, input/failure classes from Review Focus, actual DOM/visual inspection, production CSP/root/subpath behavior, effects resource cleanup, and war/payout invariants. Findings name severity, file/line, trigger, and observable failure; the reviewer does not edit files.
- [x] Assign any fixes to an explicit owner/worktree and integrate verified commits. Repeat only checks affected by new changes; re-review material fixes. Every worker sends one valid settlement and is reused immediately or released; preserve worktree commits until integration is verified.
- [x] Run `npm run check`, `npm test`, `npm run build`, the supported mobile/theme/payout fixtures, war browser checks including actual workflow geometry, effects and shell integration browser suites, and CSP browser coverage. Verify a root build and a configured subpath build/asset/preference scenario. Capture representative desktop/mobile effects-on/off screenshots and measured contrast, focus, overflow, and layer hit-testing evidence.
- [x] Write the progress report with exact source/commit identities, commands/results, screenshot locations, baseline exceptions, stopped owned servers, review resolution, and any practical limitations. Do not claim the live Docker app uses a branch unless that exact code is served there.
- [x] Confirm the user's `main` checkout has no new conflicting edits. Merge the verified integration branch into local `main` with normal Git history; user explicitly requested coordinated merging. Do not push or publish. Preserve unrelated work and report any merge blocker instead of forcing it.
- [x] Verify merged HEAD, clean intended working state, and no reclaimable worker terminals. Report each workstream's outcome, validation, merge commit, and how the user can see the changes in the Docker development app. Keep worktrees until the merged commit is verified; remove only settled workspaces with no unmerged or dirty work.

## Plan review checkpoint

The written spec is approved and the user selected supervised parallel worktrees with coordinated merging. Review this plan before implementation, then preserve that execution method. Implementation workers must not be launched before that checkpoint is satisfied.
