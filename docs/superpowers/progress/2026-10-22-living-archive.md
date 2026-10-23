# Living archive implementation progress

Integration branch: `feat/living-archive-dev-tools`, base `f0b6fd6`.
Orca run: `run_a085e81aec3a`.

## Workstreams

| Task | Worktree | Dispatch | State |
| --- | --- | --- | --- |
| Local role tools | `local-role-tools` | `ctx_e50e00c4fd10` | Merged; worker released |
| Background view and atmosphere | `reactive-atmosphere` | `ctx_5978bd570778` | Merged; worker released |
| Page readiness and skeletons | `page-readiness` | `ctx_f2f712e46113` | Merged; worker released |
| Shell integration and verification | Main workspace, feature branch | Coordinator | Integrated and verified; PR #63 opened |
| Independent role review | Main workspace, read-only | `ctx_516d8ae56083` | Approved; terminal reused for browser verification |
| Isolated role browser verification | Main workspace, test files only | `ctx_d473ffbb99a0` | 12-context matrix passed; worker released |
| Combined source review | Main workspace, read-only | `ctx_bd3dc18f0ce3` | Three P2 findings; worker released |
| Screenshot-matched skeleton geometry | `skeleton-geometry` | `ctx_5e6495075425` | Merged; geometry verified; worker released |
| Loading/motion/font integration fixes | `loading-motion-fixes` | `ctx_ddc3e0584ede` | Merged; behavioral verification passed; worker released |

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

## Completed verification

- Coordinator reran `npm test -- tests/dev-role`: 17 passed, 0 failures.
- Independent source review `/tmp/living-archive-role-review.md`: spec compliance PASS, quality/security APPROVE, no actionable findings.
- Live localhost authenticated API cycle: default Leader/actual Commander with admin/editor 200; Member and actual Commander each yielded management/edit capabilities false and admin/editor 403; selecting Leader restored both 200. Final live selection is Leader. No guide/admin database mutations were performed.
- Coordinator reran `EFFECTS_BROWSER=1 node --import tsx --test tests/effects/browser.test.ts`: 24 passed, 0 failures, root/subpath.
- Role browser tests passed 12 isolated development/production contexts across root/subpath, including native forms, no JavaScript, mobile320/desktop1440, cookie reload persistence, Member/actual reset, fresh-auth gates, remote Host rejection, production404 and ignored cookies. Evidence: `/tmp/living-archive-role-browser-evidence`.
- Loading worker captured 88 loaded/skeleton reference images across 11 variants, two widths, root/subpath. Final merged rerun will add the dev screen and critical-asset readiness checks.
- Shared-index note: coordinator commit `1602e54` included the role browser worker's already-staged tests/report with the README update. Work is preserved; worker was notified to verify that commit and finish its report. Subsequent coordinator commits wait for that worker's settlement.
- Reinstalled the existing committed lockfile with `npm ci`: installed and locked Astro both 7.4.0. No dependency manifest, lockfile, environment, or Docker dependency volume changed.
- Fresh combined verification on Astro 7.4.0: type check 0 errors/0 warnings/25 hints; full Node suite 1067 total, 971 passed, 96 gated skips, 0 failures; application production build passed.
- Fresh actual-page loading matrix passed at root/subpath including 96 screenshots (12 variants × 2 widths × loaded/skeleton × 2 bases). The amended suite also passed background viewing while startup settles, followed by Escape restoring loaded content and eye focus.
- Fresh role browser matrix passed all 12 contexts against the combined source.
- Strict production CSP fixture passed root/subpath in report-only and enforce modes, including actual login/library hydration, controls/charts, guide search/navigation and rejection of unauthorized inline scripts.
- Existing actual-shell compatibility matrix: 18/19 passed before geometry refinement. The enlarged-text failure reproduced in a focused run: 320px viewport, 352px scroll width, loading state, `.sk-eyebrow` extends x=32..352 because its unclamped 10rem width becomes 320px at 200% text. Diagnostic assertion committed in `32de92e`; fix belongs to skeleton geometry.

## Final review findings and latest user clarification

