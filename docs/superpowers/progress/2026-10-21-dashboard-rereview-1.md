# Dashboard scoped fix re-review — round 1

Reviewed 2026-10-21. **Verdict: ADDRESSED.** The baseline non-JSON HTTP authorization finding is corrected; no new critical or important breakage was found in the scoped fix diff. This is not final whole-application acceptance.

## Scope and immutable evidence

- Baseline finding: supplied immutable review `b8612d5`, read from `/tmp/rosharan-audit-completion/reviews/dashboard-review.md`.
- Source base: `6d9db6359d43e257a6496faa23eed32f1f8e2b89`.
- Fix: `54cb042f0ff31f1a29ed4ff54cba8d3a6d472558`.
- Reviewed delivery HEAD: `44f09ee19000d8b204ef156aca3d254fabea44f8`.
- Read `/tmp/rosharan-audit-completion/reviews/dashboard-fix1-task.diff`, the actual base-to-fix diff and `docs/superpowers/progress/2026-10-21-dashboard-fix1.md`. Inspected only the changed adapter/tests and the service/import context needed to assess this finding; no whole-app audit was performed.
- `git diff --exit-code 54cb042f0ff31f1a29ed4ff54cba8d3a6d472558 44f09ee19000d8b204ef156aca3d254fabea44f8 -- src tests` exited 0 with no output: delivery adds no source/test change beyond the fix.

## Finding disposition

`src/lib/dashboard-upstream.ts:10–11` now throws `DashboardSourceError('reconnect')` for HTTP 401 and `DashboardSourceError('permission')` for HTTP 403 before `response.json()` at line 13. Thus an empty, HTML, malformed or unreadable denial body cannot divert a known HTTP denial into `unavailable`. HTTP status deliberately takes precedence over body error codes, as required by the baseline finding; the previous combined conditions could give a contradictory HTTP 403 / JSON reconnect code the reconnect label.

The existing service catch at `src/lib/dashboard-service.ts:66–68` receives those exact error kinds and clears both populated counts and the successful-read timestamp. Its unchanged cache view cannot serve cleared counts; its retry deadline remains 60 seconds. The adapter still checks all existing Torn JSON reconnect codes `[1, 2, 10, 13, 18]`, permission codes `[7, 16]`, then other errors/non-OK responses as unavailable. Malformed successful/transient JSON still enters the same unavailable catch. There are no service/cache identity, stale-age, concurrency, backoff, limiter or UI edits in this fix.

The added owner tests cover empty and HTML 401/403 directly and through a nonzero cached service snapshot, with null counts/timestamp and repeated-read backoff assertions. The owner report records eight intended failures before the change and 27/27 targeted tests passing afterward; these are **owner evidence**, not rerun here. The added malformed 200/503 tests support preservation of the transient parse-failure path.

## Independent novel denial probe

Ran the actual delivery adapter and service under Node `v24.15.0`, using only injected synthetic responses and a controlled clock. No owner test suite was rerun. This worktree has no `node_modules`; a temporary Node resolve hook resolved extensionless local TypeScript imports and reused the existing sibling `../audit2-dashboard/node_modules` packages. Native `--experimental-transform-types` executed the local source, with no adapter/service/permission stubs or source rewrites; global `fetch` was replaced with a throwing guard before importing product modules. No packages were installed, network request made or DB opened.

Exact invocation, exit 0:

```text
node --experimental-transform-types --disable-warning=ExperimentalWarning /tmp/dashboard-rereview-1-probe.mjs
```

Probe SHA-256: `593e5d73d6178c3404f36fa5a5531773c42ed949c45f7822215300f002ec1a12` (temporary review artifact, not a repository edit).

For each status/body pair the probe:

1. Loaded a synthetic Hospital/Online member, asserting counts `{ members: 1, online: 1, hospitalized: 1 }`.
2. Advanced 60,001ms; returned an actual empty/HTML `Response` whose `json` getter throws and counts any access. Six concurrent service reads had to share the single denial fetch, return reconnect/permission, null counts, null timestamp and a retry deadline 60,000ms later. Asserted zero JSON getter accesses and two total fetcher calls including the successful warmup.
3. Advanced 59,999ms and asserted an identical cached denial with no extra fetch. At the exact retry boundary injected malformed HTML HTTP 503 and asserted unavailable with counts/timestamp still null, proving old data cannot resurrect after denial.
4. Advanced another 60,000ms and injected success, asserting fresh nonzero counts and the new successful timestamp, with four total fetcher calls.
5. Separately asserted all eight JSON code mappings (`1, 2, 10, 13, 18, 7, 16, 5`) using HTTP 200 synthetic JSON responses and the actual `DashboardSourceError` class.

Exact stdout:

```json
{"status":401,"format":"empty","jsonReads":0,"concurrentReaders":6,"callsAfterDenial":2,"cleared":true,"transientDidNotResurrect":true,"recovered":true}
{"status":401,"format":"HTML","jsonReads":0,"concurrentReaders":6,"callsAfterDenial":2,"cleared":true,"transientDidNotResurrect":true,"recovered":true}
{"status":403,"format":"empty","jsonReads":0,"concurrentReaders":6,"callsAfterDenial":2,"cleared":true,"transientDidNotResurrect":true,"recovered":true}
{"status":403,"format":"HTML","jsonReads":0,"concurrentReaders":6,"callsAfterDenial":2,"cleared":true,"transientDidNotResurrect":true,"recovered":true}
{"jsonErrorMappingsChecked":8,"passed":true,"networkCalls":0}
```

## Remaining gates and boundaries

The baseline's integrated sessions/auth-switch and revocation checks, reports/schema/migrations and report/guide destinations, shared budgets, strict CSP, full layout/build and root/subpath mobile acceptance remain pending coordinator-owned work. These are unchanged integration gates, not new findings against this fix. No full-application success, issue closure or release readiness is asserted.

Only this report is changed and committed. No product edit, nested agent, network, real key, DB, dev server, push or issue mutation was performed. Orca follow-ups were checked after the probe and before creating this report; no redirects were pending.
