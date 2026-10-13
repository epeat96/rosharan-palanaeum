# Table accessibility implementation plan

Goal: Complete the sortable-table portion of #31 within the three owned components.

Authorized design: Native buttons inside scoped headers, aria-sort only on the active header, named tables and row headers; labelled mobile sort/select and direction controls; live order/visibility/member-count status; visible native column disclosure, 44px controls and protected member identity; visible metric definitions derived from current warConfig/warMetrics. Preserve callbacks, values, responsive cards and Rosharan theme. No shared-file, API, database or dependency changes.

Root causes: click handlers live on non-focusable th; mobile has no sort actions; desktop hides summary while opening details only at mount; every column can be hidden; metric abbreviations/formula lack explanatory text.

Files: src/components/war/{AttacksTable,RevivesTable,KpiTile}.tsx, optional src/lib/table-accessibility-* helpers, tests/table-accessibility/* fixture/regressions, this plan and corresponding progress report.

- [x] Write SSR regressions against real rendered HTML for scoped headers containing buttons, table names, mobile accessible names, preserved identity and semantic metric definitions; demonstrate failures before product edits.
- [x] Implement desktop/mobile keyboard controls and status regions in both tables; prevent hiding the member column, ensure column panel remains operable after viewport changes.
- [x] Add visible keyboard-operable metric definitions and semantic label/value associations in KpiTile using existing scoring rules.
- [x] Run node --import tsx --test tests/table-accessibility/*.test.ts, gated npm Astro check/build, and an isolated Astro/React browser fixture using port 4511 with no real credentials/database.
- [x] Attempt real Tab/Enter/Space controls via Orca; document unreliable keypress emulation and preserve an optional probe/manual checklist. Verify rendered select/direction state, checkbox visibility, exports, focus outlines, target dimensions, empty tables and native disclosure at 1280/390/320px.
- [x] Stop fixture server; record exact results, changed files, commit hashes and residual #31 criteria; commit isolated branch and report to coordinator exactly once.

Residual scope: login modal/background focus, other report/forms/actions, global skip navigation and charts are not owned here. Full automated accessibility and assistive-technology login/war-flow smoke remain integration work.
