# Skeleton geometry correction — 2026-10-22

Implemented on `epeat96/skeleton-geometry`, starting from `1aff7a6`, which matched `feat/living-archive-dev-tools` at dispatch. Read the living-archive design/plan and Astro component/style guides. No subagents were used.

## Direct references and implementation

Inspected every loaded/skeleton reference for login, library, guide reading, new guide, edit guide, dashboard, war default, war deep link, accolades, roster, admin, and dev roles at 1440 and 390, for both root and `/palanaeum/`. Original references and manifests: `/Users/epeat/Documents/repos/rosharan-palanaeum/release-evidence/living-archive/{root,subpath}-manifest.json`; additionally inspected `/tmp/living-archive-evidence/library-before.png` for the real user's empty collection. Re-captured the actual application pages through the existing `tests/page-readiness/fixture` with synthetic auth/storage/API boundaries, then compared the DOM's section bounds, heading placement, native controls, card counts, and total height against the skeleton.

- Login: centered 512px card, matching heading/description, key field plus visibility action, submit row, two credential paragraphs, and disclosure. Quiet translucent outer surface follows the actual login shape.
- Library: divider/title/add action, three responsive search fields, help copy and search action; separate featured and regular guide sections with the actual SSR result counts. Existing collection/discovery results supply the empty/filter/sort shape through a small presentation prop, so an empty live collection does not inherit the two-card fixture assumption.
- Reading: breadcrumb outside a 768px article, badge/edit row, centered title/metadata/tags, divider/description, prose hierarchy, and back action.
- New/edit: breadcrumb/divider outside the 896px editor; title and draft notice; four fields, feature checkbox, 15-row textarea (measured native height 378px), action row, and full-width clear-drafts action. Edit includes the permanent-URL notice.
- Dashboard: actual heading, membership panel/actions, roster health inset and three metrics, two next-action panels, and final connection disclosure. Mobile actions and panels stack as in the loaded view.
- War default: actual title, five source fields in the desktop 4+1 arrangement and mobile stack, range presets, import status/actions, review action, four history filters and a report-history card, pagination, and danger panel.
- War deep link: the same source controls followed by report identity/actions/name, four KPIs and disclosure, attacks controls/table, payout budget/table/totals/actions, and revives controls/table before history. `reportId` selects this shape in SSR using the same nonempty/length bound as the actual initial report loader; no data is needed to choose the shape. Empty `reportId` stays default.
- Accolades: back/title/result row, provenance strip, and three responsive member panels with two nested awards each.
- Roster: four metrics, three faction health cards, search/faction/sort/refresh controls, and distinct leadership/knight card grids (3+6 in the loaded reference).
- Admin: 896px permissions panel, refresh/recheck actions, three faction health summaries, then three named faction tables; mobile replaces each table with member cards and permission rows.
- Dev roles: left-aligned introduction in a 672px column, actual/effective role panel, role form, explanatory note, and return link.

Shapes are DOM/CSS primitives. Invisible, static instructional copy gives text blocks realistic wrapping at larger text sizes; no screenshot is imported by application code. All panels remain translucent. The existing Effects motion attribute gates breathing; reduced motion is static.

## Geometry and overflow evidence

The initial geometry run failed with 111 findings, including all 12 route kinds overflowing at 320px/200% text. The old fixed `10rem` eyebrow became 320px wide, and its grid's intrinsic sizing pushed the right edge to 352px. Bounded text/control/grid primitives eliminate that intrinsic width; normal and 200% text now reflow at 320/390 for every route.

The loading status previously added 56px above the skeleton. It now floats in a compact panel at normal viewport heights, above the mobile dock, so comparisons use absolute document positions rather than subtracting the discrepancy. At short viewport heights it returns to ordinary flow; tests hold startup pending at 320×256 with 200% text and verify Effects/eye controls are hit-testable.

Final root measurements below are CSS pixels. The subpath run produced the same dimensions and zero findings. Widths of measured major sections match within 3px; heading positions within 24px and line heights within 8px; native control heights within 12px and widths within 8px/8%; section heights within 32px/12%; absolute section tops within 32px/10%; total content height within 64px/10%. Thresholds allow variable text/data while catching removed sections, wrong panel widths, native field dimensions, and status/header displacement. Tests compare against the real settled DOM, not duplicated geometry constants.

