# CI production browser smoke investigation — 2026-10-13

Task `task_8b1eb5506247`, Dispatch `ctx_a07c7dc1e776`; isolated baseline `7dd7c78`. Owned files: `tests/ci/browser-smoke.test.ts` and this report. No product, package, helper, payment UI or coordinator integration file changed.

## Result and limits

The historical root failure is a Playwright navigation timeout waiting for the browser `load` event, not a proven HTTP/authentication failure. `/tmp/rosharan-orca-wave1/final-ci-root-smoke.log` records a 30s timeout at `/login`; the readiness401, malformed-Host checks, missing-credential400 and anonymous302 assertions had already succeeded. That log contains no response/resource/document-lifecycle trace, so it cannot identify which resource or browser event stalled. Concurrent runtime image/build/scan/deployment work is an environmental difference, not a demonstrated cause.

Fresh matching root and `/palanaeum/` production builds and smoke runs pass using Node22.23.3 and an isolated Postgres16 fixture. The initial root run passed; the single evidence-free retry also passed, with login trace showing200 and completion of HTML, CSS and every AuthGate/React JS module, the Google Fonts request aborted by the existing external-network guard, and no pending requests. Those traces rule out a persistent login resource/auth/base defect in these controlled runs; they cannot retrospectively identify the historical stall or prove it will never recur.

No navigation/readiness change, timeout increase, retry, assertion weakening or product fix is delivered. A reproducible product cause was not found, so a speculative fix would be inappropriate. The only test change records bounded diagnostics on failure, rethrows the original error and retains existing cleanup: document ready state, gate/input presence, up to20 island SSR flags, up to60 pending resource paths, the last60 resource completions/statuses, and the last4000 server-log characters. Browser-state capture is bounded to1s. Request headers/bodies/cookies and URL credentials/query strings/fragments are excluded; external resources expose only their origin. Server logs come only from the locally spawned dummy-credential fixture.

## Evidence

All install/build/check/test processes used `python3 /tmp/rosharan-orca-wave1/run-check.py -- ...` with the Node22 directory prepended to PATH. No dev server was started; production `dist/server/entry.mjs` processes are owned by the smoke try/finally. The build and runtime used the matching `BASE_PATH` each time.

- `npm ci --include=dev --no-fund --no-audit`: exit0,453 packages; known deprecated esbuild-kit notices. Log `ci-smoke-debug-install.log`; an initial command with an incomplete PATH failed before npm ran, then the corrected PATH invocation succeeded.
- Guarded database: `postgres://rosharan_ci:ci-only@127.0.0.1:54521/rosharan_ci`, owned `--rm` container `rosharan-ci-smoke-debug-4521`, loopback binding only, Postgres16-alpine. Migrations/idempotence:1pass/0fail, `ci-smoke-debug-migrate.log`.
- Root production build: exit0, `ci-smoke-debug-root-build.log`. Root initial smoke:1pass/0fail/0skip, `ci-smoke-debug-root-baseline.log` (2.11s test body). One controlled trace retry:1pass/0fail/0skip, `ci-smoke-debug-root-trace.log` (2.02s body).
- `/palanaeum/` production build: exit0, `ci-smoke-debug-subpath-build.log`; corresponding final smoke:1pass/0fail/0skip, `ci-smoke-debug-subpath-final.log` (2.07s body).
- Failure-diagnostic probe: a temporary owned copy held only the local CSS route without sending it to the network, and used a1s navigation timeout. It failed exactly at login `load`; `ci-smoke-debug-diagnostic-red.log` contains200/completed HTML, the pending `/palanaeum/_astro/BaseLayout.CIu6QZps.css`, `readyState=loading`, absent gate/input/islands, and the bounded local server log. The temporary file was removed in finally. This is a controlled RED of diagnostics, **not** reproduction or attribution of the historical cause; no behavior fix or permanent new regression is claimed. The fixture runtime role and report were both absent after failure cleanup.
- Final diagnostics-version root build: exit 0, `ci-smoke-debug-root-final-build.log`; root smoke: 1 pass / 0 fail / 0 skip, `ci-smoke-debug-root-final.log` (2.53s body). This validates the final instrumentation after the controlled failure probe, not an additional evidence-free retry.
- Normal full suite with explicit `NODE_ENV=development`:352total/339pass/0fail/13opt-in skips, `ci-smoke-debug-suite.log`. This does not claim the coordinator's separately enabled live-DB/browser/deployment suites ran here.
- `npm run check`:181files/0errors/0warnings/14existing hints, `ci-smoke-debug-check.log`. Production builds retain the existing optional missing `src/icons` notice; actual bundled icons pass in smoke.

All logs above are under `/tmp/rosharan-orca-wave1/`. Every actual smoke retains the separate DML-only runtime role and DDL-denial check, real fixture SQL/report charts, actual icon SVGs, anonymous/signed auth, canonical base/sidebar/snapshot routes, malformed Host resilience, retired HTTP migration route410, proxy/login throttle statuses and correlation/cache headers, and zero browser pageerrors. No real `.env`, key, database, production operation, push, merge, issue post or nested worker was used.

## References and remaining work

Read `AGENTS.md`, the dependency/integration progress reports, [Astro routing](https://docs.astro.build/en/guides/routing/), [Astro components](https://docs.astro.build/en/basics/astro-components/), and [Playwright navigation](https://playwright.dev/docs/navigations) / [goto lifecycle](https://playwright.dev/docs/api/class-page#page-goto). Astro islands hydrate separately from their server markup; the diagnostics distinguish that state without changing the existing readiness contract.

Coordinator owns cherry-pick/integration and final CI rerun. If the historical timeout recurs, the new diagnostic trace should distinguish unfinished HTML, local assets, external aborts, island hydration and an unavailable browser renderer before any behavior change is proposed. Historical causal certainty and production deployment clearance are not claimed by this worker.

## Cleanup and handoff

After both real smoke runs and the controlled failure, SQL confirmed zero fixture reports and zero `rosharan_ci_runtime` roles. Every smoke finally block stopped its standalone server; port4521 has no listener. `docker stop rosharan-ci-smoke-debug-4521` stopped and removed the exact owned `--rm` container, with no matching container or listener on54521 remaining. No dev service was created. Final `git diff --check` is clean; only the smoke diagnostic file and this report are committed. Coordinator should integrate the owned commit, rerun final CI, and use the new trace if another load timeout occurs.
