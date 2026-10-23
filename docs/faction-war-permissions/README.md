# Faction war permissions

War access uses the current verified Torn faction position, projected by `/api/users/me` as `can_manage_reports` and `can_manage_payouts`. The frontend consumes those capabilities; it does not infer privilege from role names.

| Position | Saved reports/history, charts, CSV exports, saved accolades and payout outcomes | Live reports, raw queries, live accolades, imports, report/payout mutations, raw clear |
| --- | --- | --- |
| Recruit, Squire, Knight, Bondsmith | Read-only | Denied |
| Member or unknown nonempty label | Read-only | Denied |
| Commander, Lord Commander | Allowed | Allowed within session faction |
| Leader, Co-leader | Allowed | Allowed within session faction |

Role matching trims whitespace and ignores case. `coleader` is equivalent to `co-leader`; custom labels and prefix/substring matches never confer privileges. Family membership and same-faction scope remain mandatory. Commander and Lord Commander war rights do not grant guide editing or family-wide permission delegation: existing Leader/Co-leader rights and explicit guide-edit delegation remain separate.

Every privileged war handler uses fresh session authority before work. Capability discovery also requests fresh authority; simultaneous shell/island requests share only the in-flight proof for the same cookie/origin/forwarding context, with no cached result or cross-role reuse. Saved list/load/history and saved accolade paths remain available to members. Both import compatibility URLs share the protected job API. The durable worker checks the actual Torn position in its two existing identity proofs, including immediately before persistence; the transaction also locks and validates the stored session authority. A demotion cannot bypass the role gate by retaining an old browser token or an already queued import.

The war page shows members saved history and saved results. It omits manual UTC/War ID controls, live loading, imports, raw query controls and the danger area. Hidden panels settle their readiness participants without making unauthorized requests. Permission discovery errors provide a retry action and hide protected views. Identity/role changes invalidate pending live responses and captured privileged handlers while preserving exact-origin payout uncertainty fences.

`report.trust === 'legacy-unverified'` is server-owned metadata. It makes report editing/versioning/archiving and all payout actions read-only for every rank, even for an enabled eligible member row without an accepted payout. Saved exports, charts and accolades still work without a legacy source range or known outcome. Backend storage immutability is supplied by the separate legacy-storage workstream; this branch leaves its files untouched.

## Local role testing

`/dev/roles` offers all six faction ranks, Leader, Co-leader, legacy Member and actual. The default remains Leader for authenticated direct loopback development. Overrides do not alter stored authority or credentials and are disabled in production, on remote hosts, and when forwarded-host headers are present. Durable imports always verify the actual Torn rank independently of the browser-only override.

## Verification

- `npm test`: full suite, including rank matrix, real API denials and aliases, fresh demotion, stale handlers/responses, legacy no-payout UI and payout uncertainty regressions.
- `npm run check` and `npm run build`.
- `CI_TEST_DATABASE_URL=<disposable rosharan_ci URL> npm run test:db`: full real PostgreSQL sequence, including demotion at the final page transaction and existing credential/tenant/revision fences.
- `ROLE_BROWSER_EVIDENCE=/tmp/war-rank-evidence node tests/war-ranks/run-browser.mjs`: actual routes/components at `/` and `/palanaeum/`, 1440px and 320px, all ranks; verifies member saved exports/outcomes, legacy immutability, saved legacy accolades, live-accolade denial and readiness keys.
- `ROLE_BROWSER_EVIDENCE=/tmp/dev-role-evidence node tests/dev-role/run-browser.mjs`: all rank selector choices, desktop/mobile/no-JavaScript forms, development root/subpath and production override suppression.

Browser fixtures use synthetic session/storage boundaries, block external browser traffic, allocate unique loopback server ports, and manage Astro with background start/status/logs/stop. Database tests use disposable containers; no application environment, real database or active main server is used. Scoring and share floors are unchanged.

Reviewed browser evidence: [member mobile](evidence/member-mobile.png), [Commander desktop at subpath](evidence/commander-subpath-desktop.png).

## Verified run (2026-10-23)

Final `npm test`: 1,097 tests, 996 passed, 101 skipped, zero failures. Final `npm run check`: zero errors/warnings, 25 existing hints; `npm run build` passed with the existing missing `src/icons` warning. The complete `npm run test:db` sequence passed on disposable loopback port 32831; the final HTTP/PostgreSQL contract was rerun successfully after the discovery-concurrency change. The 19 session-fence PostgreSQL races passed, including the added demotion-before-transaction case. The final war browser run passed 36 cases (nine ranks × two widths × two bases), with all four war readiness keys settled; development-role browser tests also passed their root/subpath, desktop/mobile/no-JavaScript and production scenarios. All task-owned servers and the disposable CI container were stopped/removed after verification.
