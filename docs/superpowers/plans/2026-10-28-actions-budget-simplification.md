# Actions budget simplification implementation plan

> **For agentic workers:** Use superpowers:executing-plans for this approved inline execution; the coordinator owns independent review and integration. No nested workers.

**Goal:** Keep useful CI and release security checks while reducing artifact storage for this hobby project within existing GitHub included usage, with no paid allowance.

**Architecture:** Keep building, identifying, attesting and scanning both OCI targets in-job. Upload six explicit JSON reports per target for seven days; upload `image.tar` separately for one day only when a default-false boolean manual input is true. Isolate concurrency by workflow, event and ref, giving each manual run its own group.

**Tech stack:** GitHub Actions YAML, existing immutable Actions/container pins, Node's test runner, existing lockfile YAML parser, actionlint.

**Spec:** The coordinator's approved dispatch task `task_fc285b993380` (base `b802e4dce6798cc78422e48fa83723bd58d6b65c`); this document combines design and implementation checklist as requested.

## Constraints and decisions

- Preserve build, secret scan, production dependency audit, both root/subpath browser and Postgres checks, SBOM, provenance, identity, vulnerability scan and fail-closed security policy. No path filters.
- Keep action and container pins unchanged. No app/schema/dependency changes, credentials, live artifact deletion, billing changes, pushes, PRs, merges or main mutations.
- Explicit report paths are safer than directory uploads or broad exclusions: future large files cannot silently enter default artifacts. Missing reports still fail when none exist; `always()` attempts partial report capture after build/scanner/policy failures.
- Archives are manual opt-in, default false, independent of success so available failure evidence can also be requested. Reports remain independent of this input.
- Automatic supersession uses separate event/ref groups; manual groups include `run_id`, preventing pending as well as running manual cancellation. Manual `cancel-in-progress` is false.
- Runtime reuse is deferred: the release build exports a provenance-bearing OCI archive, whereas the route probe uses a Docker-loaded image. A conversion or multiple-export change requires separate real Docker identity/provenance/smoke verification; retaining the current cached second export is the narrow, lower-risk choice here.
- Existing live audit: 53 runtime plus 53 migration archives, 12.96 GiB; 53 other reports about 42 KB. New retention settings do not clean old artifacts; coordinator/operator owns cleanup decisions.
- Repository changes reduce usage but cannot guarantee account billing limits. Future infrastructure/features must fit included usage without a paid allowance.

## Review focus

- Automatic events with absent or unexpected input values must never upload images.
- Manual false/default and true must separate report versus image behavior for both targets.
- Scan/policy failures must still attempt report capture without converting job failure to success.
- Concurrent PR, push, schedule and manual runs must not cancel across events/refs/manual run IDs.
- Extra archive/cache/nested files must never enter explicit report uploads.

## Implementation checklist

### Task 1: Workflow policy and focused regression coverage

**Files:** `.github/workflows/release-security.yml`, `.github/workflows/build-input-updates.yml`, `tests/ci/artifact-policy.test.mjs`.

- [x] Write YAML-parsed contract tests and synthetic file/event fixtures covering upload selection, event/input/status gates, retention, concurrency and preserved security/CI checks.
- [x] Run `node --test tests/ci/artifact-policy.test.mjs` against the old workflows; expect failures for missing manual input/concurrency and directory/retention policy.
- [x] Implement default-false manual archive upload, six explicit report paths, seven-day report retention, one-day archive retention and event-safe concurrency.
- [x] Run the focused regression test; expect zero failures. Run actionlint against all workflows; expect exit 0.

### Task 2: Documentation and completion evidence

**Files:** `README.md`, this plan, `docs/superpowers/progress/2026-10-28-actions-budget-simplification.md`.

- [x] Document the no-extra-spend policy, opt-in operation, retention, remaining old artifact cleanup and billing limitation; preserve security guidance.
- [x] Run focused workflow/build-trust/CI safety checks using synthetic fixtures only, plus `git diff --check`; record exact totals and exit codes. Avoid broad app suites and Docker rebuilds per dispatch.
- [x] Re-read coordinator mail, review the final diff, commit all owned changes and report base/head, files, test evidence and deferred runtime reuse to coordinator.

## Execution notes

- Already in the assigned isolated Orca worktree on `epeat96/actions-budget-simplification`, clean at the supplied base. User selected execution and coordinator-managed reviewer approval; no additional design approval is required.
- Independent review and integration remain coordinator-owned. Validation is local; a hosted Actions run is needed to confirm artifact uploads on GitHub.

- Final focused validation: 33 passed, 0 failed, 3 Docker-only skips (36 tests); actionlint 1.7.12 and `git diff --check` exited 0. See the completion report for exact commands, RED/GREEN evidence and remaining hosted review gates.
