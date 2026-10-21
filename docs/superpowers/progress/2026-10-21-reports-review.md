# Independent reports review — #25 / #29

Review date: 2026-10-21. Verdict: **changes requested for one P2 deep-read validation gap; no payout-trust bypass or accepted-payout erasure found in the reviewed changes**.

## Scope and attribution

Immutable base `13519c71ee07f1a414746042faf461d87af26904`; reviewed owned head `851ae2e2031053d6d6c9bdd6c2835ec7112fb932`. Reviewed the task brief, original #25/#29 issue JSON, implementation report/checklist, and `/tmp/rosharan-audit-completion/reviews/reports-task.diff`, with current source and baseline comparisons. Owned commits: `0d8e42f`, `d206a04`, `352545d`, `3b09c39`, `e62f916`, `4b9793e`, `6a827f4`, `1003f9f`, `62c61cc`, `851ae2e`. Peer dependency cherry-picks are composition context, not attributed reports implementation.

This worker edited only this report. No product fixes, nested workers, dependency installation/mutation, external network, real credentials, user database, dev server, push, or issue action. The existing owner node_modules was read only to execute small synthetic probes against this review checkout's source.

## Finding R1 — P2: optional legacy member metrics bypass the deep-read guard

**Exact location:** `src/lib/report-snapshot.ts:68`–`71`, with the consequence at `:80`. The guard fills missing optional attack metrics but validates existing values only when their JavaScript type is already `number`. Objects, arrays, strings and null therefore pass for `defensiveHosps`, `defensiveRevives`, `offensiveRevives`, `avgFairFight`, `avgFairFightLosses`, `retaliationHits`, `groupAttacks`, `overseasAttacks`, `chainBonusHits`, `mugs`, and `stalemates`.

**Trigger and impact:** take an otherwise valid legacy saved report and set `attacks.members[0].defensiveHosps` to `{bad:'object'}`. `readSnapshot(report, factionId, false)` returns it successfully with `legacy-unverified` trust. The real table renders that property directly (`src/components/war/AttacksTable.tsx:184`, also `:271`), so this accepted response contains a React-invalid object child. Setting the same property to the JSON-representable `{toString:null,valueOf:null}` instead throws an untyped `TypeError` from the numeric comparison in `assignAccolades` (`src/lib/accolades.ts:311`–`318`); it does not produce the intended typed 422. Through the report handler this follows its generic 500 path. Old saves accepted arbitrary object JSON, so this is a relevant persisted-data boundary, without requiring a forged server token or new payout trust.

**Minimal fix:** after defaulting each absent optional metric to zero, require every resulting value to be a finite number and reject invalid present values with the existing `fail()`/422 path. Preserve valid legacy numeric values and absent-field compatibility; do not silently convert supplied objects or strings into metrics. Add a focused regression for both object shapes and other nonnumeric JSON primitives/arrays, alongside the existing absent-aggregation legacy case. No stored payout mutation or trust promotion is required.

**Independent evidence:** `/tmp/rosharan-reports-review-probes.cjs` transpiled the actual source in memory and used a generated one-member report with provenance/accolades removed. It called the actual `readSnapshot`; React's server renderer exercised exactly the table's `<td>{metric}</td>` child expression, not a browser or full-app run. Output:

```text
legacy object metric: accepted type=object trust=legacy-unverified
legacy object render: Objects are not valid as a React child (found: object with keys {bad}). If you meant to render a collection of children, use an array instead.
legacy coercion: TypeError status=undefined Cannot convert object to primitive value
```

Minimal source-level reproduction (use the existing valid snapshot fixture):

```ts
const legacy: any = structuredClone(validSnapshot);
delete legacy.provenance;
delete legacy.accolades;
legacy.attacks.members[0].defensiveHosps = { bad: 'object' };
const result = readSnapshot(legacy, 55523, false); // currently returns the object
legacy.attacks.members[0].defensiveHosps = { toString: null, valueOf: null };
readSnapshot(legacy, 55523, false); // currently TypeError, not ReportError(422)
```

## Per-criterion verdicts

“Reviewed pass” means source and attributed owner evidence agree; it does not mean the owner suite was independently rerun here.

