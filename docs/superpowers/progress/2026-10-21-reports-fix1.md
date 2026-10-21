# Reports fix round 1 — optional member metrics (R1 / P2)

Implemented the single finding from `/tmp/rosharan-audit-completion/reviews/reports-review.md`, review commit `6b438443c525f3452270d2af668d8682284f94cc`, against original reports source/head `851ae2e2031053d6d6c9bdd6c2835ec7112fb932`. This is a scoped commit candidate for integrator Dispatch `ctx_33758696b70d`; independent scoped review follows. Apply only this fix commit on top of the original owned reports changes, not the entire branch range.

## Cause and fix

`readSnapshot` defaulted absent optional attack metrics to zero, but its subsequent generic member scan validated only values already typed as numbers. Present strings, arrays, null, booleans and objects passed through to tables or legacy accolade computation. The exact object `{bad:'object'}` was accepted, while `{toString:null,valueOf:null}` could throw an untyped `TypeError` and reach the handler's generic 500 response.

After defaulting an absent field, the same loop now requires each optional attack metric to satisfy the existing finite-number predicate, otherwise invoking the existing `ReportError(422)` path. Supplied values are never coerced. Legacy missing fields still default to zero, finite numeric values remain unchanged, and snapshot trust and payouts follow their existing behavior.

Only these files changed:

- `src/lib/report-snapshot.ts`: finite-number validation in the optional attack metric loop.
- `tests/reports/read-boundary.test.ts`: focused synthetic read-boundary regressions and controls.
- This progress record.

## Focused regression coverage

All 11 optional fields are independently exercised: `defensiveHosps`, `defensiveRevives`, `offensiveRevives`, `avgFairFight`, `avgFairFightLosses`, `retaliationHits`, `groupAttacks`, `overseasAttacks`, `chainBonusHits`, `mugs`, `stalemates`.

- Each field crossed with 10 JSON values: `{bad:'object'}`, `{toString:null,valueOf:null}`, `[]`, `[1]`, `''`, `'1'`, `'bad'`, `null`, `true`, `false`. Inputs are JSON round-tripped; rejection must be an actual `ReportError` with status 422, and the input must remain unchanged.
- Each field crossed with `NaN`, `Infinity` and `-Infinity`, plus a malformed object in a trusted snapshot.
- Each field with absence, zero, positive integer, fraction and negative finite number. Results preserve the numeric value (or default absence to zero), remain `legacy-unverified`, preserve accepted payout/history data and leave inputs unchanged. An all-fields-absent legacy case is also covered, alongside trusted numeric and spoofed-provenance controls.
- Both exact review object shapes crossed with every field through actual `ReportStore.load` and `createReportHandlers.load`. Only the storage query is a synthetic in-memory row provider; no database is opened. HTTP status must be 422, with the existing malformed-report error and matching response/body request ID, leaving the stored row unchanged.
- The existing snapshot tests remain part of the focused run, including signed round trips, faction/expiry/tamper rejection, frozen configuration/accolades, populated metrics and stable legacy accolades.

## Red / green evidence

Node: `v24.15.0`. Existing dependencies were used unchanged.

Tests were added and executed before modifying production source:

```sh
npm test -- tests/reports/snapshot.test.ts tests/reports/read-boundary.test.ts > /tmp/rosharan-reports-fix1-red.log 2>&1
```

Exit 1, summary:

```text
tests 243; pass 97; fail 146; cancelled 0; skipped 0; todo 0
duration_ms 773.685875
```

The 146 failures include 143 failing leaf cases and their three failed parent tests. Failure evidence includes `Missing expected exception (malformedReport)`, `TypeError: Cannot convert object to primitive value`, `200 !== 422` for the ordinary object and `500 !== 422` for the non-coercible object. Missing/numeric controls and existing nonfinite guards passed before the fix.

After the minimal source change, the same focused selection was rerun:

```sh
npm test -- tests/reports/snapshot.test.ts tests/reports/read-boundary.test.ts > /tmp/rosharan-reports-fix1-green.log 2>&1
```

Exit 0, summary:

```text
tests 243; pass 243; fail 0; cancelled 0; skipped 0; todo 0
duration_ms 686.31725
```

`git diff --check` also exited 0. The temporary logs are supplementary local evidence; the commands, output summaries and representative failures are recorded here durably.

## Source identity and limits

| Artifact | Git blob / SHA-256 |
| --- | --- |
| Original `src/lib/report-snapshot.ts` | Git blob `65930a24ee34cb662f6b14d6218bcda3b46ef8dd`; SHA-256 `e8522420ba8638b113b80662e5bbc1c880801161e820a9af79642e263e066508` |
| Fixed `src/lib/report-snapshot.ts` | Git blob `cc5f84f18b33a3b4511f0d4d9ddc25ce4a8890f4`; SHA-256 `8041a1dc15c7585cf003f4a3f298c94f0834573debd9a6cbb3e368e6b059ee89` |
| `tests/reports/read-boundary.test.ts` | SHA-256 `9a840ae657037c929f314177ad56cc9e9dc77e2a5785ea4faf1567db9ca989f5` |

No middleware, schema, payout logic, dependency or other product files changed. Per the task restrictions, no nested workers, real keys, network calls, user database, full suite, images, dev server, push or issue action were used. This focused result does not claim a full application typecheck, full suite, real PostgreSQL run or browser validation; independent scoped review and final composed integration remain with the coordinator.
