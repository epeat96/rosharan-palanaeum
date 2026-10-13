# Dependency and CI completion report — 2026-10-13

Baseline: `01cebd035f44531e229feb36491a5759eaacaa05`; branch: `epeat96/audit-03-dependencies`.

## Delivered

- Upgraded Astro 7.1.4 → 7.3.8 and @astrojs/node 11.0.2 → 11.1.7 within their existing majors, raising package minimums; refreshed compatible direct/transitive lock resolutions. @astrojs/react stays major 6 (6.0.6), React/ReactDOM stay major 19 (19.3.0), Recharts stays 3.10.1. No forced major migration or npm overrides.
- Shared `npm test` recursively discovers `.test.ts`, `.test.tsx`, `.test.js`, `.test.mjs`, `.test.cjs` under `tests`, excludes helpers/hidden directories/symlinks, supports directory/file selections, and fails for empty/missing selections or failing child tests. Uses Node22-compatible native test runner plus existing tsx; no shared test configuration required from other workers.
- Scripts: `check`, `verify` (check/test/build), `audit:prod` (moderate-or-higher production findings fail), `test:db`, `test:smoke`, and coordinator-requested `db:migrate` alias for deployment-owned `scripts/deployment-migrate.mjs`.
- PR/push/manual CI: clean installation, audit, Astro check, discovered tests, production build. Separate root/subpath matrix runs real committed Postgres migrations against Postgres16 services, installs Chromium, builds, and exercises production standalone Node servers. No repository secrets, real Torn keys, external browser network traffic or production database credentials.
- Weekly/manual production audit and weekly npm/GitHub Actions Dependabot. No advisory suppression allowlist. Workflows use read-only contents permissions, concurrency cancellation and timeouts.
- Disposable DB guard accepts only local `rosharan_ci` databases with literal dummy `rosharan_ci:ci-only` credentials and no query/hash overrides. Explicit integration scripts reject missing configuration instead of silently skipping; default `npm test` skips DB/browser checks until requested. Optional `CI_MIGRATIONS_FOLDER` supports coordinator-authorized cross-stream validation without copying migrations.

## Commits and changed files

- `89bdbd831b7d9483e7bd6fc4f1036bd511d2ee13`: dependency patches/shared runner and initial integration guard/test.
- `f1f6faca62eb7ea7062b4bcbb7f15f73471837c9`: sequentially synchronized Playwright lock (initial overlap was detected by fresh npm ci; corrected lock passed clean install).
- `2143890ade75dd288b1bab08ca165fef90e75c97`: final PR/audit/Dependabot workflows, disposable browser/DB harness and explicit integration commands.
- The report-only commit is recorded by the accompanying worker_done and branch HEAD.

Changed files: `package.json`, `package-lock.json`, `scripts/run-tests.mjs`, `.github/workflows/ci.yml`, `.github/workflows/dependency-audit.yml`, `.github/dependabot.yml`, `tests/ci/runner.test.ts`, `tests/ci/database-safety.test.ts`, `tests/ci/migrations.test.ts`, `tests/ci/browser-smoke.test.ts`, `tests/helpers/dependencies-database.ts`, `tests/helpers/dependencies-integration.ts`, `docs/superpowers/plans/2026-10-13-dependencies.md`, this report. `tsconfig.json` required no change. No application, Docker, global style, environment or database migration file was edited.

## Security result and reachability

Baseline `npm audit --omit=dev --json`: 9 affected package names (1 critical, 7 high, 1 moderate). Updated `npm run audit:prod`: **0 vulnerabilities**; no production exception is deferred. Audit is a snapshot of the registry advisory data, not proof of absence of all vulnerabilities.

