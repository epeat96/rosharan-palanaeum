# Dashboard #39 independent review

Reviewed 2026-10-21. **Request changes: one P2 delivered-code defect; final application acceptance remains unverified.** Coordinator owns correction, integration and issue closure.

## Scope and evidence

- Source base: `13519c71ee07f1a414746042faf461d87af26904`; immutable reviewed head: `6d9db6359d43e257a6496faa23eed32f1f8e2b89`.
- Read the original #39 body in `docs/superpowers/specs/2026-10-21-issue-contracts.json`, dashboard execution brief, implementation checklist, owner report, and `/tmp/rosharan-audit-completion/reviews/dashboard.diff`. Its patch portion exactly matches `git diff BASE HEAD`; the package also contains a log/stat prelude.
- Inspected all dashboard product modules and focused tests, inherited upstream/auth/permission/URL/DB contracts, actual session sources at `0900187d312f42499b47de92aa2229131c581276` and `836707b96d8a6b101261eff39b6794f181e4422e`, and shared stylesheet `cb3138c`. A sessions follow-up announced `20a0905`; its client-store/client-session/auth delta was read statically, not composed or browser-tested here.
- Read both supplied 320/390 metrics and visually inspected the supplied 320px screenshot. They support the isolated fixture's legibility, Rosharan styling and 44px controls, not full application/device behavior.
- Installed this worktree's lockfile dependencies with `npm ci --include=dev --no-fund --no-audit` (415 packages; exit 0; no tracked dependency changes). Ran only the novel synthetic denial probe below, with injected responses and no external API or DB access. Did not repeat the owner's suites, start a server, use real credentials, access user environment files/databases, or change product code.

## Delivered-code finding

### P2 — Non-JSON authorization failures retain stale roster counts

**Location:** `src/lib/dashboard-upstream.ts:11` (JSON parsing precedes HTTP authorization classification at lines 13–14); retention occurs through `src/lib/dashboard-service.ts:65` and its `view()` at line 43.

**Trigger:** A successful snapshot is cached, its 60-second freshness expires, and the next upstream response is HTTP 401 or 403 with an empty, HTML or otherwise invalid JSON body. The JSON parse catch throws `DashboardSourceError('unavailable')` before the known HTTP denial is classified. Consequently the service preserves counts and reports `stale`, instead of clearing them and showing reconnect/permission. Repeated denials can leave these older counts displayed until the 15-minute stale limit. Even without a previous snapshot the displayed recovery state is incorrect.

**Independent reproduction:** Executed an inline `node --import tsx --input-type=module` probe importing the actual service and adapter. For each HTTP status it loaded a synthetic empty roster at clock `1800000000000`, advanced 60001ms, then injected an HTML denial; separately it injected an empty denial directly into the adapter. Assertions confirmed both misclassification and retained zero counts; the command exited 0 and printed:

```json
{"httpStatus":401,"nonJsonClassified":"unavailable","renderedState":"stale","retainsCounts":true}
{"httpStatus":403,"nonJsonClassified":"unavailable","renderedState":"stale","retainsCounts":true}
```

**Minimal correction:** Classify `response.status === 401` as reconnect and `=== 403` as permission before requiring a JSON body. Continue parsing JSON for Torn error codes and treating malformed successful/transient responses as unavailable. Add regressions for empty and HTML 401/403, including a previously populated snapshot, asserting the appropriate state and null counts/timestamp. Existing adapter tests use JSON bodies and do not expose this path.

## Original #39 acceptance

PASS/FAIL below assesses delivered dashboard code and available scoped evidence; none is a claim that the integrated application passed.

| Original acceptance | Code verdict | Evidence and limit |
| --- | --- | --- |
| Every displayed KPI has a defined source or clear unavailable/coming-soon label | **PASS** | Only members/online/hospital counts remain; `dashboard-service.ts:12` validates and summarizes faction members. `DashboardStatus.tsx:22` displays source and successful UTC time. `Dashboard.tsx:64` explicitly marks active-war/chain monitoring unimplemented. No invented live KPI remains. Actual upstream/session composition still needs final verification. |
| Loading, permission failure, stale data and real zero values are distinct | **FAIL** | Normal JSON cases have separate states and real zero is preserved; server/client each enforce 15-minute count expiry. The non-JSON 401/403 path above incorrectly becomes unavailable/stale and defeats denial clearing. |
| Members reach active war/report and relevant guides directly | **PASS, integration pending** | `Dashboard.tsx:62` opens the war workspace, line 63 links the latest three faction reports by encoded ID, and lines 67–68 open the library/direct guides. Explicitly unsupported active-war monitoring matches the approved brief's supported report-workflow alternative. `warControlsUrl` makes root/subpath links safe; report metadata uses server auth faction. Destination handling/schema at the reviewed dashboard-only head are dependency contracts, not working integrated evidence. |
| Requests reuse bounded caching/rate limits rather than repeatedly fetching all data | **PASS, integration pending** | Single current-faction roster; shared `fetchTornApi`; aggregate/inbound and verified-user reservations in `api/dashboard.ts:12` and line 22. Summary cache has principal/faction/credential isolation, 60s freshness/backoff, 15min retention, 256 entries, 16 flights and same-entry coalescing. Metadata selects have `LIMIT 3` and exclude report bodies. Final shared budget composition is unverified. |

