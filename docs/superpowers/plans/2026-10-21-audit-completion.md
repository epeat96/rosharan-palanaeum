# Audit completion implementation plan

**Goal:** Complete all 22 currently open audit issues, including newly created #58/#59/#60, through supervised Orca workers and independent review.

**Authority:** The user approved execution and parallel worktrees on 2026-10-21. The prior review plan is the accepted intent; exact original issue acceptance criteria are preserved in `docs/superpowers/specs/2026-10-21-issue-contracts.json`.

**Architecture:** Retain Astro SSR + React islands + Drizzle/PostgreSQL and single-instance bounded Torn access. Use revocable server-side sessions with encrypted upstream credentials, durable DB-backed import jobs, trusted versioned report snapshots, and accessible mobile-first workflows. No production deployment or real game transfer is part of implementation validation.

## Global constraints

- Preserve family-wide shared guides and the existing documented leadership permission-management policy; scope reports/payouts/import ownership to authenticated faction.
- No raw key in browser persistence, JWT/cookie payloads, job rows or logs. Add independent production encryption-key validation and operator rotation guidance.
- Preserve accepted payout history, revision/conflict/uncertain-outcome locks; opening Torn never implies payment confirmation.
- Root/subpath routing, no-store private content, auth-before-DB, bounded/allowlisted upstream requests and truthful partial-import recovery remain required.
- No app data mutations or migrations against existing development/production DB; disposable fixtures only. Never access/copy the user's .envBU.
- Dev server lifecycle is `astro dev --background`, status/logs/stop. Unique per-track ports are in the task briefs.
- Task owners commit their scoped implementation, tests and report; coordinator integrates and dispatches separate reviews. No worker pushes, deploys, merges main or closes issues.
- Common interfaces: session owner exports `getRequestTornKey(request): Promise<string|null>` and `requireFreshUserAuth(request): Promise<UserAuth|null>`; body owner exports `readJsonBody(request,{maxBytes,timeoutMs?}): Promise<unknown>` with typed safe status errors; security-event owner exports allowlisted `recordSecurityEvent(event): Promise<void>`.
- Schema owners edit only their allocated existing table blocks or isolated schema modules, and supply `drizzle/pending/<track>.sql` proposals. Do not independently generate migration journal/snapshots. Integration will generate/review a consolidated migration against the final exported schema, then test fresh and restored disposable databases.
- Heavy whole-suite tests and Docker image builds are coordinator-scheduled; initial workers run targeted tests and cheap checks. No shared node_modules mutation.

## Parallel tasks

- [ ] **sessions** — issues #11, #12, #38, #45; exact ownership and observable acceptance: [sessions](../specs/2026-10-21-tasks/sessions.md).
- [ ] **imports** — issues #19, #28; exact ownership and observable acceptance: [imports](../specs/2026-10-21-tasks/imports.md).
- [ ] **reports** — issues #25, #29; exact ownership and observable acceptance: [reports](../specs/2026-10-21-tasks/reports.md).
- [ ] **api-contracts** — issues #15, #46; exact ownership and observable acceptance: [api-contracts](../specs/2026-10-21-tasks/api-contracts.md).
- [ ] **guides** — issues #36; exact ownership and observable acceptance: [guides](../specs/2026-10-21-tasks/guides.md).
- [ ] **mobile-design** — issues #31, #32, #33, #34; exact ownership and observable acceptance: [mobile-design](../specs/2026-10-21-tasks/mobile-design.md).
- [ ] **war-ui** — issues #30; exact ownership and observable acceptance: [war-ui](../specs/2026-10-21-tasks/war-ui.md).
- [ ] **dashboard** — issues #39; exact ownership and observable acceptance: [dashboard](../specs/2026-10-21-tasks/dashboard.md).
- [ ] **audit-events** — issues #59; exact ownership and observable acceptance: [audit-events](../specs/2026-10-21-tasks/audit-events.md).
- [ ] **build-trust** — issues #58, #60, #40; exact ownership and observable acceptance: [build-trust](../specs/2026-10-21-tasks/build-trust.md).
- [ ] **csp** — issues #17; exact ownership and observable acceptance: [csp](../specs/2026-10-21-tasks/csp.md).

## Integration and review

- [ ] Launch the entire independent wave in separate Orca child worktrees before waiting; record all authoritative Task/Dispatch IDs and immutable base/head evidence.
- [ ] Route cross-track contract questions immediately. Each shared file has one owner; owners adopt helper contracts, or coordinator dispatches a narrow integration task after delivery.
- [ ] Independently review each delivered range using a stored diff package and its task brief/report, then route required fixes to its owner and perform scoped re-review.
- [ ] Integrate accepted task commits in dependency order into this branch. Consolidate/review schema migrations and include CI/runtime/env adoption, with no user DB changes.
- [ ] Run clean install/check/full tests/root-and-subpath builds, production dependency audit, disposable migration/role/ownership/job/concurrency integrations, actual production browser login/reauth/CSP/war/editor/dashboard checks, and both image scans.
- [ ] Obtain independent whole-branch product/security/backend review, route findings and verify fixes. Do not represent untested physical device/screen-reader behavior as tested.
- [ ] Commit final README/operator guidance, verification evidence, remaining rollout requirements and issue-to-commit acceptance mapping.
- [ ] Publish the reviewed branch/PR with issue closure references. Do not deploy. Close an issue only when its whole acceptance is evidenced; never close on a partial worker summary.
- [ ] Settle all Orca dispatches, process inbox before ack, release/reuse each accepted settled worker; preserve worktrees and avoid touching unrelated terminals.

## Review focus

Expired/revoked/demoted users and upstream outage; blocked browser storage and cross-tab switches; two factions retaining the same event; stalled/restarted/cancelled jobs; malicious or legacy client report snapshots; payout confirmations with unknown acknowledgement after reload; concurrent guide/report editors; strict CSP hydration at subpaths; 320px native controls/open keyboard/safe-area layout; secret-free audit/alert failures and immutable release inputs.
