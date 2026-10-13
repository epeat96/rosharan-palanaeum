# Guide discovery review fixes completion report

Outcome: succeeded. Branch: `epeat96/audit-13-guide-review-fixes`; base: `84b08de`. The implementation, tests, plan and report are committed together; the exact resulting hash is supplied in the worker completion summary.

## Findings verified and resolved

Read the independent report `/tmp/rosharan-orca-wave1/review-guide-discovery.md` in full, the original discovery plan/report/tests, repository AGENTS.md, and the official [Astro component](https://docs.astro.build/en/basics/astro-components/) and [routing](https://docs.astro.build/en/guides/routing/) guides. Read producer API/schema for context only: the guide POST assigns supplied tags without length/whitespace normalization, and the schema uses textual slugs, numeric bigint dates, and JSON textual tags without these added metadata invariants.

- **Important exact tag identity/metadata finding:** removed truncation and trimming of URL tag values. Nonempty values up to 80 JavaScript string code units match stored tags exactly, including leading/trailing/only whitespace. Longer requests remain selected and active, produce zero matches even when the same oversized stored tag exists, show “filter unavailable,” and survive form resubmission/URL generation without aliasing a valid prefix. Unknown supported-length values also stay unavailable rather than selecting All tags.
- Every stored textual tag remains in discovery metadata and is rendered on its card using ordinary escaped Astro interpolation. Oversized tags are plain badges labeled “filter unavailable”; empty stored tags display an explicit “Empty tag” unavailable badge because the empty URL value means All tags. Whitespace-only tags have a visible label while their exact option/URL identity is preserved. Form help explains exact spaces, the bound, and unavailable/no-match behavior.
- **Qualified Minor Unicode ordering finding:** locale slug collation now falls through to exact code-unit comparison. Tests with composed/decomposed `é` reverse input order and place the tie at the page boundary under all four sorts.
- **Qualified Minor date policy finding:** `guidePublicationDate` applies JavaScript Date validity/precision to both sorting and card display. NaN, Infinity and finite out-of-Date-range values are invalid and sort last in newest/oldest; default featured order preserves featured priority and puts invalid dates last within each group. Cards show “Date unavailable” without calling `toISOString` on invalid dates.

## RED → GREEN evidence

The initial focused command could not run because this new worktree had no installed `tsx`; `npm ci` from the existing lockfile resolved setup without changing package files. Then the tag-focused suite failed in three tests: raw oversized identity, oversized prefix preservation, and missing whitespace/81-character/empty metadata. Actual fixture rendering failed because the long stored tag disappeared. After the tag fix, 9/9 unit tests and tag render scenarios passed.

Added Unicode/date regressions before those production fixes: focused suite failed 2/11 for input-dependent collation ties and invalid dates outranking valid dates; actual date render checks failed for the same ordering. After the fixes, 11/11 unit tests and date sorting/display render checks passed. A whitespace-only option render regression also demonstrated the blank label before adding a visible label; its assertion was adjusted to allow Astro's development source attributes.

Test-harness corrections: markup-shaped tag text legitimately appears inside quoted HTML attributes, so two source-string checks were narrowed to element positions; real-browser DOM checks prove no `img` element or page error results. The browser card selector uses the exact raw aria-label attribute because accessible-name matching normalizes spaces. The browser whitespace fixture was placed on a visible first-page card. These were fixture/assertion issues, not product escaping defects.

## Exact final verification

Heavy checks used `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- <command>` throughout:

- `npm ci --include=dev --no-fund --no-audit`: exit 0; 453 packages installed; existing esbuild-kit deprecation notices.
- `npm test -- tests/guide-discovery`: final exit 0, **11 passed / 0 failed / 0 skipped**.
- `npm test`: final exit 0, **134 total / 126 passed / 0 failed / 8 skipped**. The explicit environment-gated skips are production auth/base/icons/chart/Host browser smoke; committed Postgres migration/idempotency; live payout Astro endpoint; Postgres payout row locking; roster browser at 1280/390px; admin browser at 1280/390px. These suites require their own disposable integration setup and remain coordinator validation scope.
- `npx astro check`: final exit 0; **116 files / 0 errors / 0 warnings / 19 existing hints**, all outside owned discovery source.
- `env DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:1/fixture JWT_SECRET=guide-review-fixture-only npm run build`: final exit 0. Existing missing `src/icons` warning remains.
- `npx astro dev --root "$PWD/tests/guide-discovery/fixture" --background --port 4513`: root fixture server started; `node tests/guide-discovery/render-check.mjs` and `node tests/guide-discovery/browser-check.mjs` passed after final changes.
- Stop root before subpath; `env BASE_PATH=/archive/ npx astro dev --root "$PWD/tests/guide-discovery/fixture" --background --port 4513`: subpath fixture started; `env BASE_PATH=/archive/ node tests/guide-discovery/render-check.mjs` and `env BASE_PATH=/archive/ node tests/guide-discovery/browser-check.mjs` passed after final changes.
- Render script makes **13 HTTP scenarios per base**: six existing ordinary flows, five tag boundary/legacy flows, two date flows. Browser script uses real Chromium navigation, card clicks, native form Enter/button submissions, back/reset/pagination, exact 80-character matches, 81-character/prefix-different no-match resubmission, literal hostile metadata, non-filterable long badges, and no 390px horizontal overflow at both bases.
- `npx astro dev logs --root "$PWD/tests/guide-discovery/fixture"`: successful fixture requests; expected development-only no-adapter notice.
- `npx astro dev stop --root "$PWD/tests/guide-discovery/fixture"`: final pid 16766 stopped; `npx astro dev status --root "$PWD/tests/guide-discovery/fixture"`: **No dev server is running**.
- Author reviewed the complete owned diff and browser test as a separate final pass; `git diff --check` and staged whitespace checks passed. No nested reviewer was spawned, as required by the dispatch.

## Residual scope and decisions

All three review findings are addressed; no unresolved in-scope defect or deferred minor remains. The 80-code-unit filtering bound is retained, while raw oversized URL values are retained for explicit unavailable state rather than normalized or dropped. Empty textual tags remain metadata but cannot be filters because the existing empty-value control represents All tags. This is a presentation/filter policy only, with no migration or producer contract change.

The disposable fixture imports the production discovery components/helper, not the full index/auth/database shell. Root/subpath browser evidence validates these components and their URLs; it does not certify authenticated production-shell layout, read/edit route responses, family membership, API authority, or combined sibling middleware integration. Coordinator still owns those checks, integration/squash/push and issue closure. The existing full-library database read and raw-content in-memory search remain unchanged scaling limitations; malformed non-array JSON tags are outside the textual-tag contract of this task. No real DB/Torn credentials, .env edits, new dependencies, API/schema/auth/global-style edits, main changes, deployment, push, PR, or issue mutation occurred.
