# Living archive implementation progress

Integration branch: `feat/living-archive-dev-tools`, base `f0b6fd6`.
Orca run: `run_a085e81aec3a`.

## Workstreams

| Task | Worktree | Dispatch | State |
| --- | --- | --- | --- |
| Local role tools | `local-role-tools` | `ctx_e50e00c4fd10` | Implementing |
| Background view and atmosphere | `reactive-atmosphere` | `ctx_5978bd570778` | Implementing |
| Page readiness and skeletons | `page-readiness` | `ctx_f2f712e46113` | Implementing |
| Shell integration and verification | Main workspace, feature branch | Coordinator | Waiting for stable interfaces |

## Decisions and contracts

- User explicitly selected implementation with parallel worktrees. Root owns shell/login/navigation integration; workers own isolated subsystems and commit their changes before integration.
- Real local Docker session baseline: Commander, report/payout/permission management and guide editing disabled. Effective-role override must enable Leader locally without writing the underlying session identity or faction position.
- Effects attributes remain the existing contract: `data-effects-motion="on"` enables decorative motion, with reduced-motion suppression. Preserve the head preference initialization that prevents toggle flicker.
- Background viewing mounts a single `BackgroundView.astro` under body; the shell provides `[data-background-view-slot]` beside Effects for the normal eye trigger. The restore control stays outside hidden/inert chrome.
- `PageLoading.astro` wraps the main slot and standalone login island. Finite route-specific readiness keys come from pathname/base, with `usePageReady(key, settled)` for initial island settlement. No global fetch interception.
- Every loading failure must reveal an error/recovery state, and no-JavaScript rendering remains visible. Initial work excludes later user actions, polling, streams, and long-running imports.

## Baseline evidence

- `npm run check`: 427 files, 0 errors, 0 warnings, 24 existing hints.
- Local Docker services remained running and healthy; no environment, database, or import-worker changes.
- Live pre-change war view captured at `/tmp/living-archive-evidence/war-before.jpg` (Orca full-page capture repeats fixed chrome; automated Playwright screenshots will provide precise layout references).

## Integration verification checklist

- [ ] Local default Leader, Member downgrade, actual-role reset, persistence across navigation, dev-screen access after downgrade.
- [ ] Production and non-loopback ignore role cookie and hide/404 dev tools.
- [ ] Eye view hides/inerts chrome, removes scene dimming, restores with button/Escape and correct focus/scroll.
- [ ] Effects on/off/reduced motion, pointer/hover/click/scroll, navigation cleanup, mobile overflow and focus.
- [ ] All page types loaded and skeleton views at desktop/mobile; delayed/failing/aborted startup requests and recovery.
- [ ] Root and `/palanaeum/`, production CSP, no-JavaScript rendering.
- [ ] Full Node suite, type check, production build, independent review.
- [ ] All supervised workers settled and released; holdout worktrees preserved.
