# Task 2 — background view and reactive effects

Implemented only Task 2 from the living archive plan, under its Global constraints and design spec.

## Commits

- `0db1dcd` — accessible background viewing, reactive effects, and focused browser tests.
- `3805a6e` — worker copy of coordinator plan/spec commit `502c6d4`; coordinator already has these documents, so integrate only the implementation and report commits.

## Delivered behavior

`BackgroundView.astro` exports a progressive eye control and a separate 44px restore button. Its body host moves the eye into the header slot. Background viewing hides and inerts all other body UI, including login and late-mounted UI, removes scene dimming and pointer light, uses the native cursor, and preserves layout. Restore or Escape restores focus, scroll, and each hidden root's original inert/ARIA state. Native modal entry is blocked; a newly opened modal exits viewing safely. Disconnection cleans up and reconnection retains one working trigger. State is per-document and never stored.

`EffectsExperience` owns `startReactiveEffects` through its existing motion eligibility. Below-fold decorative panels receive a short entrance once observed; panels containing forms/tables/dialogs are excluded. Brass/cyan hover, press and click feedback leave control geometry stable. Fine-pointer light/parallax schedules at most one pending frame, with bounded scene displacement; touch devices receive no pointer parallax. Effects off, reduced motion and hidden tabs cancel owned frames, listeners, observers and animations, leaving content visible. New subtree discovery ignores text ticks and scans only added element subtrees.

The pre-paint preference script and head component were not changed. `document.documentElement.dataset.effectsMotion` remains the integration contract. No new dependency, auth/data/loading change, inline script handler, CSP relaxation, environment-file change or Docker operation was introduced. `BaseLayout.astro` and `login.astro` were not edited.

## Required coordinator integration

In **both** `src/layouts/BaseLayout.astro` and `src/pages/login.astro`:

```astro
import BackgroundView from '../components/effects/BackgroundView.astro';
```

Mount once directly inside the existing body, beside the existing direct-body backdrop:

```astro
<body ...>
  <BackgroundView />
  <ArchiveBackdrop ... />
  ...
</body>
```

Add a slot in the existing global header beside Effects/profile, preserving the existing Effects wrapper:

```astro
<div class="app-effects"><EffectsExperience client:load /></div>
<span data-background-view-slot></span>
```

The slot is a flex item and wraps with the header at narrow widths/enlarged text. The restore control stays in the body host, outside hidden chrome. A fixed eye fallback is available if no slot exists. Keep the actual `.archive-backdrop` as a direct body child; other body roots are deliberately hidden/inert during viewing. `html[data-background-view="on"]` identifies transient viewing; `backgroundviewchange` is dispatched on document for presentation consumers. No React hydration directive is needed on `BackgroundView`.

## Verification

- `EFFECTS_BROWSER=1 node --import tsx --test tests/effects/browser.test.ts` — **24 passed**, root and `/palanaeum/`.
- `npm run check` — **0 errors, 0 warnings**, 24 existing hints.
- `npm test` — **944 passed, 96 skipped**, 1040 total, final run exit 0.
- `npm run build` — exit 0, existing Shiki/CSP configuration and absent optional icon-directory warnings.
- `git diff --check` — clean before commit.

Browser checks use actual Astro, React, backdrop, Effects and login components in a temporary local presentation fixture, without auth/database fixtures or a shipped test route. They cover focus/scroll restoration, keyboard isolation, late UI, preserved prior inert state, retained login form value, native modals/consent, blocked storage, no JavaScript, mobile/desktop 200% text, real touch-pointer capability, off/reduced/hidden motion teardown, dynamic panel discovery without document rescans, disconnection/reconnection, and saved-On presentation before delayed hydration without label-width change.

The missing control/pointer features failed before implementation. The document-rescan regression failed before its fix, as did host reconnection and native-cursor restoration. The first full suite run timed out in existing `tests/security-events/adversarial.test.ts` (`stalled stderr bounds bytes, drops overload and resumes after drain (default sink)`) while type/browser checks ran concurrently; subsequent full runs passed, including the final run.

Optional captures were visually inspected at `/tmp/reactive-atmosphere-screenshots/background-root.png` and `/tmp/reactive-atmosphere-screenshots/login-root-320.png`. Regenerate via `EFFECTS_SCREENSHOTS=/tmp/reactive-atmosphere-screenshots EFFECTS_BROWSER=1 node --import tsx --test tests/effects/browser.test.ts`.

Both fixture servers used `astro dev --background`; teardown stopped each with `astro dev stop` and removed its temporary project. Final workspace `astro dev status` reported no dev server running. No other worktree/server/Docker resource was changed.

## Review and remaining integration

Author self-review covered the plan's motion, inert/focus, root/subpath and lifecycle requirements; coordinator review identified the subtree-discovery optimization and its regression now passes. No additional workers were spawned. Coordinator still needs to mount the component/slot in both shell documents and run the planned integrated production/CSP/page-loading review. The focused fixture intentionally does not exercise authenticated server authorization or coordinated loading, which belong to the other workstreams.
