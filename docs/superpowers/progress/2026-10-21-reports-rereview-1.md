# Reports R1 scoped re-review

Date: 2026-10-21. Verdict: **CLEAR**. The optional-metric validation fix closes original finding R1 (P2); no actual defect was established in this scoped change.

## Immutable scope

- Base: `851ae2e2031053d6d6c9bdd6c2835ec7112fb932`.
- Reviewed fix: `b4c678ed72c87e6cab354229ae82cdcb2053a783`, whose parent is exactly the base.
- Original review: `6b438443c525f3452270d2af668d8682284f94cc`, also supplied as `/tmp/rosharan-audit-completion/reviews/reports-review.md`.

Reviewed the complete three-file diff: the optional-field guard in `src/lib/report-snapshot.ts`, new `tests/reports/read-boundary.test.ts`, and the owner's fix report. Product code changes are confined to the existing optional-metric loop. This review does not reopen the whole reports feature or certify candidate integration/whole-app production behavior.

## Finding disposition

**R1 — resolved.** At reviewed head `src/lib/report-snapshot.ts:68–73`, all and only the existing 11 optional attack metrics are checked: `defensiveHosps`, `defensiveRevives`, `offensiveRevives`, `avgFairFight`, `avgFairFightLosses`, `retaliationHits`, `groupAttacks`, `overseasAttacks`, `chainBonusHits`, `mugs`, and `stalemates`. The independent probe compared this exact ordered list with the immutable source and asserted 11 distinct fields.

The loop first defaults missing/undefined values to zero, preserving the old compatibility behavior, then requires the existing `finite` predicate (`typeof value === 'number' && Number.isFinite(value)`, line 23). Present strings, arrays, null, booleans and objects therefore reach `fail()` (line 21), which throws an actual `ReportError(422)`, before legacy accolade calculation (line 83). Neither the ordinary object nor the non-coercible object reaches rendering or numeric comparison. Finite numeric values remain unchanged; no coercion is introduced.

`readSnapshot` clones before defaulting (line 55), so valid and rejected inputs remain unchanged. The change does not touch trust assignment, signing, save authorization, payout handling or storage writes. Legacy storage trust still overrides spoofed JSON provenance, and accepted payout/history data survives successful reads.

## Independent evidence

The probes used source files exported byte-for-byte with `git show <exact-commit>:<path>` into `/tmp/rosharan-reports-rereview1/{base,fixed}`. Existing owner dependencies were reused read-only through symlinks in those temporary exports; no dependencies were installed or modified. Both runs used Node `v24.15.0`, an empty inherited environment via `env -i`, synthetic records/actors/secrets, and a global fetch function that throws if invoked.

`/tmp/rosharan-reports-rereview1/probe.mts` exited 0:

```text
exact fields=11; typed 422/nonmutation controls=374; finite numeric compatibility=66; all-absent and trust/payout controls=PASS
real ReportStore.load + handler HTTP 422=462 (all fields/JSON values; current ID, name, historical); query-only synthetic I/O; rows unchanged
immutable base discrimination: ordinary object accepted; non-coercible object TypeError; fixed both typed 422=PASS
PASS: focused independent probes; no owner suite rerun
```

The 374 rejection cases cross each field with 14 JSON values plus `NaN`/positive and negative infinity, in both legacy and trusted snapshots. JSON values were `{bad:'object'}`, `{toString:null,valueOf:null}`, `{valueOf:0}`, `[]`, `[0]`, `[0,1]`, empty string, `'0'`, `'0.5'`, tab string, `'NaN'`, null, false and true. Each rejection must be `instanceof ReportError` with status 422 and preserve its input. Numeric controls cover zero, negative zero, negative fraction, positive fraction, `Number.MIN_VALUE` and `Number.MAX_VALUE`; an additional all-fields-absent control checks zero defaults, payout preservation and unchanged input.

The 462 HTTP cases cross every JSON value and field with current ID, named and historical loads. They execute the actual `ReportStore.load` (`report-store.ts:58–68`), `readSnapshot`, and `createReportHandlers.load`/`loadName` with the real error guard (`report-handler.ts:24–33,63–64`). Only `pool.query` is synthetic: it asserts faction-scoped SQL and exact ID/name/revision parameters and returns a JSON-shaped row. Each case requires exactly one read, HTTP 422, the malformed-report error, matching body/header request IDs, and an unchanged storage row. This exercises application code at the store/load-handler boundary, without claiming PostgreSQL or actual HTTP-server coverage.

`/tmp/rosharan-reports-rereview1/compat.mts` separately exited 0:

```text
PASS: 9 real store/handler HTTP 200 compatibility controls (all missing, mixed finite numbers, spoofed provenance; ID/name/historical), payout and storage rows unchanged
```

These controls verify successful serialized responses through the same real store/handler paths for all optional metrics missing, mixed finite metrics, and trusted-looking JSON in legacy storage. All remain `legacy-unverified` and retain payout data.

Run each probe with:

```sh
env -i PATH=/usr/bin:/bin /Users/epeat/.nvm/versions/node/v24.15.0/bin/node --import /Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-reports/node_modules/tsx/dist/loader.mjs /tmp/rosharan-reports-rereview1/probe.mts
env -i PATH=/usr/bin:/bin /Users/epeat/.nvm/versions/node/v24.15.0/bin/node --import /Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-reports/node_modules/tsx/dist/loader.mjs /tmp/rosharan-reports-rereview1/compat.mts
```

The temporary probes are supplementary local artifacts; the matrix, actual output and source locations above are the durable review evidence. Probe SHA-256: `f2e1cd96f1a7415085086c6b1884e835da1b1e8b83bb94d8967cadff30c0a40a`; compatibility probe SHA-256: `7378b2835818c0b2b36f5426ff90e67b7db52bee6d50a33aa46c15d9a8678074`. Fixed snapshot source SHA-256: `8041a1dc15c7585cf003f4a3f298c94f0834573debd9a6cbb3e368e6b059ee89`, Git blob `cc5f84f18b33a3b4511f0d4d9ddc25ce4a8890f4`; base source SHA-256: `e8522420ba8638b113b80662e5bbc1c880801161e820a9af79642e263e066508`.

## Attribution and limits

The owner's report records 243/243 passing tests for `snapshot.test.ts` and `read-boundary.test.ts`, with prior red evidence. I inspected the committed tests and report; I did not rerun that owner selection or the full suite. The independent immutable-base counterexamples establish discrimination, and the independent fixed-source probes establish the outcomes described above. `git diff --check` passed for the reviewed commit range and this report before commit.

Only this report was edited. No product changes, nested agents, user environment/configuration/keys/database access, external requests/recipients, dev server, push or issue action were used. Candidate integration, real PostgreSQL, actual server/browser behavior and whole-app production checks remain separate coordinator acceptance work; no further R1 fix is requested.