| Criterion | Verdict and evidence |
| --- | --- |
| #25: live/saved accolades use the same member scores | Reviewed pass for generated snapshots: `generateSnapshot` builds metrics once, applies frozen roster names, then stores both deterministic award variants; token, cache, saved load and accolade page consume that snapshot. Owner populated round-trip and actual HTTP saved accolade evidence support this. Historical legacy reports remain explicitly unverified; R1 limits malformed legacy handling. |
| #25: outcome-only changes save the new value | Reviewed pass for backend: handler verifies the same token then applies the explicitly supplied latest outcome, leaving metric/award variants frozen. Owner handler regression checks this. React callback dependencies and current-form behavior belong to the WarReport owner and final integration. |
| #25: loading restores source interval/outcome | Reviewed pass for backend: saved load returns stored provenance and column outcome; stable historical loads use revision metadata, and named read delegates to the same store. Owner root/subpath handler and real-app HTTP reads are attributed evidence. UI form restoration remains cross-owner integration acceptance. |
| #25: explainability after future roster/config changes | Reviewed pass for new trusted snapshots: saved roster, range/war, configuration hash/version and award variants are read without consulting current roster/config. Unknown coverage is explicit rather than a completeness assertion. Legacy provenance is honestly unavailable; malformed legacy values need R1. |
| #29: duplicate names explicitly conflict | Reviewed pass: conflict-do-nothing insert, faction-scoped existing identity, explicit create/replace/version operation, source ID/revision required for replace/version, replacement keeps name and version uses a distinct reserved name. Archive does not free the name. Owner real-PG duplicate/middleware evidence supports it. |
| #29: metrics cannot erase accepted payouts | Reviewed pass: replacement reads the locked current row and rejects existing payout data (`report-store.ts:22`–`33`); payout mutation locks that same report identity and updates only the payout JSON path (`payout-store.ts:15`–`23`). Explicit version creates a separate ID and leaves the parent payout intact. |
| #29: stale concurrent saves conflict | Reviewed pass: compare revision while holding `FOR UPDATE`; replace/archive/restore increment revision and append previous data. Source inspection and owner real-PG competing distinct snapshots support this; no independent PG run here. |
| #29: dates/outcome and navigation across hundreds of entries | Reviewed pass for API: validated limit 1–100, bounded offset, literal substring search, allowlisted sort/archive filters, UUID tiebreak and has-more header. Owner 230-row PG fixture supports it. Frontend history/search/pagination usability belongs to the WarReport owner. |
| Server-generated trust, signing, expiry and faction binding | Reviewed pass: authoritative credential/roster check, exact war interval and authenticated faction, bounded event reads, bounded two-hour HS256/audience token with domain-separated secret, fresh authorized save before bounded body parsing, explicit outcome overrides. Independent synthetic controls rejected changed payload, wrong faction and expired token with 400. |
| Deep reads including legacy snapshots | **Changes requested, R1.** Required fields, duplicate IDs, groups, finite numeric values, trusted provenance/config hash and award shapes have guards, but present optional metrics remain unchecked. Store trust comes from its column even when old JSON spoofs provenance. |
| Accepted legacy/new payout history under accept/confirm/correct/replace/archive | Reviewed pass for preservation: SQL proposal rewrites provenance only, not payout; untrusted/archived reports cannot start new acceptance, while existing confirmation/correction paths remain available. All concurrent writes lock the same row; archive/restore append old data and leave current payout unchanged. Payment revisions and paymentHistory remain separately managed, and historical report revisions intentionally retain payment state as it was captured. Owner PG migration and route concurrency tests plus existing correction tests support this. Concurrent accept-versus-replace and correct-versus-archive interleavings were reasoned from the lock/update paths, not newly exercised here. |
| Recoverable archive/history and stable identity | Reviewed pass: UUID separate from name, previous revision JSON retained, archived current/historical reads allowed, no hard-delete path, restore with CAS, parent version link. Current and historical reads are faction scoped; bounded historical pages do not return full snapshot data. |
| Named compatibility/base paths/private responses | Reviewed pass within backend scope: named read remains, named delete becomes revision-required archive; documented new save contract requires coordinated UI adoption. Owner actual app root and `/palanaeum` HTTP/SSR/session/no-store evidence is attributed. Real final CSP/auth/browser composition remains integration acceptance. |

## Granted middleware hunk `6a827f4`

Reviewed the exact 11-line product addition separately from peer CSP work. At `src/middleware.ts:71`–`79`, forwarding is gated by authenticated identity, existing handler correlation header, status exactly 409 and normalized path exactly `/api/war/reports`. It permits only an object with a UUID including valid version/variant shape, nonblank name at most 200 characters, and positive safe-integer revision, and reconstructs exactly those three fields. The lookup generating these fields is faction scoped. Correlation uses the pre-existing declared response-header convention; it is not a new comparison of body requestId against header requestId, and client request headers do not supply it in these handlers.

The hunk adds no changes to anonymous routing, private caching, error redaction, import recovery, Retry-After, wrong-faction login handling, or security/CSP header policy. Extra nested fields cannot be copied by the new reconstruction. Owner middleware tests cover root/subpath, invalid identity/status/path/correlation, anonymous denial, field stripping, and actual PostgreSQL cross-faction collisions. Apply this hunk after the final CSP owner range as already coordinated; this checkout's older complete middleware is not the final CSP acceptance target.

## Evidence limits and handoff

The owner reports 41 targeted tests passing, including actual disposable PostgreSQL and actual app HTTP at root/subpath, plus a composed Astro check with zero errors/warnings. I read those tests/report and inspected the implementation, but did not repeat the owner suites, start PostgreSQL, run a browser or rerun the composed check. The narrow independent probes ran successfully on Node v24.15.0 with synthetic keys, producing the R1 counterexample and 400 rejection controls; `git diff --check` was clean before this report was committed.

No new finding was established for the server trust boundary, frozen trusted snapshots, payout preservation, CAS/history semantics or granted middleware scope. Fix R1 and perform its focused re-review; retain the other owners' WarReport/raw-pagination work, final consolidated schema migration, and real CSP/auth/browser integration as explicit coordinator acceptance gates. The proposed reports SQL must be consolidated without replacing its legacy trust reset with schema-only DDL.
