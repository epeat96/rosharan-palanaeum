# Dashboard denial classification — fix round 1

Reviewed source/base: `6d9db6359d43e257a6496faa23eed32f1f8e2b89`.
Review: `/tmp/rosharan-audit-completion/reviews/dashboard-review.md`, supplied immutable review commit `b8612d5`.
Fix and regression commit: `54cb042f0ff31f1a29ed4ff54cba8d3a6d472558`.
The separate report commit follows this fix; its exact delivery HEAD is supplied through Orca.

## Finding and correction

The adapter required JSON before examining HTTP authorization status. Empty or HTML 401/403 responses therefore threw `unavailable`, causing the service to preserve a previously successful snapshot as stale for up to its 15-minute retention bound. HTTP 401 now throws `reconnect` and HTTP 403 throws `permission` before parsing the body, allowing the existing service denial branch to clear counts and the successful-read timestamp immediately.

The sole product change is in `src/lib/dashboard-upstream.ts`. Torn JSON error-code mappings are preserved, while malformed successful responses and transient errors remain unavailable. No service/cache, limiter, membership, privacy, UI or API contract changes were needed; previous commits are preserved.

## Regression evidence

Tests inject synthetic `Response` objects into the actual adapter and service; they never call Torn or access a database. Both empty and HTML bodies are tested separately for HTTP 401 and 403. Each service regression first loads a nonzero successful snapshot, advances the clock 60,001ms past freshness, and asserts the correct denial state, null counts, null timestamp, and retained 60-second retry backoff with no extra upstream call on a repeated read. Separate adapter cases cover the same four denial combinations and malformed HTTP 200/503 bodies. Existing JSON error-code, transient stale/expiry, identity isolation, coalescing, cache eviction, concurrency, authentication and membership tests run in the same targeted selection.

Before the product edit, ran:

```text
npm test -- tests/dashboard/upstream.test.ts tests/dashboard/service.test.ts
ℹ tests 27
ℹ suites 0
ℹ pass 19
ℹ fail 8
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Exit 1, with exactly the intended failures:

```text
✖ empty HTTP 401 clears a populated snapshot and backs off in reconnect state
✖ HTML HTTP 401 clears a populated snapshot and backs off in reconnect state
✖ empty HTTP 403 clears a populated snapshot and backs off in permission state
✖ HTML HTTP 403 clears a populated snapshot and backs off in permission state
✖ upstream 401 with empty body has explicit reconnect recovery
✖ upstream 401 with HTML body has explicit reconnect recovery
✖ upstream 403 with empty body has explicit permission recovery
✖ upstream 403 with HTML body has explicit permission recovery
```

Service failures reported actual `stale` instead of `reconnect`/`permission`; adapter failures caught `Error: unavailable`. Test-name excerpts omit runner timing only.

After the minimal adapter edit, ran the identical command:

```text
npm test -- tests/dashboard/upstream.test.ts tests/dashboard/service.test.ts
ℹ tests 27
ℹ suites 0
ℹ pass 27
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Exit 0. Also ran `git diff --check`: exit 0, no output. Committed the verified source/tests with:

```text
git add src/lib/dashboard-upstream.ts tests/dashboard/upstream.test.ts tests/dashboard/service.test.ts
git commit -m 'fix(dashboard): classify HTTP denials before parsing roster JSON'
[epeat96/audit2-dashboard 54cb042] fix(dashboard): classify HTTP denials before parsing roster JSON
 3 files changed, 46 insertions(+), 2 deletions(-)
git rev-parse HEAD
54cb042f0ff31f1a29ed4ff54cba8d3a6d472558
```

## Scope and remaining work

Changed only the owned adapter, `tests/dashboard/upstream.test.ts`, `tests/dashboard/service.test.ts`, and this report. Read the original dashboard brief, implementation checklist and owner report, plus the independent finding. Orca follow-ups were checked before new-file edits and after test runs; no redirects were pending.

No whole-suite run, image/build, dev server, real credentials, external Torn network request, user DB, unowned source edit, nested worker, push, issue mutation or closure was performed. This round addresses the single delivered-code finding; independent scoped re-review follows. The review's final cross-task sessions, reports/schema/deep links, shared-budget and full-layout acceptance remain coordinator-owned integration work, without a full-application acceptance claim here.
