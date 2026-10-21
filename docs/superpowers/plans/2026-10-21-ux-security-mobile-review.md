# UX UI security and mobile first review plan

**Status:** Draft for local discussion. No issues created or updated; no application changes authorized by this plan.

**Goal:** Make the portal easier to use on a phone, preserve the Rosharan identity, and close the most consequential security gaps before undertaking broader visual changes.

**Baseline:** `fc3a415`, reviewed 2026-10-21. GitHub currently lists 19 open issues covering much of this work. Links below refer to those existing issues; proposed additions are explicitly marked. The [October 13 integration report](../progress/2026-10-13-audit-wave1-integration.md) supplies history, with current source and local observations used to establish remaining gaps.

This is a review and prioritization plan, not an approved implementation specification. The exact session lifetime, key-storage model, deletion ownership rules, and report trust model need agreement before detailed implementation plans.

## Recommended direction

Keep Astro, React islands, and the brown/gold/teal identity. Improve security boundaries and complete the mobile foundation incrementally, then simplify the main workflows. A visual-only pass would leave credential and data risks unresolved; a framework or design-system rewrite has no demonstrated benefit here.

Start with session revocation, API-key handling, secret-file exclusions, destructive-data scope, and mobile controls. Continue the existing issues rather than recreating the October backlog.

## Evidence and limits

| Check | Current result |
| --- | --- |
| Local Chromium | Login, war controls, dashboard, empty roster, and new-guide editor inspected; 320/390px portrait, 844×390 landscape, and 1440px desktop samples |
| Mobile geometry | At 320px, native date/time values and picker affordances collide inside their controls, although the page itself does not overflow. At 390px the dashboard key input measures only 20px high |
| Session replay | Synthetic signed token: private page 200 → logout 200 → same copied token still gets 200 |
| Cross-origin form check | Local cross-origin `text/plain` logout POST returned 403; no CSRF exploit established |
| Production dependency audit | `npm audit --omit=dev --json`: zero known vulnerabilities on the review date |
| Type and Astro checks | `npm run check`: 0 errors, 0 warnings, 14 hints |
| Default tests | `npm test`: 380 total, 367 passed, 13 skipped, 0 failed |
| Existing issue inventory | Read from GitHub; 19 open issues, numbers linked below |

Browser evidence uses synthetic identity and intercepted API responses; external browser requests, including Google Fonts and Torn, were blocked. No real Torn key or application-data mutation was used. Screenshots therefore show fallback fonts, empty data states, and the actual application shell, not production data. Populated reports/payouts, guide reading, physical iOS/Android keyboards and safe areas, live PostgreSQL behavior, production TLS/proxy configuration, and full assistive-technology behavior remain follow-up validation. The default test result does not include the 13 skipped integrations; no production build or image scan was run in this review.

Evidence: [browser measurements](../reviews/2026-10-21/evidence/metrics.json), [security observations](../reviews/2026-10-21/evidence/security-observations.json), [320px war controls](../reviews/2026-10-21/evidence/war-small.png), [390px war screen](../reviews/2026-10-21/evidence/war-mobile.png), [dashboard](../reviews/2026-10-21/evidence/dashboard-mobile.png), [landscape login](../reviews/2026-10-21/evidence/login-landscape.png), [guide editor](../reviews/2026-10-21/evidence/editor-mobile.png).

## OWASP Top 10 applicability

