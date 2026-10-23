# Living archive — final scoped fix review

**Verdict: PASS for `94048e6..be17d9c`; REQUEST CHANGES for the coordinator-requested follow-up `717db6e` while the typography finding below remains open.** No actionable, source-confirmed new regression was found in the original scoped range. The three original findings are addressed by the reviewed implementation and corresponding supplied focused evidence; this is not an independent rerun or approval of final combined verification.

Original reviewed HEAD: `be17d9c3ccb887c7487f70399e4957c74d99f6df` on `feat/living-archive-dev-tools`. At the final checkpoint, the coordinator requested review of its new single-heading correction `717db6e5d0a394c881e05636485b144f9b01b4c9`; that small follow-up was also inspected. Read `/tmp/living-archive-fix-review.diff`, the relevant current source and regression tests, `/tmp/living-archive-final-review.md`, the living-archive design/plan, and both loading-motion-fixes and skeleton-geometry progress reports. No tracked source/tests changed, no commits, no servers, no test suites, no browser sessions, no network probes, no delegation, and no Docker/environment/data/other-worktree operations were performed. Only this report was written.

## Fixed-finding assessment

| Original finding | Assessment | Source and evidence |
| --- | --- | --- |
| Saved-On Effects consume hidden panels before normal/manual/timeout reveal | Addressed | `src/components/effects/reactive-effects.ts:41` leaves unmeasurable elements eligible. The owned capture listener at `:59` receives the existing non-bubbling finish event after each reveal path changes gate state, discovers that subtree once, and is removed at `:106`. Already visible content and stable form/table/dialog regions retain their exclusions. `tests/page-readiness/loading-motion.test.ts` exercises all three reveal paths with the actual controller, CSS and Effects island, independently measures unread panels, verifies scroll animations without an Effects restart, and checks Off/reduced-motion and cleanup behavior. |
| Hidden initial content-only or newly committed fonts miss readiness | Addressed | `src/components/loading/PageLoading.astro:47` starts its one asset preflight after the finite route participants settle. `src/lib/page-assets.ts:20` snapshots computed typography and actual characters from committed text and control values/placeholders, explicitly loads those faces, and settles individual failures. It does not extend startup by awaiting later unrelated font batches. Abort/manual recovery remains bounded, and controllers arriving after recovery return early. The focused tests cover hidden guide EB Garamond, login Cinzel, a dashboard face introduced by delayed committed hydration, success/failure, unused/later fonts, manual recovery, original input identity, and root/subpath. |
| Mobile skeleton eyebrow overflows at 320px/200% text | Addressed | The old fixed-width eyebrow is removed. `src/styles/page-loading.css:43` bounds descendant intrinsic widths; `.sk-text` wraps anywhere, and field/grid primitives permit shrinking. Status/recovery controls wrap, with a short-screen flow fallback. The supplied geometry checks cover every route at 320/390 with normal/200% text, plus genuinely pending short-screen login/war checks that hit-test global Effects/eye controls. Both evidence manifests record no failures. |

The loading-motion report records 30/30 focused root/subpath tests, 24/24 Effects browser tests, 23/23 related unit checks and a passing compiled strict-CSP probe. Those are supplied verification results, not commands repeated by this reviewer.

## Skeleton shape and regression assessment

The clarified requirement is met for the inspected actual loaded examples: skeletons track each page's overall hierarchy, panel widths and placement, fields, grids and approximate page length. The implementation uses DOM/CSS primitives with invisible static copy for wrapping, not runtime screenshots. Login, library, reading, new/edit editor, dashboard, default/deep-linked war, accolades, roster, admin and dev roles have distinct shapes. Deep-linked war includes the loaded report's summary/attacks/payout/revives structure before history; the SSR URL selects that variant before client data settles. Library hints reuse existing SSR discovery rules for result counts, empty and filtered/sorted states; reading receives its actual title through the layout prop. These presentation hints add no request or readiness key. No new role or eye implementation changes appear in this range.