| Package/path | Patched lock resolution | Reachability analysis at baseline |
| --- | --- | --- |
| @astrojs/node → Astro standalone request handler | 11.1.7 | Host headers directly reach the configured standalone adapter; availability defect was relevant. Malformed Host smoke verifies a normal 401 response and a subsequent healthy request. Patched Astro falls back to a server-controlled origin instead of trusting malformed Host. |
| Astro base-path handling | 7.3.8 | Non-root BASE_PATH is supported. Existing middleware only sets headers and does not perform pathname authorization, so the specific middleware-bypass prerequisite was not established at baseline; routing integrity still matters. `/palanaeumX/api/users/me` must return 404 while valid-base route returns 401. [Advisory](https://github.com/advisories/GHSA-376h-93r7-7g6f). |
| Astro → Sharp image optimization | Astro 7.3.8 / sharp 0.35.5 | No `astro:assets` imports or untrusted image upload/AVIF processing was found in src; remote exploit input was not established. Both AVIF/libheif and librsvg package findings are patched regardless. [Astro advisory](https://github.com/advisories/GHSA-26w7-cxv4-gfx2). |
| Astro and @astrojs/react → devalue | 5.9.4 | Framework serialization is present; no app devalue imports or Astro Actions/Svelte integrations found. Direct adversarial parse/uneval/shared-memory inputs were not demonstrated. All seven reported devalue advisory ranges are cleared. |
| Astro → http-cache-semantics | 4.3.0 | Framework image caching dependency exists; app-specific max-stale shared-cache handling was not found. Patched rather than relying on unproven non-reachability. |
| @astrojs/react → internal-helpers → js-yaml | 4.3.2 | Configuration parsing dependency exists; untrusted YAML uploads/runtime YAML parser use not found. Both omap and empty-merge CPU advisories cleared. |
| sanitize-html → postcss → nanoid | 3.3.20 | Guide sanitization uses sanitize-html; app does not import nanoid or invoke the zero-size custom-generator path. Patched. |
| Astro/internal-helpers → smol-toml | 1.9.1 | Framework/config parsing dependency; no direct app TOML inputs found. Patched quadratic parse advisory. |
| Astro/magicast/svgo and Tailwind/sanitize-html → source-map-js | 1.2.2 | Build and sanitization dependency chains exist; no app indexed source-map consumer for untrusted offsets found. Patched. |

Full `npm audit --json` still reports **4 moderate dev-only package paths for one underlying advisory**: `drizzle-kit@0.31.11 → @esbuild-kit/esm-loader@2.6.5 → @esbuild-kit/core-utils@3.3.2 → esbuild@0.18.20`, [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99). Its prerequisite is serving through the affected esbuild development server; CI/migration fixtures do not start that server, and the standalone production graph resolves esbuild 0.28.2. We did not prove every optional local drizzle-kit Studio path unreachable. npm's offered fix is a downgrade to drizzle-kit 0.18.1; it was not applied because it changes migration tooling semantics. Development exception review expires **2026-11-13**: investigate supported upstream removal/patch of deprecated esbuild-kit, and validate migration generation before adopting an override or tooling change. This is explicitly outside the zero-production-findings claim and is not silently suppressed in a full audit.

## Verification evidence

All npm installation, Astro check/build and browser checks use the supplied `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- ...` semaphore wrapper. Local default runtime is Node24.15.0; compatibility verification also uses Node22.23.3 via `npm exec --yes --package=node@22 -- ...`.

- Baseline and updated `npm ci --include=dev --no-fund --no-audit`: pass; updated clean installation adds 453 packages. Deprecated esbuild-kit notices remain dev-only.
- Runner regressions initially fail with missing runner, then pass; guard regressions initially fail with missing helper, then pass. Meaningful checks cover nested TS/JS, helpers excluded, empty/missing paths, selected streams/files, child failure propagation and credential rejection before connecting.
- `npm run audit:prod`: pass, 0 vulnerabilities. Full audit: 4 moderate dev-only paths described above; no high/critical findings.
- `npm run check`: pass, 0 errors / 0 warnings / 26 existing hints; final scaffold checked successfully (67 files at that checkpoint).
- `npm test`: local default integration tests skip as designed; Node22 compatibility run passes discovered unit tests with DB/browser skipped.
- `DATABASE_URL=postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci JWT_SECRET=ci-only-disposable-jwt-secret-000000000000 BASE_PATH=/ npm run build`: pass. Known astro-icon notice for missing optional `src/icons` persists; bundled game-icons are tested in the browser.
- First disposable `CI_TEST_DATABASE_URL=postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci npm run test:db`: correctly fails `42P16` in baseline migration0001 (`name` remains primary key when NOT NULL is dropped). Reported to coordinator and deployment owner; no bypass/skip added.
- Repaired-history validation uses `CI_MIGRATIONS_FOLDER=/Users/epeat/orca/workspaces/rosharan-palanaeum/audit-01-deployment/drizzle` with the same disposable URL: pass, 1/1 migration test, expected tables/columns and journal count, idempotent second migrate. Validated repair0001 SHA256 `deab0d0eb8dd62e0e3ec4917df9a50062d122329cd254d83f58ba491fc21277e`; this was a deployment-owned working-tree artifact at validation time, not copied/cherry-picked into this branch. CI's default `./drizzle` remains dependent on integrating that repair.
- Root Chromium `CI_TEST_DATABASE_URL=postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci BASE_PATH=/ CI_SMOKE_PORT=4503 npm run test:smoke`: pass, 1/1. Checks empty-credential login rejection without Torn, anonymous gate, signed dummy session, base-aware navigation, two real charts with bars from seeded DB report, bundled game-icon SVGs, malformed Host resilience and absence of browser page errors. Initial harness wrongly expected malformed Host 400; inspecting patched adapter established expected 401 fallback and corrected the assertion.
- YAML parse of all three .github files: pass. `git diff --check`: pass. GitHub Actions itself cannot run until coordinator publishes/integrates; local commands verify the underlying jobs.

## Issue accounting and integration criteria

**#9:** all audited production direct/transitive package findings are patched; fresh install/check/build and actual auth/icon/chart/adapter smoke receive verification. Final root/subpath evidence is recorded below. Coordinator should re-run CI after integrating deployment migrations and all app streams before closing the issue.

**#40:** bounded CI/test infrastructure, isolated committed-migration validation, production auditing, Dependabot, and root/subpath smoke are delivered. This stream does **not** claim full #40 coverage: cross-faction/member/admin route matrices, chain/rank/zero/accolade metric fixtures, duplicate-import counts, failed payout saves and stale revisions belong to the other implementation streams. Coordinator must account their integrated regressions and observe a complete passing CI run before marking #40 fully resolved.

No push/PR/merge/issue action was taken. Browser servers are owned and stopped by finally blocks; disposable container cleanup is recorded in final evidence. No dev server was started, so Astro background dev-server management was unnecessary.

## Final combined local evidence

- `DATABASE_URL=postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci JWT_SECRET=ci-only-disposable-jwt-secret-000000000000 BASE_PATH=/palanaeum python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npm exec --yes --package=node@22 -- npm run build`: **pass**, Node22.23.3 production subpath build.
- `CI_TEST_DATABASE_URL=postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci CI_MIGRATIONS_FOLDER=/Users/epeat/orca/workspaces/rosharan-palanaeum/audit-01-deployment/drizzle CI_BROWSER_SMOKE=1 BASE_PATH=/palanaeum CI_SMOKE_PORT=4503 python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npm exec --yes --package=node@22 -- node scripts/run-tests.mjs`: **10 tests passed, 0 failed, 0 skipped**, including real browser/database integration, repaired migration idempotence, actual chart bars/icon SVGs, signed/anonymous auth, base navigation and prefix-lookalike404, Host resilience and missing-config rejection.
- Package manifest/lock root dependency declarations match; Git diff whitespace check passes.
- `docker stop rosharan-ci-dependencies-4503`: **pass**; the owned `--rm` container is removed. Each browser run's finally block stopped its standalone server. No dev server was started.

- Final `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npm exec --yes --package=node@22 -- npm run check`: **pass**, 67 files, 0 errors / 0 warnings / 26 hints, including final CI test/helper additions.
- Final `lsof -nP -iTCP:4503 -sTCP:LISTEN` and filtered `docker ps --all`: no owned server listener or disposable container remains.