- Independent combined review `/tmp/living-archive-final-review.md`: three confirmed P2 findings, no new authentication/security bypass. Scroll discovery permanently marks hidden panels seen; content-only fonts do not start loading under `display:none`; skeleton eyebrow overflows at 200% text. First two belong to `loading-motion-fixes`; the third belongs to `skeleton-geometry`. Final acceptance waits for fixes and targeted re-review.
- User explicitly clarified that each skeleton must use its fully loaded page screenshot as reference and match the actual overall shape. Geometry worker compares all real-rendered route/breakpoint pairs, improves panel/heading/field/table/card structure and dimensions, differentiates war report/new/edit variants, and considers known SSR empty states. A runtime screenshot bitmap is still excluded.
- Geometry owns skeleton markup/CSS and shape-only PageLoading props/frontmatter. Fixer owns reactive effects, asset helper and PageLoading controller only; preserve both hunks at merge.

## Integration verification checklist

- [x] Local default Leader, Member downgrade, actual-role reset, persistence across navigation, dev-screen access after downgrade.
- [x] Production and non-loopback ignore role cookie and hide/404 dev tools.
- [x] Eye view hides/inerts chrome, removes scene dimming, restores with button/Escape and correct focus/scroll.
- [x] Effects on/off/reduced motion, pointer/hover/click/scroll, navigation cleanup, mobile overflow and focus.
- [x] All page types loaded and skeleton views at desktop/mobile; delayed/failing/aborted startup requests and recovery.
- [x] Root and `/palanaeum/`, production CSP, no-JavaScript rendering.
- [x] Full Node suite, type check, production build, independent review.
- [x] All supervised workers settled and released; holdout worktrees preserved.

## Final integrated acceptance

- Integrated loading/motion fixes (`8b32e76`) and screenshot geometry (`2d59d88`) into this branch. The PageLoading controller and shape props merged without losing either workstream.
- Final geometry runner passes root and `/palanaeum/`: all 12 variants at 1440/390, 48 pairs / 96 PNGs, real absolute section positions, widths/heights, native controls, card counts, empty/filter/sort library states, enlarged 320/390 text, short pending viewports, and motion eligibility. Decorative title primary font and tracking are also compared directly with the actual loaded page. Gallery: `release-evidence/living-archive/geometry/index.html`; portable file paths and SHA256 hashes: `tests/page-readiness/screenshots.json`.
- Actual-shell initial-readiness matrix passes both bases: delayed/failed hydration/session/data/scene/fonts, partial roster and permission failures, deep-linked report/import reconnect, eye while loading, manual/15-second recovery, later actions excluded, navigation abort, and no-JS SSR.
- Focused hidden-font/entrance regression suite: 30 pass; Effects browser suite: 24 pass. Strict CSP production fixture passes report-only/enforce at root/subpath.
- Existing mobile/payout/theme/command-shell compatibility: 19 pass at each base, 38 total. Initial combined run exposed duplicate skeleton h1 elements; `717db6e` replaced them with decorative elements, and `22a097b` preserved their base-layer typography. The follow-up geometry assertion compares actual primary font/tracking, allowing equivalent fallback-family lists.
- Independent scoped source/visual review passes the original fix/refinement range. Its P3 follow-up about decorative title typography is resolved by the correction and the final root/subpath geometry run. Original reviewer verdict and coordinator disposition are retained in `2026-10-22-final-review.md`; no speculative findings remain open.
- Live Docker app checked on `/dev/roles`: actual Commander/effective Leader, ready loading gate, Effects On, visible eye. Eye hides/inerts the app and Escape restores the interface and original eye focus. Final role choice remains Leader.
- All eight worker resources are released (the earlier source review terminal was reused, then released through its successor). No reclaimable worker remains. The five clean, merged feature worktrees were removed through Orca; the two paused smoke-testing holdouts remain untouched.
- Geometry uses actual application rendering with representative synthetic data and blocked external fonts, not mockup screenshots. Unknown live article length, member/report cardinality and error/permission views can differ in height; no runtime bitmap, extra data fetch or network-idle gate is used.

Verification logs are retained locally under `/tmp/living-archive-integrated-*.log`. Final suite/build results: `npm test` 1069 total, 971 passed, 98 environment-gated skips, 0 failures; `npm run check` 0 errors/0 warnings/25 hints; `npm run build` passed. The existing missing `src/icons/` build warning remains unchanged. Published as [PR #63](https://github.com/epeat96/rosharan-palanaeum/pull/63) against main. Remote CI was running when the PR opened; local verification results above are complete. Source remains on the feature branch for review.