## Security and quality observations

- **Scope and credential identity:** Cache key at `dashboard-service.ts:38` is verified user ID + verified faction ID + SHA-256 credential digest, not browser faction or session token. Same-user/same-faction/same-key sessions intentionally reuse a summary; it is not a per-session cache. Cache access follows server session authentication and family membership checks, and null credentials cannot reuse it. Replacement keys/principals/factions get distinct entries. Session revocation must therefore remain an authentication gate even on cache hits. No raw key enters dashboard browser requests/storage or completed cache entries; the active loader necessarily holds its server credential while in flight.
- **Privacy and cancellation:** `Dashboard.tsx:20` aborts superseded reads; lines 23–25 ignore late aborted completions, lines 27 and 38 clear private data on denial/session transitions, and line 46 observes status/user/faction/credential-presence changes. The response is private/no-store and varies on Cookie. This static logic does not independently prove rapid account-switch behavior with final session helpers. Shared server roster flights continue after a caller disconnects, bounded by inherited deadlines/concurrency; their results remain under the original cache identity.
- **Time/error transitions:** Snapshot age is measured from the successful server read, never reset by failure; transient errors back off 60s and retain dated stale counts within the cap. The client updates its clock every second and hides expired counts without requiring a refetch. JSON permission/reconnect errors clear the cache's counts/timestamp. The finding identifies the authorization-body exception to that rule.
- **Metadata and links:** Reports query fixed metadata columns, filter `faction_id = $1` and `archived_at IS NULL`, order by latest effective timestamp and limit three. Report seconds become displayed milliseconds; guide `pubDate` is already milliseconds, matching the current guide schema/writer. SQL is parameterized; labels are React-escaped; IDs/slugs are encoded and client-validated. Library error differs from a successful empty library. No query trusts a browser-supplied faction.
- **Mobile/identity:** Existing layout and shared Rosharan primitives are retained; dashboard CSS explicitly sizes links/buttons/summary to at least 44px, wraps long text, and provides focus outlines. Supplied metrics record no overflow at 320/390px and 44px minimum controls. Full shared navigation, focus behavior under strict CSP, keyboard/safe-area layouts and physical devices are not covered by this review.

## Cross-task verification required — not additional delivered-code findings

1. **Sessions:** Integrate the final server-held credential/auth helpers, credential-free client store and refresh-generation fences (owner evidence composed `0900187` + `836707b`; later `20a0905` changes capability invalidation/logout notification behavior). Verify cookie-only authenticated reads with blocked storage; revoked/expired session cache hits; credential removal/replacement; same-user reauth; cross-tab logout; rapid account/faction switch; and an old dashboard response completing after the switch. Assert old counts, faction and report links never repopulate. Re-run against the final session commit, not only the earlier composed fixture.
2. **Reports/migrations:** `dashboard-library.ts:8` depends on reports `id`, `updated_at`, `archived_at`; the dashboard-only head's `schema.ts:67` lacks these columns. This is a declared pending owner/integration dependency, not an undisclosed dashboard migration omission. On a disposable final-schema DB, exercise fresh/restored migrations, legacy nullable timestamps, archive exclusion, same-named reports in different factions, seconds-to-milliseconds display, latest-three ordering and forbidden cross-faction metadata access.
3. **Report/guide destinations:** At both root and a non-root base, use actual authenticated routes to follow `/war?reportId=UUID` into the intended faction report and direct guide slugs into the shared guide page. Confirm archived/missing/foreign IDs fail safely and reauth return paths survive. The current dashboard-only war UI does not implement the pending report-ID destination; fixture href assertions alone cannot establish it.
4. **Shared budgets:** With final session refresh/import/proxy/dashboard code composed, use synthetic upstream fixtures to count cold owner-proof calls plus roster calls, concurrent duplicate misses, warm cache hits, multiple user credentials, budget exhaustion and recovery. Verify one shared owner/key budget and inherited single-instance enforcement; the dashboard's local cache cannot establish this whole-app property by itself.
5. **Full layout/build:** Compose final mobile primitives/layout/navigation and strict CSP, then run integrated root/subpath type/build/browser checks at 320/390px with a disposable cookie-backed session. Confirm every important dashboard and surrounding navigation control remains >=44px and usable. Owner's 23/23 isolated suite, later two-test stylesheet composition and type-check result are historical owner evidence, not independently rerun or full-app results.

Only this review report is changed. No issue closure, push, deployment or full-application success is asserted.
