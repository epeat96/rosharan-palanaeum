# Task 3 — page readiness and responsive skeletons

Implemented in `1f4de9f` (`feat: coordinate finite page readiness with responsive skeletons`). The plan/spec cherry-pick `b5e38c1` is equivalent to coordinator commit `502c6d4`; do not cherry-pick that duplicate documentation commit. Cherry-pick the implementation and this report's documentation commit.

## Root-owned shell integration

No production `BaseLayout.astro` or `login.astro` edits are included in this workstream. Apply these exact integrations after cherry-picking:

1. In `src/layouts/BaseLayout.astro`, add:

   ```astro
   import PageLoading from '../components/loading/PageLoading.astro';
   ```

   Replace the existing bare `<slot />` **inside `main#main-content`** with:

   ```astro
   <PageLoading pathname={Astro.url.pathname} base={import.meta.env.BASE_URL}>
     <slot />
   </PageLoading>
   ```

   Keep header, profile, Effects, background-view controls, sidebar, footer, and mobile navigation outside this wrapper.

2. In `src/pages/login.astro`, add the same import and replace the existing AuthGate invocation with:

   ```astro
   <PageLoading pathname={Astro.url.pathname} base={import.meta.env.BASE_URL}>
     <AuthGate returnTo={returnTo} client:load />
   </PageLoading>
   ```

   Keep the login header and backdrop outside the wrapper. No head additions or CSP exceptions are required. `PageLoading` imports its CSS and a parser-blocking, same-origin `loading-presentation.js?url&no-inline` asset itself.

The fixture inserts these integrations in memory when the production import is absent and avoids duplicate integration after the coordinator merges it. It also provides synthetic `getRequestSession` to `DevRoleNotice`, so post-merge browser verification never imports the real session/DB authority.

## Stable contract and inventory

`pageLoadingRoute(pathname, base)` derives page metadata using exact base boundaries, including `/palanaeum/`, trailing slashes, guide new/edit, and `/dev/*`. `usePageReady(key, settled)` publishes once per document, after a committed success, empty, denied, or recoverable error state. Each existing data loader retains its original identity/generation/abort fences; the helper never intercepts fetch.

| Page type | Finite initial participants |
| --- | --- |
| Login | AuthGate hydration; critical assets |
| Library | Profile/session verification; GuideControls capability state; critical assets |
| Guide reading | Profile/session verification; critical assets (guide is server rendered) |
| Guide new/edit | Profile/session verification; editor identity/draft check or recovery/error UI; critical assets |
| Dashboard | Profile/session verification; initial dashboard data/error; critical assets |
| War | Profile/session; war permissions; saved history; optional URL report source; initial import reconnect; critical assets |
| Accolades | Profile/session; critical assets (snapshot/template is server rendered) |
| Roster | Profile/session; all three initial faction requests/errors; critical assets |
| Admin | Profile/session; all three faction requests; independent initial permission read/error; critical assets |
| Local dev roles | Profile/session; critical assets (role form is server rendered) |

Critical assets are only the current `.archive-backdrop img` load/decode/error and initial `document.fonts.ready`. They start independently using `Promise.allSettled`; failure is recoverable. Abort/navigation removes owned image listeners and stops the gate from awaiting stalled fonts. Lazy/offscreen images, later font/scene changes, streams, polling, import jobs themselves, timers, searches, refreshes, and user actions do not extend initial readiness. Existing independent faction loads already use `Promise.all`; admin roster/permission effects and war history/permissions run independently, with identity-dependent requests retaining their required prerequisites.

The synchronous presentation asset opts into hiding page content before it is parsed, preventing content-then-skeleton flashing. Default CSS leaves content visible when JavaScript is disabled or the opt-in asset fails. The placeholder exposes `Show available content`; a separate 15-second fallback survives missing hydration/controller modules. Recovered pages show an explicit `Reload page` link preserving the current path/query. Pending content is revealed before pagehide cleanup so a cached back-navigation document cannot retain a dead gate. Navigation and global controls remain accessible throughout loading.

Skeletons are responsive semantic blocks, fields, cards, status panels, table rows, and text lines; no screenshot is imported as runtime UI. Their translucency exposes the real scene. Breathing requires `html[data-effects-motion="on"]`; reduced motion additionally disables it. Effects off is static.

## Verification

