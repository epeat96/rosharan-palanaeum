# Independent mobile rereview 1

**Verdict: CLEAR** for the scoped correction. Original F1/P2 is resolved: ready **Confirm paid** and **Correct status** labels occur contiguously in their accessible names, with member context, in the actual component at mobile and desktop widths. No new in-scope defect was found. This verdict closes the label correction gate only; final integration, production testing and native assistive-technology acceptance remain separate.

## Immutable scope

- Baseline: `43e2fbdffed26aef46469f469a5f5f4eb9b73b7f`.
- Reviewed source: `3e2d411fa0119befbe916e065b85889e4986d025` (checkout HEAD throughout execution).
- Original review: `f4d196bc79b24bfb0ea06fc170a05d416abcb50c`, `docs/superpowers/progress/2026-10-21-mobile-design-review.md`, read with `git show`.
- Inspected the complete baseline-to-source diff: two product `aria-label` edits at `src/components/war/PayoutPanel.tsx:276` and `:279`, expanded actual-component tests, test README and owner evidence report. The shared `paymentActions` helper is called by both desktop and mobile presentations. Handlers, disabled expressions, mutation guards, payload construction, correction state and pending/error announcements are byte-for-byte unchanged in this diff.
- Read repository AGENTS.md and Orca orchestration/CLI and verification skills. Independent review only; no product/test edits or nested agents.

## Fresh component evidence

Executed the two focused tests from `tests/mobile-design/browser.test.mjs:123` and `:150` against this checkout's actual `PayoutPanel`, through the synthetic Astro fixture. No peer component source overrides were used. The fixture imports `tests/mobile-design/harness.tsx`, which imports the actual panel; it does not substitute source-extracted buttons.

Runtime: Node 24.15.0, Playwright 1.64.0, headless Chromium 156.0.8078.4, Astro 7.3.8. Viewports were 320×900 and 1440×900 CSS pixels. Browser requests outside `http://127.0.0.1:4624` were aborted, and API responses were intercepted and synthetic.

This review checkout initially had no dependencies. Temporarily symlinked the mobile owner's existing node_modules after verifying both package-lock.json files have SHA-256 `70d0508e248bd773a00942124e4df3c86dd952ea64aa9b44541c9d2b08343f78`; no dependency installation occurred. The first attempt could not hydrate because Vite denied that dependency path; it was interrupted and excluded from product evidence. Restarting with the fixture's existing `MOBILE_PEER_ROOTS` allow-list option resolved the harness setup problem without source edits:

```sh
MOBILE_PEER_ROOTS=/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-mobile-design/node_modules ./node_modules/.bin/astro dev --root "$PWD/tests/mobile-design/fixture" --host 127.0.0.1 --port 4624 --background
MOBILE_BASE_URL=http://127.0.0.1:4624 node --test --test-force-exit --test-name-pattern='ready payout AX names|payout pending' tests/mobile-design/browser.test.mjs
```

Result: **2 tests passed, 0 failed/cancelled/skipped**, exit 0, duration 19.35 seconds. Inspection of the assertions and output, rather than exit status alone, supports these observations:

| Width | State / visible phrase | Exposed Chromium AX name | Contiguous phrase + member |
| --- | --- | --- | --- |
| 320 | accepted / Confirm paid | Confirm paid for Kaladin Stormblessed | Yes |
| 320 | paid / Correct status | Correct status for Kaladin Stormblessed | Yes |
| 1440 | accepted / Confirm paid | Confirm paid for Kaladin Stormblessed | Yes |
| 1440 | paid / Correct status | Correct status for Kaladin Stormblessed | Yes |

The ready-state test checks actual visible text, enabled state and whitespace/case-normalized containment in `Accessibility.getFullAXTree` names. Exactly one member payment action is exposed at each width, excluding the CSS-hidden responsive copy.

The held synthetic 503 tests exercise Enter confirmation, polite saving status, Saving… text, disabled confirmation and removed payment href, repeated Enter without duplicate submission, associated uncertain-error/reload instructions, keyboard reload recovery, correction Cancel, required reason, reason-to-submit Tab/Enter, disabled correction input/actions while pending, uncertain correction lock and keyboard reload recovery. Both widths complete these checks; exactly two intercepted mutations occur per width, and reload adds none. These establish fixture behavior and DOM/live-region semantics, not spoken announcement delivery.

## Independent counterexample and successful-transition probes

A separate temporary Playwright script (`/tmp/mobile-rereview1-probe.mjs`, not a repository deliverable) exercised the real hydrated component with its own assertions and synthetic responses. At each width it read visible button text and the exposed member action from the full Chromium AX tree in accepted and paid states. It asserted one exposed action, member context and normalized full-phrase containment for the reviewed source.

For the counterexample, a browser route intercepted only the local Vite response for `PayoutPanel.tsx`, asserted the two fixed templates were present, and replaced exactly those strings with the original baseline templates before serving that module to the browser:

```text
`Confirm paid for ${row.member}` -> `Confirm ${row.member} paid`
`Correct status for ${row.member}` -> `Correct payment status for ${row.member}`
```

No filesystem source was changed. Repeating the same real-component AX observations produced `Confirm Kaladin Stormblessed paid` and `Correct payment status for Kaladin Stormblessed` at both widths, with full-phrase containment **false in all four cases**. The fixed source produced **true in all four cases**. This discriminates the reviewed fix from the original F1 regression using actual component rendering rather than replacement native buttons.

The independent probe also tested successful synthetic mutation responses at both widths: focus confirmation and press Space, observe the paid correction action, focus correction and press Space, type a reason, Tab to submission and press Enter, and observe the ready unpaid confirmation action return with the reason field removed. It asserted exactly these request payloads:

```json
[
  {"action":"confirm","name":"Synthetic report","memberId":100,"expectedRevision":0},
  {"action":"correct","name":"Synthetic report","memberId":100,"expectedRevision":1,"reason":"Independent synthetic correction"}
]
```

All independent probe assertions passed, exit 0. This adds successful keyboard/state transitions and member/revision binding to the focused owner's uncertain-outcome coverage; it is not a backend or parent-report integration test.

## Disposition and boundaries

F1/P2 at `PayoutPanel.tsx:276` and `:279` is closed within the requested scope. Its original reproducer (accepted unpaid or paid synthetic payout at 320/1440, inspect ready button AX name for its complete visible phrase) now passes, and browser-local restoration of the old templates reproduces the failure. No actual new defect requiring a severity/location/reproducer entry was found.

Native VoiceOver QA belongs to separate dispatch `ctx_8d7397818c12`; this review did not manipulate GUI or global assistive-technology state. Chromium AX inspection and synthetic keyboard input do not establish VoiceOver, speech-input-product, physical-device, actual browser zoom, final parent flow, production CSP or whole-app acceptance. Original review gates beyond the scoped label correction remain coordinator-owned. No full owner suite or whole-app build was repeated, and no real payment link, key, user database, external recipient, push or issue was used.

Stopped the fixture with `astro dev stop --root "$PWD/tests/mobile-design/fixture"`; subsequent `astro dev status` returned **No dev server is running**. Removed the temporary dependency symlink. Verified product/tests/lockfile remain identical to reviewed source with `git diff --exit-code 3e2d411fa0119befbe916e065b85889e4986d025 -- src tests package-lock.json`; only this report is delivered.