Use the current [OWASP Top 10:2025](https://top10.owasp.org/2025/). Category applicability describes how a repo finding relates to OWASP; it does not mean all ten categories contain an exploitable vulnerability.

| Category | Assessment for this repo | Plan items |
| --- | --- | --- |
| [A01 Broken Access Control](https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/) | Confirmed stale-authority window: faction/leadership claims are trusted for the JWT lifetime. Clear-data route authorizes any family leader to delete the entire shared cache, exceeding the faction/range policy requested in #19. Existing page/API guards and faction-scoped reports are positive controls. SSRF defenses already restrict Torn hosts, endpoints, redirects and pagination URLs. Cross-origin form protection exists; a broader CSRF review remains validation work, not a confirmed finding. | S1, S3 |
| [A02 Security Misconfiguration](https://top10.owasp.org/2025/A02_2025-Security_Misconfiguration/) | Confirmed hardening gaps: script CSP permits `unsafe-inline`; ignore patterns miss `.envBU`. An untracked file of that name exists, but its contents and any historical exposure are unknown. Security headers, private no-store responses and restricted production runtime configuration already exist. | S6, S7 |
| [A03 Software Supply Chain Failures](https://top10.owasp.org/2025/A03_2025-Software_Supply_Chain_Failures/) | Hardening opportunity, not a discovered compromised dependency. Lockfile, `npm ci`, Dependabot and production audits exist; today's production audit is clean. Actions and Docker bases use mutable tags, and CI does not show artifact provenance or image scanning. Repository protection settings and deployed image contents were not assessed. | S9 |
| [A04 Cryptographic Failures](https://top10.owasp.org/2025/A04_2025-Cryptographic_Failures/) | Credential-storage exposure applies: the Torn key is plaintext and JavaScript-readable in localStorage. No broken JWT algorithm was found: HS256 verification is constrained and production signing secrets are validated. A signed, unencrypted identity JWT is not itself a cryptographic defect; the UI claim that it is encrypted is inaccurate. Production transport security was not tested. | S2 |
| [A05 Injection](https://top10.owasp.org/2025/A05_2025-Injection/) | No SQL-injection or stored-XSS exploit established in inspected paths. Drizzle predicates parameterize values, rendered guide Markdown passes through sanitize-html, and CSV formula neutralization exists. Keep hostile Markdown/URL/CSV tests, especially when adding previews. Weak CSP increases the impact of a future injection but is not proof of one. | S7, U5 |
| [A06 Insecure Design](https://top10.owasp.org/2025/A06_2025-Insecure_Design/) | Confirmed design gaps: persistent browser credentials and shared destructive cache deletion. Long imports remain tied to a request. Full-page/tab recovery for an uncertain payout mutation needs validation; previous remount protections must be preserved. | S2, S3, U4 |
| [A07 Authentication Failures](https://top10.owasp.org/2025/A07_2025-Authentication_Failures/) | Confirmed: 30-day JWT, no per-session revocation or membership refresh, and copied-token reuse after logout. Browser profile/edit state can also disagree with the server, although server checks still enforce permissions. Login throttling and HttpOnly/Secure-in-production/SameSite=Lax cookies already exist. | S1, U3 |
| [A08 Software or Data Integrity Failures](https://top10.owasp.org/2025/A08_2025-Software_or_Data_Integrity_Failures/) | Confirmed trust gap: authorized report saves accept a largely arbitrary nested client report; server payout eligibility later depends on its member data. Complete trusted provenance/configuration/roster snapshots are absent. This is not an anonymous write or proof of unauthorized money movement; the app records manual confirmations. | S4, S5 |
| [A09 Security Logging and Alerting Failures](https://top10.owasp.org/2025/A09_2025-Security_Logging_and_Alerting_Failures/) | Repository-level gap: safe correlated server-error logging exists, but there is no general structured security-event trail for login outcomes, permission changes and raw-data deletion, nor an in-repo alert path. Payout actor/time/history already exists. External operator logging/alerting is unknown. | S8 |
| [A10 Mishandling of Exceptional Conditions](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/) | Confirmed: clear-data performs two independent deletes, so the second failure can leave a partial purge; several write handlers fully parse unbounded JSON before field checks. Login collapses 429/transient failures into generic network messaging; failed report-list loading can look empty. Import/DB transaction and payout uncertainty handling already have substantial protections. | S3, S4, U3, U4 |

OWASP's [session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [HTML5 storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html) support server-enforced expiry/revocation and minimizing script-readable credentials. Merely encrypting a key with another browser-readable key would not remove the JavaScript trust boundary.

## Security work for review

Priority means proposed sequencing: **P1** first delivery wave; **P2** subsequent improvement. Effort is relative: **S** localized; **M** several connected components; **L** schema/lifecycle work. These are not time estimates or vulnerability severity scores.

### S1 Refresh authority and revoke sessions — P1 L

**Existing:** [#11](https://github.com/epeat96/rosharan-palanaeum/issues/11). **Evidence:** [jwt.ts](../../../src/lib/jwt.ts), [auth.ts](../../../src/lib/auth.ts), [logout.ts](../../../src/pages/api/auth/logout.ts). Logout deletes a cookie only; authorization uses the original claims until token expiration.

**Proposal:** Prefer revocable server-backed sessions, with a documented membership/role refresh policy and fresh authority for privileged writes. Agree idle/absolute expiry and upstream-outage behavior. Preserve the additional production Basic Auth layer.

**Acceptance:** Copied session rejected after logout/revocation; departed/demoted users lose privileged access within the agreed bound; refresh failures cannot extend stale leadership authority indefinitely; tests cover normal members, leaders and delegated editors across factions.

### S2 Minimize API-key retention and explain it accurately — P1 M or L

**Existing:** [#12](https://github.com/epeat96/rosharan-palanaeum/issues/12). **Evidence:** [AuthGate.tsx](../../../src/components/AuthGate.tsx), [ApiKeyManager.tsx](../../../src/components/ApiKeyManager.tsx), [api-client.ts](../../../src/lib/api-client.ts). Keys are persisted in localStorage and attached to calls that need only the session; both login and key manager claim an encrypted cookie, despite using a signed JWT.

**Proposal:** Correct the copy first. Prefer session-only/in-memory Torn-key access for immediate scope, unless reliable background imports require an agreed encrypted server-side credential store. Show required Torn selections and distinguish session login from live-data credential availability. Remove the legacy persisted key during migration.

**Acceptance:** No raw key persists by default; ordinary session-only operations do not carry it; reload/shared-device behavior is explicit; logout/key replacement clears the appropriate state across tabs; UI never claims encryption that is absent.

### S3 Scope and atomically execute destructive deletion — P1 L

**Existing:** [#19](https://github.com/epeat96/rosharan-palanaeum/issues/19). **Evidence:** [clear.ts](../../../src/pages/api/war/clear.ts), [schema.ts](../../../src/lib/schema.ts), [WarReport.tsx](../../../src/components/WarReport.tsx). The route deletes all attacks, then all revives, without faction/range predicates or a transaction. The button appears alongside ordinary fetch/load actions.

**Proposal:** Define import ownership first, including rows shared by two family factions. Restrict deletion to the selected authorized faction/range and run it atomically. Move it into a clearly separated danger area with a scope/count preview and explicit confirmation.

**Acceptance:** One faction's purge cannot erase another faction's retained data; failure rolls everything back; actor/scope/count are auditable; confirmation states exact scope; member/stale-leader requests fail. Never validate this against existing application data.

### S4 Bound request bodies and validate consumed data — P1 M

**Existing:** [#15](https://github.com/epeat96/rosharan-palanaeum/issues/15), [#46](https://github.com/epeat96/rosharan-palanaeum/issues/46). **Evidence:** [guides.ts](../../../src/pages/api/guides.ts), [report saves](../../../src/pages/api/war/reports/index.ts), [payout-handler.ts](../../../src/lib/payout-handler.ts), [import-handler.ts](../../../src/lib/import-handler.ts), [roster-client.ts](../../../src/lib/roster-client.ts). Login has a bounded reader; other handlers call `request.json()` first. Roster validation omits `status.description`, which the card dereferences with `.length`.

**Proposal:** Reuse a bounded streaming JSON-reader pattern for write routes, with endpoint-specific byte/time limits and runtime schemas. Validate all rendered upstream fields and retain the last usable roster on malformed refreshes.

**Acceptance:** Oversize/chunked/slow/malformed requests fail before large allocation or persistence; numeric IDs and ranges are safe/finite; malformed roster text cannot crash rendering; responses contain useful field errors without internals. Validate legacy saved reports at the read boundary too.

### S5 Establish trustworthy report provenance — P1 L

**Existing:** [#25](https://github.com/epeat96/rosharan-palanaeum/issues/25); coordinate with [#29](https://github.com/epeat96/rosharan-palanaeum/issues/29). **Evidence:** [report saves](../../../src/pages/api/war/reports/index.ts), [payout-service.ts](../../../src/lib/payout-service.ts), [schema.ts](../../../src/lib/schema.ts). Shape checks protect the envelope but do not establish the origin of nested members/scores.

**Proposal:** Save server-generated report snapshots or verify submitted snapshots against trusted server results. Record faction, range, import coverage, roster time, outcome source and scoring version. Label legacy/unverified snapshots and define whether they may seed a payout.

**Acceptance:** A hand-edited client member/score cannot silently become trusted payout eligibility; the same archived snapshot produces consistent report/accolades results; legacy snapshots remain readable under an explicit trust policy; existing frozen payout history remains protected.

### S6 Exclude secret backup variants from Git and builds — P1 S

**Potential new issue.** **Evidence:** [.gitignore](../../../.gitignore), [.dockerignore](../../../.dockerignore), [Dockerfile](../../../Dockerfile). An existing untracked `.envBU` is not ignored; Docker's `.env`/`.env.*` patterns also do not match that spelling, while the builder uses `COPY . .`. This establishes an exclusion gap, not secret exposure: the file was not opened, and final runtime stages copy a restricted set of artifacts.

**Proposal:** Cover environment/backup variants in Git and Docker exclusions, retain the intentional `.env.example`, and extend the synthetic build-context regression. Add secret scanning to repository checks. Review historical exposure separately only if there is evidence to justify it.

**Acceptance:** Synthetic `.envBU`, `.env.backup`, `.env.local` and nested variants cannot enter commits/build context; `.env.example` remains usable. Do not delete, inspect or rewrite the user's backup file as part of the exclusion fix.

### S7 Tighten script CSP without breaking islands — P2 M

**Existing:** [#17](https://github.com/epeat96/rosharan-palanaeum/issues/17). **Evidence:** [middleware.ts](../../../src/middleware.ts) uses `script-src 'self' 'unsafe-inline'`; the connect-src comment also describes an obsolete direct-browser login flow.

**Proposal:** Evaluate Astro's supported CSP hashes/nonces for SSR and React islands; begin with report-only observation, then enforce. Remove unnecessary origins after verifying actual consumers; keep style-policy work separate from the script-policy goal.

**Acceptance:** An unauthorized inline script is blocked while login, guide discovery and all React islands hydrate correctly at `/` and a subpath. No blanket `unsafe-eval` exception or disabled CSP as a workaround.

### S8 Add useful security events and alerting — P2 M

**Potential new issue.** **Evidence:** [permissions.ts](../../../src/lib/permissions.ts), [login.ts](../../../src/pages/api/auth/login.ts), [admin users](../../../src/pages/api/admin/users.ts), [clear.ts](../../../src/pages/api/war/clear.ts). Current logging emphasizes redacted server errors; payout history is a separate existing audit control.

**Proposal:** Define structured events for auth success/failure/revocation, privilege changes and destructive operations, with actor, scope, outcome and correlation ID. Agree retention and an operator notification destination before implementing alerts.

**Acceptance:** Key/token/body values never enter logs; sensitive operations and repeated denials can be investigated; a synthetic alert reaches the agreed destination; audit failure behavior is explicit. Do not assume production currently has no external monitoring.

### S9 Make dependency and build trust reproducible — P2 M

**Potential new issue; coordinate with #40.** **Evidence:** [CI](../../../.github/workflows/ci.yml), [dependency audit](../../../.github/workflows/dependency-audit.yml), [Dockerfile](../../../Dockerfile). Production audit coverage is already present; Actions use major tags and base images use mutable tags.

**Proposal:** Pin reviewed Action commits and container digests with automated update PRs. Decide whether CI should retain SBOM/provenance and runtime/migration image scan results; preserve a workable patch/update cadence.

**Acceptance:** Build inputs and artifact identity are reviewable; automated updates still work; scans cover both release images and have explicit exception expiry. No claim that zero npm advisories certifies the entire supply chain.

## UX UI and mobile first work for review

### U1 Finish the mobile shell and usable controls — P1 M

**Existing:** [#34](https://github.com/epeat96/rosharan-palanaeum/issues/34). **Evidence:** [MobileNav.astro](../../../src/components/MobileNav.astro), [BaseLayout.astro](../../../src/layouts/BaseLayout.astro), [global.css](../../../src/styles/global.css), [ApiKeyManager.tsx](../../../src/components/ApiKeyManager.tsx), [WarReport.tsx](../../../src/components/WarReport.tsx). Safe-area variables exist but are not applied to the dock/layout. The date/time grid remains two columns at 320px; the API-key input's column-flex sizing collapses its height in the observed browser.

**Proposal:** Stack date/time controls at narrow widths, give form controls explicit usable sizing, and tie dock clearance to its actual height plus safe-area inset. Simplify the narrow header and use full navigation labels. Inspect short landscape and open-keyboard layouts before changing header behavior.

**Acceptance:** Complete date/time values and picker buttons remain usable at 320px; important phone controls target 44px; no focused input or last action is obscured by dock/keyboard; top/bottom/inset landscape safe areas work; long names and 200% text resize remain readable. The 44px target is a product choice, not a claim that every smaller control violates WCAG.

### U2 Complete keyboard and screen-reader access — P2 M

**Existing:** [#31](https://github.com/epeat96/rosharan-palanaeum/issues/31), with contrast review in [#32](https://github.com/epeat96/rosharan-palanaeum/issues/32). **Evidence:** [AuthGate.tsx](../../../src/components/AuthGate.tsx) gives the key field a fieldset legend but no input label; [BaseLayout.astro](../../../src/layouts/BaseLayout.astro) has no skip link; sampled private pages begin at h2/h3 with no h1. The full-page login uses dialog semantics. Existing table sorting, focus styles, chart text alternatives and reduced-motion rules should be retained.

**Proposal:** Treat standalone login as a page with a main landmark, or implement complete dialog behavior if a modal is actually required. Associate labels/help/errors, provide skip navigation and coherent headings, and announce async states. Review actual rendered contrast, including translucent status colors, rather than repeating already-fixed token findings.

**Acceptance:** Keyboard-only login/navigation/forms/tables work; the API-key field has an accessible name; focus is visible and unobscured; errors/status updates are announced; normal text meets the chosen WCAG AA contrast goal. Confirm with a screen reader and automated accessibility checks, not DOM label heuristics alone.

### U3 Use verified account state and preserve the user's destination — P2 M

**Existing:** [#38](https://github.com/epeat96/rosharan-palanaeum/issues/38), [#45](https://github.com/epeat96/rosharan-palanaeum/issues/45); depends on S1/S2. **Evidence:** [UserProfile.tsx](../../../src/components/UserProfile.tsx), [GuideControls.tsx](../../../src/components/GuideControls.tsx), [middleware.ts](../../../src/middleware.ts), [AuthGate.tsx](../../../src/components/AuthGate.tsx). Identity/edit controls read localStorage, private redirects discard the destination, and login converts 429 into a network failure and adds a fixed 2.8-second success delay.

**Proposal:** One server-verified identity/capability source for profile and controls. Preserve validated same-origin base-aware return paths. Make logout failure explicit and distinguish expired session, missing live-data key, insufficient Torn permissions and rate-limit cooldown.

**Acceptance:** Storage edits never imply trusted privileges; logged-in users can identify their account without localStorage metadata; failed logout cannot silently claim success; deep links survive reauth without open redirects; 429 recovery respects Retry-After; navigation is prompt after success.

### U4 Simplify war reports, progress and history — P2 L

**Existing:** [#28](https://github.com/epeat96/rosharan-palanaeum/issues/28), [#29](https://github.com/epeat96/rosharan-palanaeum/issues/29), [#30](https://github.com/epeat96/rosharan-palanaeum/issues/30); coordinate with S3/S5. **Evidence:** [WarReport.tsx](../../../src/components/WarReport.tsx) presents separate fetch/load actions and only logs report-list failures; [report list API](../../../src/pages/api/war/reports/index.ts) returns all saved entries; [schema.ts](../../../src/lib/schema.ts) lacks the proposed faction/time query indexes. Imports still run in the request.

**Proposal:** Separate recent/saved reports, generating a report, and destructive administration. Show explicit report-list loading/empty/error states. Introduce durable resumable imports only with agreed credential ownership, then bounded history/raw-data pagination and measured query indexes. Keep manual Torn payment opening distinct from confirmation.

**Acceptance:** Users can tell imported data from a calculated/saved report; partial work has clear coverage and recovery; failed history loading offers retry; large datasets have bounded rendering/query work; changing tabs/refreshing during uncertain payout writes cannot silently re-enable unsafe repeat actions. Preserve existing payout revision/conflict protections.

### U5 Protect editing work and preview safely — P2 M

**Existing:** [#36](https://github.com/epeat96/rosharan-palanaeum/issues/36). **Evidence:** [GuideEditor.tsx](../../../src/components/GuideEditor.tsx), [guides API](../../../src/pages/api/guides.ts). Drafts exist only in component state, edit mode still says “Write New Guide”/“Publish Guide,” slug collisions upsert content, and no version/conflict check protects concurrent edits.

**Proposal:** Offer recoverable drafts, unsaved-change handling, explicit create/update behavior, version conflicts and a preview using the same sanitization policy as published guides. Minimize draft retention on shared devices; never save API keys with drafts. Hide technical slug editing behind an advanced option where practical.

**Acceptance:** Failed saves/navigation/reauth do not silently lose work; colliding creates or stale edits cannot overwrite another guide without explicit resolution; preview cannot execute hostile markup; narrow-screen edit/preview and save feedback are usable.

### U6 Replace ambiguous dashboard placeholders — P2 M

**Existing:** [#39](https://github.com/epeat96/rosharan-palanaeum/issues/39). **Evidence:** [dashboard.astro](../../../src/pages/tools/dashboard.astro) contains literal `—` values for all four status cards while promising live faction data.

**Proposal:** First label unavailable features clearly or remove unused cards. Choose a small set of genuinely useful faction status/next actions before adding Torn selections, request cost and refresh logic. Treat credential management as account settings rather than the dashboard's main task.

**Acceptance:** Zero, unknown, loading, stale, denied and not-implemented states are distinct; every retained live metric shows freshness and recovery; members have useful next actions without new credential requirements that have not been agreed.

### U7 Apply a coherent visual system across completed flows — P2 M

**Existing:** [#33](https://github.com/epeat96/rosharan-palanaeum/issues/33), [#32](https://github.com/epeat96/rosharan-palanaeum/issues/32). **Evidence:** Semantic tokens already exist in [global.css](../../../src/styles/global.css), while nav/cards/data screens still mix emoji, custom colors, display fonts and different action hierarchies.

**Proposal:** Preserve identity in headings, use readable UI/data typography elsewhere, reuse panel/field/status patterns and adopt one existing icon source for functional navigation. Align spacing, empty states and primary/danger actions after the workflow decisions. Measure production font/chart bundles and hydration before making performance changes; defer optional charts only if the measurements justify it.

**Acceptance:** Login, roster, reports, editor and dashboard share consistent states and control sizing; symbols have text labels; charts match table semantics; slow-network behavior remains understandable. No typography/contrast/performance improvement is claimed without rendered or measured evidence.

## Delivery and validation sequence

| Wave | Reviewable outcome | Scope |
| --- | --- | --- |
| 1 | Safer sessions/credentials and functional narrow controls | S1, S2, S6, U1; agree S3 ownership and S4 limits in parallel |
| 2 | Safer persistence and truthful account/accessibility behavior | S3, S4, S5, U2, U3; expand the existing #40 tests with each owning change |
| 3 | Clear reports, resilient editing and useful dashboard | U4, U5, U6, U7, with separate designs for job/provenance/schema changes |
| 4 | Defense in depth and ongoing operational evidence | S7, S8, S9; a strict CSP prototype may be explored earlier |

For each selected issue, produce a bounded design or separate architecture spec as appropriate, then exact file/test implementation tasks. Avoid bundling session redesign, jobs, provenance and a complete visual refresh into one change.

Validation should cover root and production-like subpath builds; member/leader/delegated-editor sessions; two factions; missing/expired/switched credentials; hostile payloads; slow and interrupted requests; empty/error/partial/stale states; and populated, long-name datasets. Use disposable PostgreSQL for deletion/ownership/concurrency work.

The mobile matrix should include 320, 360, 390 and 430px widths, a 768px tablet, desktop, short landscape, 200% text resize, 400% browser reflow, reduced motion, keyboard-only operation, and real iOS Safari/Android Chrome keyboards and safe areas. Keep legitimate two-dimensional data tables in bounded scroll regions. [WCAG reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) and [minimum target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) inform the checks; the latter allows spacing/equivalent/inline exceptions to its 24px minimum.

Retain the existing production audit and `/` plus subpath CI. Extend [#40](https://github.com/epeat96/rosharan-palanaeum/issues/40) with regression coverage owned by each change, including the currently optional transaction/browser suites where practical. Use the repository's required `astro dev --background`, `astro dev status`, `astro dev logs` and `astro dev stop` lifecycle for local review servers.

Relevant Astro guidance consulted: [routing](https://docs.astro.build/en/guides/routing/), [components](https://docs.astro.build/en/basics/astro-components/), [framework components](https://docs.astro.build/en/guides/framework-components/), [styling](https://docs.astro.build/en/guides/styling/), and [security configuration](https://docs.astro.build/en/reference/configuration-reference/#securitycheckorigin).

## Decisions for our local review

- [ ] Confirm the first wave and whether narrow-control usability should be raised from existing P2 to proposed P1.
- [ ] Choose revocable-session behavior, authority refresh interval, expiry and upstream-outage policy.
- [ ] Choose in-memory/session-only Torn keys versus encrypted server storage required for durable jobs.
- [ ] Define shared-row deletion ownership and how legacy/unverified reports may be used for payouts.
- [ ] Keep or revise the Rosharan visual identity and agree the main member/leader phone workflows.
- [ ] Select useful dashboard metrics before implementing new API integrations.
- [ ] Decide whether S6, S8 and S9 warrant new issues or additions to existing scope; all other findings map to the 19 existing issues.
- [ ] Approve issue wording, priority and acceptance criteria together before any GitHub mutation or implementation.

The existing untracked `.envBU` remains untouched. This review adds only this plan and synthetic/local evidence files; it does not change application behavior.
