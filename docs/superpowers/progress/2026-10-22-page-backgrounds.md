# Page background artwork

Integrated all nine user-supplied scene pairs as static backgrounds, using portrait or landscape art according to viewport orientation. Original Desktop PNGs are unchanged. WebP copies preserve composition/dimensions and reduce total asset size from 42,375,201 to 2,434,370 bytes (94.3%). Pages use only their selected responsive image; no new runtime dependency or animation was added.

| Artwork | Location |
| --- | --- |
| Sign in | `/login` |
| Dashboard | `/tools/dashboard` |
| Guides | `/` guide library |
| Guides / Entry | Guide reading, creation and editing |
| War report | `/war` |
| Payouts | Existing payout section inside a loaded war report |
| Accolades | `/war/accolades` |
| Roster | `/roster` |
| Admin | `/admin` |

`ArchiveBackdrop.astro` renders a fixed decorative picture below content/effects, with empty alt text, hidden accessibility semantics, no pointer events, and a dark veil. Existing opaque data/form panels remain. Login adds a dark reading surface behind its credential explanation; payouts adds a local gradient/photo background while keeping its table surfaces. Forced colors suppress decorative artwork. Backgrounds remain static regardless of the optional Effects choice. Auth, API, DB and payout state logic are unchanged.

Verification: `npm run check` passed (427 files, zero errors/warnings, 24 baseline hints); `npm test` passed (944 passed, 94 skipped, zero failures); root and `/palanaeum` builds passed. Existing actual-shell/mobile/theme/payout browser suites passed 19/19 at each base. Manual scene checks cover all eight page scenes and local payouts at root/subpath, portrait/landscape, image decoding, selected source, no page overflow, decorative semantics and click-through behavior. Production fixture checks decoded login/library artwork and fetched payout images under enforcing CSP at root/subpath in both orientations. Temporary preview pages, browser contexts and owned servers were removed/stopped in finally blocks. The first temporary preview omitted `prerender=false` while reading query parameters and rendered empty; correcting that preview-only declaration resolved it without changing product code.

Logs: `/tmp/palanaeum-backgrounds-{check,unit,browser,build-root,build-subpath,qa,hydrated-qa,production}.log`. Hydrated visual captures inspected: `/tmp/palanaeum-backgrounds-qa/actual-login-390.png`, `actual-war-1440.png`, and `payouts-root-1440.png`. Temporary evidence may be removed by normal system cleanup. These are targeted Chromium checks and visual inspection, not an exhaustive every-pixel contrast audit.

The Docker Astro dev process required a stop/background start to discard cached markup despite current bind-mounted files. Only that process was restarted; the database and import-worker containers were left running. A fresh isolated browser checked actual Docker login in both orientations, with no submitted key or user preference changes. No push/publication.
