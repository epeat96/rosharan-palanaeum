# Origin-scoped payout pending barrier — R9

Task `task_9b98d07d1aa4`, dispatch `ctx_c922b1550ffd`, isolated checkout based on assembled `7dd7c78`. Coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231` owns integration and main promotion. Changes are limited to WarReport, Summary, Panel, payout-client types, targeted payout UI regressions, callback fixture adaptation in payout-parent, and this report.

Read AGENTS.md, the independent product remediation report `/tmp/rosharan-orca-wave1/review-product-remediation.md`, and committed payout UI/uncertainty progress reports. Consulted official [Astro framework components](https://docs.astro.build/en/guides/framework-components/); this contract remains inside the existing React island. Used Orca orchestration, systematic debugging, TDD, and verification workflows; no nested workers.

## Cause and correction

Panel-local busy state and duplicate gate disappeared on Raw/Summary unmount. The parent retained authoritative plans and returned-outcome reload locks, but no originating request barrier existed before ACK. A simulated server COMMIT followed by a held confirmation response reproduced two actionable old $10 links on a new Summary while the server was already paid.

The existing verified user/faction/saved-name cache now stores a pending operation token. `onPayoutBegin(origin)` synchronously validates the visible verified origin, refuses pending/reload-locked entries, increments the operation token and cache revision, and establishes the barrier before accept/confirm/correct dispatch. Summary forwards the pending state and begin callback. Panel combines the parent pending state with its local busy state and retains the existing synchronous local gate plus mount/generation guard. Raw/Summary, same-name reload and A/B/A preserve the pending cache entry; report/view navigation remains available, and B can complete its own mutation while A awaits ACK.

Every returned outcome notifies the origin with its token. Only a matching completion applies its monotonic authoritative plan and releases pending. A known 400/403 refusal releases pending without a reload lock and preserves the visible draft/retry. An ambiguous 500/network result or 409 releases pending into the existing sticky reload barrier. Mismatched/duplicate completions cannot release newer pending or clear a sticky lock. Reloads retain pending and preserve locks raised after their fetch began; earlier report snapshots cannot regress newer member revisions. Existing uncertainty classification and same-snapshot draft recovery are retained.

The coordinator's settlement follow-up exposed a second gap: after parent pending cleared, a remounted Panel rendered local old unpaid rows once before its passive snapshot effect synchronized. Both a per-render integration capture and a real React MutationObserver reproduced restored $10 hrefs after ACK. The parent-managed Panel now derives displayed rows, budget and accepted freeze directly from the authoritative parent payout in that same render. Local draft state/effects remain for unaccepted draft recovery and standalone use, so action release cannot precede rendering the acknowledged plan.

## Exact validation

All installs/tests/check/build used Node **22.23.3**, the executable on the last line of `/tmp/rosharan-orca-wave1/node22-path.txt`, explicit `NODE_ENV=development`, and the shared three-slot limiter `/tmp/rosharan-orca-wave1/run-check.py`. Dependencies installed with `npm ci --ignore-scripts`; npm reported four moderate advisories without package edits.

- Initial parent RED: `npm test -- tests/payout-ui-review/integration.test.ts`: **23 passed, 8 failed, 0 cancelled**; `/tmp/rosharan-orca-wave1/payout-pending-red.log`. A preliminary harness attempt awaited a duplicate request and cancelled eight tests; assertions were moved before that invocation, yielding the meaningful failure above.
- Initial real React RED at `PAYOUT_BROWSER_BASE_URL=http://localhost:4520`: **0 passed, 1 failed**; `/tmp/rosharan-orca-wave1/payout-pending-browser-red.log`. Expected no href before ACK, received the old Torn link ending `money=10` after confirmed simulated COMMIT and Raw/Summary remount.
- Expanded baseline mutation proof: temporarily restored the four owned production files from exact base `7dd7c78`, ran the expanded integration regressions, restored all files in `finally`: **23 passed, 19 failed, 0 cancelled**; `/tmp/rosharan-orca-wave1/payout-pending-red-final.log`. This preceded the additional settlement and revision cases.
- Settlement RED on the first barrier fix: **42 passed, 1 failed**; `/tmp/rosharan-orca-wave1/payout-pending-settlement-red.log`. Real React settlement RED: **0 passed, 1 failed**, observer captured two stale $10 hrefs; `/tmp/rosharan-orca-wave1/payout-pending-settlement-browser-red.log`.
- Final scoped GREEN: `npm test -- tests/payout-ui-review tests/payout-uncertainty tests/integration/payout-parent.test.ts`: **71 tests, 70 passed, 0 failed, 1 browser opt-in skip**; `/tmp/rosharan-orca-wave1/payout-pending-scoped-final.log`. Actual parent/Summary/Panel handlers cover all three actions before/after simulated COMMIT, remount/reload/A/B/A before ACK, duplicate synchronous gate, independently completing B, all three actions with held 500/network, known 400/403, sticky 409, stale tokens, report-fetch/outcome ordering and monotonic revision preservation. Existing draft and uncertainty regressions pass.
- Final real React GREEN: `PAYOUT_BROWSER_BASE_URL=http://localhost:4520 PAYOUT_BROWSER_SCREENSHOT=/tmp/rosharan-orca-wave1/payout-pending-browser.png npm test -- tests/payout-ui-review/browser.test.ts`: **1 passed, 0 failed, 0 skipped**, **zero page errors**, 11.89 seconds; `/tmp/rosharan-orca-wave1/payout-pending-browser-final.log`. Existing Astro fixture and actual React parent/Summary/Panel/charts/tables; dummy local API only, outside requests aborted. All accept/confirm/correct operations are held before and after COMMIT through view switches, same-report reload and A/B/A before release; links and mutations stay disabled, B stays usable, matching ACK enables only current authoritative state. Held committed 500/network confirmations retain the reload lock. MutationObserver verifies no transient unpaid href on confirmation ACK; existing draft reconciliation remains covered. Styled screenshot inspected.
- Final full suite: `npm test`: **374 tests, 361 passed, 0 failed, 0 cancelled, 13 opt-in skips**; `/tmp/rosharan-orca-wave1/payout-pending-full-final.log`.
- Final `npm run check`: **181 files, 0 errors, 0 warnings, 14 existing hints**; `/tmp/rosharan-orca-wave1/payout-pending-check-final.log`.
- Final `npm run build`: **exit 0, server build complete**; `/tmp/rosharan-orca-wave1/payout-pending-build-final.log`. Existing optional `src/icons` missing-directory notice remains.
- `git diff --check`: clean.

