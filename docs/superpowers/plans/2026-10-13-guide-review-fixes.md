# Guide discovery review fixes implementation plan

**Goal:** resolve the three verified discovery review findings before coordinator integration.

**Architecture:** server-only discovery retains raw URL tag identities and exposes unavailable filters explicitly. Shared JavaScript Date validity and an exact slug fallback keep ordering and presentation consistent.

**Tech stack:** Astro, TypeScript, node:test, existing Playwright.

**Spec:** dispatched implementation task and `/tmp/rosharan-orca-wave1/review-guide-discovery.md`.

Execution: inline in the existing isolated Orca worktree; no nested agents or approval checkpoint, per dispatch instructions.

Scope: the three discovery helper/components, discovery fixture/tests, and this uniquely named plan/progress report. Integration, authorization, schema/API changes, deployment and issue closure remain coordinator work.

- [x] Reproduce exact-tag aliasing and metadata loss with behavioral regressions: 80-character prefix versus oversized request, 79/80/81 boundaries, whitespace identities, encoded URL round trips, and escaped legacy metadata in actual rendering.
- [x] Preserve raw tag identity. Support nonempty textual tags up to 80 characters, including whitespace; unsupported filters produce no matches and remain visible as unavailable selections. Render every stored textual tag; unsupported tags become clearly labeled non-filterable metadata.
- [x] Verify and regress collation-equivalent slug ties, then append exact code-unit comparison. Verify and regress invalid/out-of-range dates, then share JavaScript Date validity between date sorting and card rendering; invalid dates sort last within featured groups and in both explicit date sorts.
- [x] Run focused tests, full suite, fixture render and browser root/subpath boundary checks on port 4513, Astro check/build using the shared limiter and dummy values. Stop the fixture server and record exact evidence and residual scope.
- [x] Review owned diff, commit isolated fixes, check coordinator inbox and settle the dispatch exactly once.

No nested agents, real credentials, database migration, dependencies, global style edits, or other owned files.
