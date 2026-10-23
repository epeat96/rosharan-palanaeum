# Historical war-report archive migration

Migration `0005_legacy_war_archive` installs five saved reports for faction **53765**, historically **Rosharan Vanguard**. It is a committed data migration after `0004_audit_completion`, included in the Drizzle journal and the deployment migration ledger; fresh installations and tracked upgrades receive the same archive without a source dump at deployment.

The reviewed PostgreSQL 16 plain COPY backup was read from `/Users/epeat/Documents/repos/rosharan-palanaeum/backup.sql`. Its SHA-256 is `89e96b25fca6607bc3c0de8b4dde785df4338d01550f3f5b2bfb2f60081b2caa`; the original file was neither changed nor committed. `backup.sql` is excluded from Git and Docker build contexts. Only the five `public.reports` rows were selected; the global 6,466 attacks, 42 revives, zero guides and one user are not imported. Raw arrays already embedded within the saved JSON snapshots remain stored as original snapshot fields; existing read/export boundaries continue to control their presentation.

## Preserved source and enrichment

Every original JSON field is retained, including scores, shares, allocation amounts, paid flags, named payers, member identities, attacks and revives. The only snapshot enrichment is `meta.ourFactionName = "Rosharan Vanguard"`, supported by the reviewed source event faction names, plus a minimal `provenance: {version: 1, trust: "legacy-unverified"}` marker. No viewer/session identity supplies historical metadata. Independent, canonical JSON SHA-256 digests for every original snapshot and each original payout plan are committed in `tests/legacy-archive/manifest.json`; database tests remove only the documented additions before checking source digests.

Rows have fixed UUIDv5 IDs, revision 1, empty versions, no parent or archive marker, and server-owned `snapshot_trust = 'legacy-unverified'`. UUIDs use the URL namespace and the exact string `https://rosharan-palanaeum/legacy-archive/v1/{faction_id}/{name}`. The original dump contains only `created_at`; `updated_at` receives that same value, following migration 0004's historical timestamp convention. Creators and editors remain null. War outcome is `unknown`; authoritative war ID, exact selected time range, scoring provenance, acceptance time and payment timestamps remain absent. Date ranges in report names are retained as names and are not interpreted as authoritative ranges.

| Saved report | Created at (Unix seconds) | Payout budget | Stored allocations | Excess over budget |
| --- | ---: | ---: | ---: | ---: |
| The Collective Privateers 2026-09-03 to 2026-09-07 | 1788816135 | 480,800,000 | 480,800,000 | 0 |
| The Collective Privateers 2026-09-01 to 2026-09-08 | 1788833791 | — | — | — |
| SAS ELITE 2026-09-17 to 2026-09-20 | 1790024194 | 284,240,000 | 309,320,000 | 25,080,000 |
| Blood Moon Syndicate 2026-09-26 to 2026-10-01 | 1790977847 | 580,788,000 | 640,575,000 | 59,787,000 |
| The Coiled Order 2026-10-10 to 2026-10-12 | 1791922842 | 623,220,000 | 687,375,000 | 64,155,000 |

Each of the four plans has ten recipients. Every positive allocation is paid; Blood Moon Syndicate also has one unpaid recipient with zero amount and zero shares. The three budget discrepancies are historical anomalies, retained exactly without reconciling budgets or recalculating shares, scores or payments. The two Privateers snapshots have identical combat data and remain separate saved records, one with a payout plan and one without.

## Collision and deployment behavior

Use the normal deployment migration command, `npm run db:migrate`, with separately configured migration/runtime roles. No old migration is edited and no untracked schema is stamped or adopted. The new migration is one atomic SQL statement inside the existing migrator transaction; a table lock prevents writes racing collision checks.

An exact replay of an already imported row is a no-op only when ID, faction, name, original timestamps, trust, revision, unknown/null metadata, versions and enriched snapshot all match. A colliding ID anywhere, or a colliding name within faction 53765, with any difference aborts the migration transaction with PostgreSQL code `23505`. Unrelated records remain untouched, including same-name records in other factions with distinct IDs. A preexisting source-shaped row with a different generated UUID is deliberately not silently adopted: operator review is required. After reviewing and resolving a collision, rerun the normal migration; its failed ledger entry was not committed.

## Application boundary

`ReportStore` rejects replacement, version creation from a legacy parent, archive and restore for every non-server-generated row, including arbitrary preexisting legacy records. `updatePayoutLocked` checks the server-owned trust column under its report row lock before invoking any mutation callback; `applyPayoutMutation` also rejects legacy acceptance, confirmation and correction. Forged JSON provenance cannot promote storage trust. Trusted reports retain existing creation, replacement, version, archive, payout and payment-history behavior.

List/load/history remain available and faction-scoped. Loads preserve `report.trust` from the server-owned column, which is the UI read-only contract. Existing legacy read behavior supplies accolades for viewing without rewriting stored metrics or payment records. Frontend read-only presentation and report/import/raw-endpoint authorization are owned by the separate permissions/UI workstream.

## Verification

The implementation was developed with failing tests first: no archive rows existed, legacy report replacement was accepted, and legacy payout confirmations/corrections were accepted. The final checks use uniquely named, disposable PostgreSQL 16 Docker containers and dynamically assigned loopback ports; they never consume the live app database or original dump.

Focused command:

```sh
RUN_LEGACY_ARCHIVE_POSTGRES=1 node scripts/run-tests.mjs tests/legacy-archive
```

Coverage includes fresh installation through the deployment migrator, ledger replay, direct exact replay, tracked 0004 upgrade, preservation of unrelated records, source/payout digests, both Privateers rows, anomaly figures, all unknowns, cross-faction reads, collision rollback and retry with no ledger advancement, untracked-schema refusal, every legacy storage mutation, forged provenance and callbacks, and ordinary trusted operations. The database suite includes this migration test through `npm run test:db`; its normal guarded disposable fixture URL is still required. Existing report/HTTP/deployment fixture assertions were narrowed to their owned records or original baseline so archive installation does not mask unexpected writes.

Full unit, database, Astro check/build and deployment results are reported with the implementation PR. Browser integration remains a coordinator-owned check after merging the independent workstreams.

Verified on this branch before commit:

| Check | Result |
| --- | --- |
| `npm test` | 982 passed, 103 optional tests skipped, 0 failed |
| `npm run test:db` on a new ephemeral CI database | 58 passed across 20 files, 0 skipped or failed |
| Focused archive PostgreSQL and service tests | 4 passed, 0 skipped or failed |
| `node scripts/deployment-validate.mjs` | Clean/repeat deployment, runtime privileges, older tracked upgrade, untracked/checksum refusal, rollback/retry, synthetic backup/restore all passed |
| `npm run check` | 0 errors, 0 warnings, 25 preexisting hints |
| `npm run build` | Passed; existing astro-icon warning that `src/icons` is absent |

No browser server was started in this worker. All owned PostgreSQL containers were removed after verification; the existing application and unrelated project containers were left running.