To reproduce npm commands, prepend Node22's directory to PATH, set `NODE_ENV=development`, and prefix each command with `python3 /tmp/rosharan-orca-wave1/run-check.py --`. Browser fixture runs from `tests/payout-ui-review/fixture` using `../../../node_modules/.bin/astro dev --background --port 4520`. Checked `astro dev status` and `astro dev logs`; `astro dev stop` stopped owned PID **41311**, and final `astro dev status` returned **No dev server is running**.

## Reviewed production blob mapping

| Path | Final Git blob |
| --- | --- |
| `src/components/WarReport.tsx` | `4f6ca01a81e64bad7c82ac0a35b532daee2ebd15` |
| `src/components/war/WarReportSummary.tsx` | `4ea00aadcefe9022abeb8e9e80024e3e3575a1f1` |
| `src/components/war/PayoutPanel.tsx` | `1d194fdb2db9df7781d40970fd4b09051cb1c61c` |
| `src/lib/payout-client.ts` | `2b1e85c866af68385e25c1d64e0b4e70e9cafb36` |

## Limits and remaining ownership

This is the authorized frontend cache barrier within the mounted WarReport parent. No backend reservation, schema, session-wide/full-page architecture, full-page/tab persistence, real Torn transfer, production operation, real environment/key/data, push, merge, issue post or external channel was used. The payout-parent fixture edits adapt to the new begin/token callback shape without changing existing assertions; other shared fixtures and CI/browser-smoke helpers are untouched.

The full suite skips opt-in production browser, disposable Postgres migration/transaction/restore/report/payout, Docker secret, live Astro and responsive roster/admin fixtures; the payout React browser skip was separately exercised as recorded above. No live PG or rebuilt container/image acceptance is claimed here. Independent product review, final integrated Node22/live-PG/runtime/image/subpath validation, rollback tag, squash and promotion remain coordinator-owned; no blanket completion of all audit issues is asserted.
