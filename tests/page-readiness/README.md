# Page readiness verification

Run `npm test -- tests/page-readiness` for the finite controller/route contract and
`node tests/page-readiness/run-browser.mjs` for actual-shell browser checks. The
latter starts/stops only owned isolated `astro dev --background` fixture servers,
checks root and `/palanaeum/`, and writes loaded/skeleton PNGs plus per-base
manifests into `release-evidence/page-readiness/` (git ignored).

The fixture loads actual application pages, BaseLayout, login, CSS, background
assets, and React islands. Before the coordinator merges shell integration, a
fixture loader inserts exactly the documented PageLoading wrapper in memory; it
skips insertion when the production import is present. Auth and DB/report storage
imports are replaced with bounded synthetic fixtures before module evaluation;
all browser API GETs use network-level synthetic responses, every mutation is
rejected, and external network requests are blocked. The fixture never imports
application middleware, obtains real credentials, or connects to PostgreSQL,
Docker, or Torn. It uses the application's CSP configuration. The optional dev
role route is included automatically once the coordinator adds it.

Coverage includes desktop/mobile references for all page types, delayed initial
hydration/session/data, independent roster loading, partial and total failures,
deep-linked war reports, import reconnection excluding polling, later refreshes,
navigation aborts, current scene decoding and initial document fonts (including delayed/failed resources), Effects on/off, reduced motion, manual/15-second recovery, and
no-JavaScript server-rendered content. Tests wait for explicit state/UI conditions;
they never monkey-patch fetch or wait for network idle.

`READINESS_EVIDENCE=/absolute/path` changes the screenshot destination;
`READINESS_CHECKS=0` captures loaded references only. `--root-only` runs the root
installation only. `screenshots.json` records the implementation's verified
reference artifacts; a fresh browser run regenerates per-base manifests.

A compiled strict-CSP probe can also run without opening a server port:

```sh
readiness_build_dir="$(mktemp -d /tmp/page-readiness-production.XXXXXX)"
node node_modules/astro/bin/astro.mjs build --root tests/page-readiness/fixture --outDir "$readiness_build_dir"
node tests/page-readiness/production-csp.mjs "$readiness_build_dir"
rm -r "$readiness_build_dir"
```

The probe imports only the built synthetic fixture with adapter autostart disabled,
renders requests in process, and serves the returned HTML/assets through
Playwright request interception. It verifies production CSP permits the loading
asset and hydration on login/library without adding unsafe inline script trust.

Focused loading/motion integration regressions can run without the screenshot
matrix:

```sh
LOADING_MOTION_BROWSER=1 node --import tsx --test tests/page-readiness/loading-motion.test.ts
```

This starts/stops owned background fixture servers at root and `/palanaeum/`.
It exercises saved Effects On with hydrated content hidden behind startup,
normal/manual/timeout reveal, one-time unread entrances, listener/observer
cleanup, Off/reduced motion, hidden guide/login fonts, delayed dashboard island
hydration and committed content fonts, failed fonts, finite font batches, manual
font recovery, original form identity, and no-JavaScript content. All APIs and
fonts use synthetic network responses; no screenshots, real credentials, DB,
or upstream calls are involved. `LOADING_MOTION_ROOT_ONLY=1` narrows a debugging
run to root. Without the browser opt-in these cases are skipped by `npm test`.

Screenshot geometry verification uses the same actual settled pages, then compares
section positions, widths, heights, field sizes, and card counts against each
skeleton at desktop/mobile breakpoints. It also checks pending loading at 320px
with 200% text and short viewports:

```sh
READINESS_EVIDENCE=release-evidence/living-archive/geometry node tests/page-readiness/run-geometry.mjs
node tests/page-readiness/pair-geometry.mjs release-evidence/living-archive/geometry
```

Open `release-evidence/living-archive/geometry/index.html` for the 48 paired views
with adjustable overlays. Captures are actual application markup with isolated
synthetic auth/storage/API data, not design mockups. Server-known library counts,
empty states and navigation variants select the initial structure. Unknown live
text, article length, member counts and report rows can change content height;
no extra requests or runtime screenshots are used to predict those values.