- `npm test`: **1048 total, 954 passed, 94 environment-gated skips, 0 failures**. Final log: `/tmp/readiness-verified-suite.log`.
- `npm run check`: **0 errors, 0 warnings**, 25 hints, before the final removal of an unused controller recovery method; that removal was covered by the final complete suite. Log: `/tmp/readiness-clean-check.log`.
- `npm run build`: successful; final output: `/tmp/readiness-delivery-build.log`.
- `node tests/page-readiness/run-browser.mjs`: passed at `/` and `/palanaeum/`, desktop 1440×1000 and mobile 390×844. Final complete assets run: `/tmp/readiness-assets-browser.log`.
- Actual browser checks cover each page type's delayed hydration/session; delayed/failed scene images and fonts after data settles; independent faction requests with partial failure; delayed dashboard, history, admin permissions, deep-link, and import-reconnect failures; session failure; subsequent actions without reopening the gate; navigation with a late dashboard response; Effects on/off/reduced motion; manual recovery; blocked hydration with 15-second recovery and explicit retry; no-JavaScript library, reading, and sign-in rendering.
- Production synthetic fixture build and `node tests/page-readiness/production-csp.mjs` passed. The latter renders built pages **in process without starting a server**, intercepts HTML/assets in Playwright, and verifies actual built login/library hydration and reveal under strict production CSP without unsafe inline script trust. Log: `/tmp/readiness-assets-prod-csp.log`. See `tests/page-readiness/README.md` for commands that build into a disposable `/tmp` directory.
- Tests were observed failing before the controller, DOM gate, non-browser notifier, back-cache recovery, explicit stalled-load retry, and critical asset behavior were implemented. Existing hand-written VM harnesses needed boundary updates for the new loading hook; their login/logout/source/payout behavior remains covered, while real hook behavior is exercised in the browser suite.
- One concurrent verification attempt hit the existing timing-sensitive `stalled stderr bounds bytes, drops overload and resumes after drain (durable failure/overflow fallback)` test: its collector had not reached the held state. Its isolated rerun passed 4/4, and the final uncontended full suite passed all 954 enabled tests. No security-events code was changed.
- `git diff --check` passed. Fixture status reports no running server. Every dev-server start used the existing isolated `astro dev --background` helper and cleanup stopped only its owned server.

## Screenshot evidence

`tests/page-readiness/screenshots.json` commits the **88-artifact manifest**, including absolute local paths, installation, kind, width, state, and SHA-256. Actual safe synthetic PNGs remain local, under:

`/Users/epeat/orca/workspaces/rosharan-palanaeum/page-readiness/release-evidence/page-readiness/`

Both loaded and skeleton states are recorded at desktop/mobile, for root/subpath, for:

- login, library, reading, new, edit, dashboard;
- war, war deep-link, accolades, roster, admin.

Examples: `root-login-390-loaded.png`, `root-admin-390-loaded.png`, `root-dashboard-390-skeleton.png`, `subpath-war-deep-1440-loaded.png`. Loaded views were captured first and visually inspected as desktop/mobile contact sheets plus full-size representative images before shaping the skeletons. All data is synthetic. Browser API mutations and external network traffic are rejected; font loading tests fulfill bounded synthetic CSS/font resources at the network boundary. The fixture never reaches real Torn, PostgreSQL, Docker, auth cookies, or environment files.

## Remaining integration and limits

- Coordinator must apply the two shell integrations above, merge the atmosphere/local-role workstreams, capture `/dev/roles` after that route exists, and run integrated review. The fixture automatically adds dev-role loaded/skeleton captures when its actual page is present; `pageLoadingRoute` already supplies its semantic layout and session/assets gate.
- Background-view/eye accessibility during the final combined experience belongs to integrated validation; this worker verified navigation and Effects remain outside the content gate and made no atmosphere/background-view edits.
- SSR library/reading/sign-in content remains available without JavaScript. Existing client-only roster/admin/dashboard/editor functionality still requires JavaScript, as before; skeletons do not change that dependency.
- External Google fonts are deliberately blocked for reference screenshots; they use available fallback fonts. Font readiness behavior itself is tested with delayed/failed synthetic resources.
- Validation reused the coordinator checkout's existing `node_modules` through a local symlink. Installed Astro reports **7.3.8**, while package.json requests `^7.4.0`; no dependency/lockfile/environment changes were made. Final coordinator validation should use its intended dependency installation.
- No AGENTS boundaries were crossed: BaseLayout/login, auth/session authority, Effects/background view, user Docker data/environment, and the paused audit worktrees were untouched. No subagents or external messages were sent.
