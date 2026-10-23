# Loading and motion behavioral fixes — 2026-10-22

Scope: the first two confirmed P2 findings in `/tmp/living-archive-final-review.md`, based on `1aff7a6` on the dispatched `feat/living-archive-dev-tools` worktree lineage. No geometry, skeleton, loading stylesheet, auth, shell, environment, Docker, dependency manifest/lockfile, or other-worktree changes were made. The coordinator owns the combined full-suite and final geometry/integration checks.

## Changes

- `reactive-effects.ts` leaves panels without client rectangles eligible rather than marking them seen. An owned capture listener receives the existing non-bubbling `archive:loading-finish` event from normal readiness and independent manual/15-second recovery, and discovers only that gate subtree once. Measurable content already in the viewport is still consumed without animation; forms/tables/dialogs retain their exclusions. Text ticks do not trigger document scans, and turning Effects Off disconnects the listener and observers.
- The PageLoading controller starts its single asset preflight after the existing finite route data/hydration participants have committed. It keeps every existing route key and uses the existing `assets` key; manual recovery/navigation still abort owned work, and a controller arriving after prepaint recovery does not bind new work to that recovered gate.
- `page-assets.ts` snapshots actual initial text and control typography using computed styles even under `display:none`, groups actual characters by font style/weight/size/family, and explicitly awaits `FontFaceSet.load` for that finite snapshot. This includes hidden guide prose, login identity headings, and text committed by a late initial island. Individual load failures settle; unrelated later font batches and unused declared faces do not extend startup. The preflight reads styles without revealing, cloning, replacing, or changing the content, and existing scene decode/error/abort behavior remains.
- The existing Effects browser fixture now explicitly permits the physical shared `node_modules` path. Without that fixture-only permission, Vite returned 403 for `@astrojs/react/dist/client.js` when this worker reused the approved shared dependency install; neither root nor subpath could hydrate. No application configuration changed.

## RED / GREEN evidence

The new actual-shell test uses the existing page-readiness source fixture, actual PageLoading controller/presentation script/styles, and actual Effects island. All server starts use `astro dev --background`; each owned fixture is stopped in `finally`. API GETs and font files are synthetic network responses, other upstream traffic is blocked, and mutations are rejected. It uses no screenshot capture, fetch override, network-idle gate, or UI layout preflight.

Before implementation, the focused root run had **9 failing behavior cases, 2 passing controls** (12 Node tests including the failed parent):

- Normal, manual and timeout reveals each observed **zero** panels instead of the independently measured four unread panels (`motion-2` through `motion-5`).
- Delayed and failed hidden-only EB Garamond, login Cinzel and newly committed dashboard fonts each found the content already visible while the targeted font request was still pending.
- Effects Off and reduced-motion controls passed.

After implementation and the added lifecycle/finite-batch checks, the full root/subpath focused run passed **30/30**, with no page errors. Four unread panels register without restarting Effects and animate on scrolling; the first read panel never animates. Repeat finish events/text ticks cause no document scan, and an entirely new gate after Effects Off registers nothing. Tests hold the dashboard module until the first `document.fonts.ready` has resolved, then release hydration/data and verify its newly committed font still participates. Tests also keep an unrelated future font actively loading while the initial gate reveals, recover manually during a pending font load, confirm late completion cannot change recovered state, and verify the exact login input node/value survive.

## Verification

| Command | Result |
| --- | --- |
| `LOADING_MOTION_BROWSER=1 node --import tsx --test tests/page-readiness/loading-motion.test.ts` | **30 pass, 0 fail**; root and `/palanaeum/`, including no-JS library/reading/login |
| `EFFECTS_BROWSER=1 node --import tsx --test tests/effects/browser.test.ts` | **24 pass, 0 fail**; root/subpath, eye/focus/scroll, form value, pointer/scroll/click, Off/reduced/hidden, touch, text ticks, consent, no-JS and disconnection |
| `npm test -- tests/page-readiness/assets.test.ts tests/page-readiness/controller.test.ts tests/page-readiness/presentation.test.mjs tests/effects/preference.test.ts tests/effects/atmosphere.test.ts` | **23 pass, 0 fail**; scene decode/error/abort, route keys, finite readiness, prepaint timeout and pagehide/BFCache-safe recovery, preferences, atmosphere cleanup |
| `node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --target es2022 --module nodenext --moduleResolution nodenext --lib es2022,dom,dom.iterable --skipLibCheck src/lib/page-assets.ts src/components/effects/reactive-effects.ts` | Exit **0** |
| Same focused TypeScript command with `--types node --allowJs` for `tests/page-readiness/loading-motion.test.ts` | Exit **0** |
| Isolated `astro build --root tests/page-readiness/fixture --outDir /tmp/loading-motion-csp.ZiI82b`, followed by `node tests/page-readiness/production-csp.mjs /tmp/loading-motion-csp.ZiI82b` | Build exit **0**; **PASS** compiled strict-CSP login/library hydration and same-origin prepaint asset |
| `git diff --check` | Exit **0** |

The temporary CSP build reused the approved shared install via a `node_modules` symlink inside its output directory, required for external server dependencies when importing from `/tmp`. The first probe attempt lacked that symlink and reported `ERR_MODULE_NOT_FOUND` for `@oslojs/encoding`; the corrected probe passed. The first standalone Effects attempt failed its hydration waits because of the independently diagnosed Vite 403 above; the corrected fixture passed both bases. An intermediate browser rerun was invalidated by a source edit/HMR navigation during the run; the final clean runs above completed without source changes. These setup/debugging failures do not remain unresolved.

No entire repository suite or screenshot matrix was repeated. Full real-browser BFCache roundtrips remain a previously documented coverage gap; the unchanged prepaint controller's synthetic `pagehide` recovery regression passed. No server, temporary build, or debugging test file is retained by this worker after verification.

References consulted: [Astro components](https://docs.astro.build/en/basics/astro-components/), [framework components](https://docs.astro.build/en/guides/framework-components/), and [FontFaceSet.load](https://developer.mozilla.org/en-US/docs/Web/API/FontFaceSet/load).
