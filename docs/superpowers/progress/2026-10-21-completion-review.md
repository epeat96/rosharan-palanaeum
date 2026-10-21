# Local completion review — 2026-10-21

**Status:** Production changes and the combined final fixes have independent source clearance. Canonical validation/release gates are being completed. The user explicitly authorized merging all other work on2026-10-21. Final checks are in progress; no main merge, deployment or issue closure has occurred. Issues **31** and **34** require the hands-on acceptance below and must remain open until that evidence exists.

The user authorized execution through parallel Orca worktrees after the [original OWASP/UX/mobile review](../plans/2026-10-21-ux-security-mobile-review.md). Existing issues were reused; only [58](https://github.com/epeat96/rosharan-palanaeum/issues/58), [59](https://github.com/epeat96/rosharan-palanaeum/issues/59) and [60](https://github.com/epeat96/rosharan-palanaeum/issues/60) were created.

Implementation branch: `epeat96/audit2-integration`. Original source `fc3a415`; accepted upstream dependency patches through `02059f1` were merged, preserving Astro7.4.0, React19.3.1, Playwright1.64.1, dotenv18.0.8 and sanitize-html2.18.1. Source clearance: `a0cdead` against `6f12a095`; the final [pagination correction](2026-10-21-pagination-review.md), [validation adapters](2026-10-21-final-validation-adapters-review.md) and [Linux scanner execution boundaries](2026-10-21-linux-scanner-review.md) have separate independent clearance. Exact source-to-integration mapping and execution receipts are in [the integration report](2026-10-21-integration.md) and [ledger](2026-10-21-audit-ledger.json).

## What changed

| Issues | Result |
| --- | --- |
| [11](https://github.com/epeat96/rosharan-palanaeum/issues/11), [12](https://github.com/epeat96/rosharan-palanaeum/issues/12), [38](https://github.com/epeat96/rosharan-palanaeum/issues/38), [45](https://github.com/epeat96/rosharan-palanaeum/issues/45) | Revocable, refreshed sessions; encrypted server credentials; verified cross-tab state and safe return paths. |
| [15](https://github.com/epeat96/rosharan-palanaeum/issues/15), [46](https://github.com/epeat96/rosharan-palanaeum/issues/46) | Streamed body bounds, runtime payload validation, safe roster snapshots and permission reconciliation. |
| [17](https://github.com/epeat96/rosharan-palanaeum/issues/17) | Enforced hash-based production script CSP; redacted observation/rollout path. |
| [19](https://github.com/epeat96/rosharan-palanaeum/issues/19), [28](https://github.com/epeat96/rosharan-palanaeum/issues/28) | Atomic faction/range retention deletion and durable, resumable, cancellable import jobs with shared quotas. |
| [25](https://github.com/epeat96/rosharan-palanaeum/issues/25), [29](https://github.com/epeat96/rosharan-palanaeum/issues/29) | Trusted frozen report snapshots, stable identity/revisions/history, archive recovery and revision-bound payout acceptance. |
| [30](https://github.com/epeat96/rosharan-palanaeum/issues/30) | Indexed participant/time queries, bounded raw pages/rendering and deferred charts. |
| [31](https://github.com/epeat96/rosharan-palanaeum/issues/31), [32](https://github.com/epeat96/rosharan-palanaeum/issues/32), [33](https://github.com/epeat96/rosharan-palanaeum/issues/33), [34](https://github.com/epeat96/rosharan-palanaeum/issues/34) | Keyboard/semantic controls, measured contrast, consistent theme/icons and narrow/safe-area layouts. Manual31/34 remains pending. |
| [36](https://github.com/epeat96/rosharan-palanaeum/issues/36) | Sanitized guide preview, account-scoped draft recovery, immutable slugs and concurrent-edit protection. |
| [39](https://github.com/epeat96/rosharan-palanaeum/issues/39) | Defined dashboard sources, freshness/error/zero states and useful next actions. |
| [40](https://github.com/epeat96/rosharan-palanaeum/issues/40), [58](https://github.com/epeat96/rosharan-palanaeum/issues/58), [60](https://github.com/epeat96/rosharan-palanaeum/issues/60) | Disposable automated regression gates, environment-backup exclusions, exact secret scanning, pinned inputs and image evidence. |
| [59](https://github.com/epeat96/rosharan-palanaeum/issues/59) | Structured correlated security events, bounded safe sinks, retention and a mock-testable operator alert path. |

A copied logged-out session is now rejected by server state. Sensitive writes recheck authority. A faction purge removes only its selected retention associations and orphan raw rows, preserving another faction and protected legacy data. Payout acceptance carries the displayed saved report's UUID and report revision: a replacement winning first produces409 instead of silently freezing its newer snapshot. Worker startup enforces the same restricted database-role boundary as the web process.

Review also corrected delayed identity/JSON continuations, historical payout display contamination, archive acknowledgments crossing accounts/reports, obsolete library storage flags, unsafe audit buffering/FIFO behavior, and release checks that previously accepted unrelated provenance or empty scan results. Original findings and explicit fix dispositions are preserved in the independent reports, rather than represented by passing owner tests alone.

## Verification record

| Gate | Evidence / current status |
| --- | --- |
| Independent task + final source review | All required source findings clear; [final scoped report](2026-10-21-final-fix-review.md). |
| Full discovered unit suite | At50161f2:1016 total,924 passed,0 failed,92 explicit opt-in skips; unreachable database and no-game-network preload. Skips are not counted as passes. |
| Real disposable CI DB |54 passed across19 serial files,0 skipped; migrations, payout/worker role, jobs, encrypted session fences, cross-process shared budget, runtime and reports/payouts. |
| Transaction fault/locking suite |13 passed,0 skipped. |
| Fresh/restored schema and actual runtime grants |1 integration gate passed, including a real pg_dump-restored baseline; independent migration review also cleared0004. |
| Production browser, root and subpath | Complete populated flows after archive correction pass1/1 per base with26 layout samples; final post-pagination runs are being recorded. |
| Automatic browser regressions | GitHub first candidate:83/83 perbase (13 transaction,54 DB,16 browser),0 skipped. Expanded automatic browser includes theme/payout, real session browser and pagination. Final Linux-scanner candidate rerun remains required. |
| Production dependency audit | Zero known production npm advisories at the recorded check. |
| Final runtime + migration images | Final clean-source build, identity/provenance/SBOM/scans pending recording; preliminary artifacts do not clear this gate. |
| Exact final history/context scan | Pending recording after all fixture/documentation adoption. |
| Remote GitHub CI | [PR61](https://github.com/epeat96/rosharan-palanaeum/pull/61) first candidate: root/subpath integration jobs pass; test timer typings and Linux scanner mount permissions corrected and independently reviewed. Final candidate rerun pending. |

The implementation/integration checks use synthetic identities and new disposable databases. The original checkout's `.envBU` remains untouched. Existing application data was not migrated or deleted. No real Torn request, payment transfer or real alert recipient is part of the implementation acceptance.

## Hands-on review still required

[Issue31](https://github.com/epeat96/rosharan-palanaeum/issues/31) explicitly requires a manual keyboard/screen-reader smoke test. Orca's native provider could not expose or focus its own isolated browser window, despite permissions; VoiceOver was not activated. Browser keyboard/accessibility-tree checks pass but do not establish VoiceOver navigation, rotor or speech.

[Issue34](https://github.com/epeat96/rosharan-palanaeum/issues/34) retains physical-device acceptance. Desktop Chromium viewport, text-resize, safe-area simulation and reduced-motion checks do not establish a physical phone's keyboard or safe-area behavior. The user explicitly chose to keep31/34 open and merge all other work. These manual checks are deferred; they do not gate merging the independently verified changes.

A separate [synthetic local preview](2026-10-21-local-preview.md) is ready at http://palanaeum-preview.localhost:4630 using the public fake Leader key `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`. It uses no real Torn account. The five-minute checklist is:

1. With a screen reader, enter the login page by main/title, locate the named key field, toggle visibility and hear a failed-login error. Complete login using only keyboard.
2. Use skip navigation, current-page navigation and level-one headings. In a populated report, reach table sort controls and hear sort state; locate named payout controls. No external payment link is needed.
3. On a real phone, inspect portrait/landscape and a short viewport. Open each date/time/key input with the native keyboard/picker and move focus to the last action; check the dock and safe areas do not obscure it.
4. Increase text/zoom and enable reduced motion. Confirm essential controls remain readable/reachable and unnecessary motion stops.
5. Record device/browser/screenreader versions, results and concrete failures. Keep31/34 open until their manual criteria are satisfied.

## Operator review before any deployment

Use the documented backup and explicit journaled migration flow; `0004_audit_completion.sql` is the single consolidated migration, while `drizzle/pending` files are proposals. Provide independent random signing and session-encryption material, the same encryption ring to web and worker, and restricted DML runtime credentials. Old bare JWT sessions must reauthenticate. Legacy reports remain unverified and retain accepted payout history; protected legacy raw rows are intentionally not physically purged. The separate worker must be healthy for queued imports to progress. CSP defaults to enforcement, with a deliberate bounded report-only canary procedure. Audit retention/drop/crash limits and alert configuration are documented. No deployment or live rollback drill against existing application data is authorized by these checks.

## Decisions and costs for review

This list preserves the coordinator's recorded rulings, including late-recorded policy clarifications. It is not an additional approval checklist.

| Decision | Reason | Cost if wrong |
| --- | --- | --- |
| Use encrypted server-held Torn credentials with revocable sessions, rather than in-memory-only keys | Durable imports must resume across page and process lifecycle | Operational encryption-key management and migration complexity; reversible before deployment |
| Preserve the current main checkout and .envBU; integrate in an isolated branch | Avoid interfering with user local state | Additional worktree storage only |
| Standardize encryption env name SESSION_ENCRYPTION_KEY with optional SESSION_ENCRYPTION_PREVIOUS_KEYS | Session owner published the concrete contract; infrastructure adopts one naming scheme | Operator documentation/config revision before deploy |
| Generate one final schema migration after merging disjoint table/module changes | Parallel Drizzle journal/snapshot generation would conflict and risk lost schema history | Migration integration requires explicit review against every owner SQL proposal |
| Use shared PostgreSQL owner/key-alias upstream admission across independent web and import-job processes | A separate worker would otherwise double process-local owner quotas; imports owns narrow torn-api/shared budget changes | Additional DB admission latency/migration complexity; fail-closed outages must be tested |
| Preserve participant-authorized shared cache reads while purge removes only faction retention associations and orphaned raw rows | Retains documented family cache read behavior and protects shared/legacy data; ingestion ownership is not read authorization | Shared or legacy events may remain visible after purge; UI must explain separate removed-association and deleted-raw counts |
| Live expiry is checked after network proofs, after row-lock waits, and at final transaction SQL. Revoke/key replacement strictly serialized through commit. Accepted unavoidable interval from final SQL to commit without changing session expiry policy. | Strict database revocation/replacement ordering is possible with row locks; passage of time cannot be locked through the last SQL-to-COMMIT interval without new database machinery. | A page authorized at the last live check may commit just after wall-clock expiry; changing this contract would require policy/database work. |
| Integrate origin/main02059f1 dependency-only PRs53-57 into isolated integration branch before final install/check/tests/build/images; preserve remote patches and original main worktree. | Accepted upstream security/maintenance patches must not be rolled back by an older audit branch. | New upstream behavior can expose compatibility failures; clean install, checks, builds and browser runs must use the merged versions. |
| Orca native provider cannot see/focus isolated Chromium window despite permissions. No global VoiceOver actions without proven own focus; browser AX/keyboard passed, manual screenreader criterion remains unverified. | Global VoiceOver shortcuts without proven focus could affect a user window; browser AX does not prove screenreader operation. | Manual acceptance remains open and requires hands-on testing in a working native environment. |
| Keep the implemented session policy at 7-day absolute expiry, 12-hour idle expiry and at most 5-minute read-authority refresh; sensitive writes demand fresh authority. | A concrete, bounded authority and credential lifecycle is necessary for logout, demotion and durable jobs; read caching and privileged writes have different freshness needs. | More reauthentication or upstream traffic than desired; adjusting the policy requires coordinated tests and operator documentation. |
| Logout revokes the captured server session and deletes its encrypted credential but emits no Set-Cookie deletion. | A delayed old logout response otherwise deletes a newer login cookie before JavaScript can fence it. The residual HttpOnly bearer is inert under mandatory live DB validation. | An expired/revoked identifier remains in the browser until replacement or cookie expiry; every future authentication path must continue validating server revocation. |
| Baseline only exact independently inspected historical synthetic/false-positive secret-scan fingerprints: the original six additions including one public Git reference, plus two verified relocations of the existing public test sentinel. | Immutable source and original-file blob comparison show dummy disposable fixtures or a public commit hash, while broad exclusions would hide future credentials. | Misclassification could suppress a real historical credential finding; revoke it and remove the exact exception if contrary evidence appears. |

## Worktree cleanup

The user authorized deletion of idle worktrees once their work is merged.42 clean settled audit worktrees were inventoried; the active integration/coordinator and synthetic preview remain needed during validation. Orca returned `retained/user_takeover` for the settled Linux scanner terminal, with `user_owned` state; it is preserved rather than bypassing the release protection. Source/report work is accepted and this retention does not block merge.