| Route | Viewport width | Loaded content height | Skeleton height | Largest measured section top delta |
|---|---:|---:|---:|---:|
| login | 1440 | 920.0 | 920.0 | 0.0 |
| library | 1440 | 1067.5 | 1084.0 | 0.2 |
| reading | 1440 | 865.4 | 854.3 | 0.0 |
| new | 1440 | 1212.0 | 1212.0 | 0.0 |
| edit | 1440 | 1232.0 | 1232.0 | 0.0 |
| dashboard | 1440 | 1195.8 | 1193.2 | 18.2 |
| war | 1440 | 1728.0 | 1724.0 | 0.0 |
| war-deep | 1440 | 3724.0 | 3727.0 | 7.0 |
| accolades | 1440 | 514.0 | 536.0 | 0.0 |
| roster | 1440 | 1015.0 | 999.0 | 8.0 |
| admin | 1440 | 1338.0 | 1346.0 | 0.0 |
| dev | 1440 | 636.0 | 636.0 | 0.0 |
| login | 390 | 764.0 | 764.0 | 0.0 |
| library | 390 | 1243.5 | 1260.0 | 0.2 |
| reading | 390 | 925.9 | 911.9 | 0.0 |
| new | 390 | 1312.0 | 1312.0 | 0.0 |
| edit | 390 | 1352.0 | 1352.0 | 0.0 |
| dashboard | 390 | 1733.7 | 1739.7 | 26.8 |
| war | 390 | 2552.0 | 2540.0 | 0.0 |
| war-deep | 390 | 5019.7 | 5014.0 | 6.3 |
| accolades | 390 | 1266.0 | 1380.0 | 0.0 |
| roster | 390 | 2589.0 | 2509.0 | 24.0 |
| admin | 390 | 2157.0 | 2149.0 | 0.0 |
| dev | 390 | 784.0 | 784.0 | 0.0 |

For example, mobile war deep-link height changed from about 1526px to 5014px against the actual 5019.7px reference; its largest measured section-top delta is 6.3px. Editor heights match exactly at both breakpoints. Remaining notable reference variance is mobile accolades (114px across three nested award cards) and mobile roster (80px across nine cards); section widths, hierarchy, card counts and tested tolerances still match.

## Reproduction and results

```sh
READINESS_EVIDENCE=/Users/epeat/Documents/repos/rosharan-palanaeum/release-evidence/living-archive/geometry node tests/page-readiness/run-geometry.mjs
node tests/page-readiness/pair-geometry.mjs /Users/epeat/Documents/repos/rosharan-palanaeum/release-evidence/living-archive/geometry
npm run check
npm test
node scripts/run-tests.mjs tests/security-events/adversarial.test.ts
npm run build
git diff --check
```

- Final dedicated geometry runner: **PASS root and subpath**, 24 loaded/skeleton pairs per installation, 48 pairs / 96 PNGs overall. Includes actual section bounds/heights/positions, page height, card and field counts, native control dimensions, heading line height/position, SSR filtered/sorted library shapes, pending `reportId` selection, every route at 320/390 normal and 200% text, short pending viewport hit-testing, Effects breathing, and reduced-motion static rendering.
- `npm run check`: **0 errors, 0 warnings, 26 hints** (existing deprecation hints).
- `npm test`: **1067 tests; 970 passed, 96 skipped, 1 failed**. The unrelated `tests/security-events/adversarial.test.ts` case `stalled stderr bounds bytes, drops overload and resumes after drain (default sink)` hit its parent-enforced 8-second child deadline and received SIGKILL during concurrent browser verification. Its isolated retry passed **4/4**, including that case (about 81ms); no security test or implementation was changed. This report does not claim a green full suite. Coordinator will run the combined suite after merge.
- `npm run build`: **PASS**. Existing `astro-icon` warning: missing `src/icons/`.
- `git diff --check`: **PASS**.

All dev servers used the existing `isolatedDevServer` helper, which starts `astro dev --background` on ephemeral loopback ports, refuses an existing lock, and stops the owned server plus removes temporary config/cache in `finally`. No user environment, credentials, middleware, database, Docker data, paused worktree, auth, effects, loader controller, or readiness lifecycle was changed. `BaseLayout` and index edits are only the shape-prop flow specifically authorized by the coordinator's expanded markup-only scope. PageLoading changes are frontmatter/props only, leaving its controller for the other workstream.

## Durable artifacts and review

Evidence directory: `/Users/epeat/Documents/repos/rosharan-palanaeum/release-evidence/living-archive/geometry/`.

- `index.html`: links to **48 per-route paired comparison pages**. Each has full loaded/skeleton PNGs side by side, an opacity overlay at the same document origin, and a section-bounds table.
- `{root,subpath}-{route}-{1440,390}-{loaded,skeleton}.png`: all final full-page captures.
- `{root,subpath}-geometry.json`: measured loaded/skeleton bounds plus an empty failures array.
- `{root,subpath}-pairs.json`: capture manifest with absolute paths.
- `{root,subpath}-contact-{0,1,2}.jpg`: six overview contact sheets; all were visually inspected after the final run.

Geometry captures deliberately use the same settled application header, then expose the already-rendered skeleton in the test DOM, so section positions are directly comparable. Separate pending-request checks verify early report shape, visibility, overflow, and short-screen controls. Existing lifecycle/readiness browser suites remain the integration authority for delayed/failed resources and recovery; this work does not alter or replace them.

## Dynamic limitations

SSR library count/empty/sort is known and represented exactly, and reading receives its actual SSR title. Arbitrary article bodies, card text lengths, report-history cardinality, permission-specific actions, live faction membership/role distributions, accolades applicability, populated report rows/charts, import jobs, and recovered drafts can differ before their data is available. These shapes represent the directly inspected loaded examples, including the report with empty member tables; they do not fetch extra data or extend readiness to discover dynamic geometry. API failure and permission-denied content may be much shorter than the successful-reference skeleton. Exact content-dependent height outside the verified fixture is therefore not claimed.
