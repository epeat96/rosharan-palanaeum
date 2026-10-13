# Guide discovery implementation plan

Scope: resolve #35 within index.astro, GuideLibrary-prefixed Astro components, guide-discovery-prefixed helpers, and tests/guide-discovery. Keep the existing shared database read, GuideControls, read/edit links, and theme; authorization is sibling middleware ownership.

Design: server-rendered GET form with bounded plain-text title/description/content search (200-character query, at most 8 terms), one exact tag filter, featured-first/newest/oldest/title sorts, and 12 cards per page. Default featured-first ordering has distinct featured/remaining sections without duplication. URL state is the sole source of truth, native navigation provides back restoration, and form submissions restart pagination. Empty-library and no-match states are distinct and active filters have a reset link. Astro escapes labels; guide content is searched only on the server and never embedded in discovery markup.

Files/test sequence:
1. Write node:test regressions for query normalization/validation, literal matching across fields, combined tags/search, stable sort, featured preservation, paging/clamping, URLs/base paths, and no mutation.
2. Implement src/lib/guide-discovery-state.ts to pass those tests.
3. Extract preserved cards to src/components/GuideLibraryCard.astro, implement src/components/GuideLibrary.astro, and wire index.astro.
4. Add a disposable DB-free Astro fixture inside tests/guide-discovery for server render/browser verification with hostile text and multiple pages.
5. Run fresh baseline npm ci, unit/render checks, Astro check/build via the shared heavy-check limiter; inspect fixture on port 4510 and stop it.
6. Record evidence/limitations in docs/superpowers/progress/2026-10-13-guide-discovery.md and commit only owned files.