I read the geometry generator, pairing/overlay generator and fixture boundary configuration. The fixture resolves actual application pages, shell, components and styles, replacing auth/storage/report boundaries and API responses; mutation requests are rejected. Geometry compares the settled application DOM with its already-rendered skeleton at the same document origin. It checks real section bounds, fields, heading placement, card counts and total height, rather than comparing two copies of hardcoded dimensions. `root-geometry.json` and `subpath-geometry.json` each contain 24 measurements and an empty failures array. Their 24-pair manifests each reference existing files: 48 loaded/skeleton pairs, 96 PNGs total, covering all 12 variants at 1440 and 390. The gallery provides all 48 paired pages and overlays.

Visual inspection used `view_image`, not just prose reports or JSON. I inspected all six root/subpath contact sheets, showing the complete route/width matrix, and these individual loaded/skeleton pairs:

- `root-reading-1440-{loaded,skeleton}.png`: matching article width, title/metadata block, prose hierarchy and back action.
- `subpath-login-390-{loaded,skeleton}.png`: matching centered card, key/action and submit rows, explanatory paragraphs and disclosure.
- `subpath-war-deep-390-{loaded,skeleton}.png`: matching long stacked controls, report identity, four KPIs, attacks/payout/revives sections, saved history and danger area.

The visual examples support the numerical comparisons. Skeleton surfaces remain translucent, preserving the background. Breathing remains gated by Effects and reduced motion; the floating loading status is outside the breathing skeleton, leaves global chrome available, and switches to flow on short mobile viewports. No runtime screenshot import or global fetch patch was introduced.

## Coverage limits

- This is a read-only source and supplied-evidence review. I did not reproduce the browser regressions or rerun tests/builds; the root coordinator owns combined verification at the integrated head. The geometry worker's earlier full-suite run recorded one timing failure with a passing isolated retry, so that report alone is not evidence of a green combined suite.
- Geometry screenshots use a settled header, then expose the skeleton by changing the test DOM's gate state. They establish shape correspondence, not initial-loading lifecycle behavior; the separate delayed/recovery tests provide that evidence. External font requests are blocked in the geometry fixture, so those images do not establish geometry with every live webfont loaded. Font participation is covered separately with synthetic font responses.
- These are successful synthetic data examples, including empty war member tables. Arbitrary article bodies, card text, membership/role distributions, report rows/charts/history, import jobs, drafts, permission-denied and API-error views can have different heights. The documented mobile accolades and roster differences (114px and 80px respectively) preserve the inspected hierarchy and remain within the declared tolerances. Exact content-dependent height across live data, every permission combination or every intermediate breakpoint is not claimed.
- Real browser BFCache roundtrips and same-document account invalidation during delayed startup remain the previous review's coverage gaps, with no new source-confirmed defect demonstrated in this range. Existing role/eye contracts were already reviewed and are not re-certified here.

## Actionable finding in the requested follow-up

### P3 — Preserve heading typography when replacing skeleton h1 elements

Location: `src/components/loading/PageSkeleton.astro:14` (and the other new `data-sk-heading` divs); existing rule: `src/styles/global.css:103`.

Commit `717db6e` correctly removes duplicate h1 elements from the inert skeleton and updates its dashboard selector and geometry measurement selector. However, the tag replacement also removes the global h1 font family (`Cinzel`, `Trajan Pro`, `Times New Roman`, serif) and `0.05em` letter spacing. The new divs inherit the UI sans face and normal tracking unless explicitly overridden. The invisible skeleton title copy uses its actual glyph widths to determine block width and wrapping, so this changes title geometry rather than only semantics. The previously inspected screenshots predate this correction and cannot establish its updated title geometry.

Carry the previous h1 typography onto skeleton `data-sk-heading` elements, retaining the precedence of explicit tracking utilities, then let the coordinator's targeted geometry/compatibility run verify the result. This finding was sent promptly through Orca; no product files were edited by this reviewer.

Remaining release work belongs to the coordinator's combined verification and acceptance process.


## Coordinator disposition after review

The P3 typography follow-up above was accepted and corrected in `22a097b`:
`data-sk-heading` receives the original h1 font/letter-spacing defaults in the
base layer, preserving explicit utility overrides. Final geometry checks compare
computed primary font family and letter spacing with the actual first page
heading, in addition to bounds and wrapping. Root and subpath pass all 24
comparisons each. Existing one-h1/AX compatibility checks pass unchanged, 19/19
at each base. The original reviewer verdict is preserved above; this disposition
records the subsequent fix and coordinator verification, not a second reviewer
approval.
