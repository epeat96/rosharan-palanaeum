# Audit completion coordination record

Run: `run_ed3d150be0e2`. Integration branch: `epeat96/audit-completion`. Initial worker base: `13519c7`. The JSON ledger records exact Task/Dispatch/worktree identities and rulings. The 22 GitHub issue bodies are frozen in the issue-contracts JSON.

## Shared interface and ownership scan

| Tracks | Shared boundary | Resolution |
| --- | --- | --- |
| Sessions / imports | Background access to encrypted upstream credential | Auth exports request session ID; sessions exports scoped revocable `getSessionTornKey(sessionId,userId,factionId)`; jobs store only opaque references |
| Sessions / all private route owners | Current and fresh authority, upstream key resolution | `getUserAuth`, `requireFreshUserAuth`, `getRequestTornKey` from auth; owners adopt; integration checks all remaining callsites |
| Sessions / CSP | Deep-link login redirect in middleware | CSP owns middleware; sessions owns `safeReturnTarget` and standalone login destination handling |
| Sessions / mobile design | Profile and login layout | UserProfile stays no-props and owns its state; mobile owns surrounding header/nav/skip link; sessions implements labeled standalone login |
| Sessions / build trust | Encryption-key deployment/configuration | Auth owns validator/.env.example; build trust owns generator/Compose wiring; canonical name SESSION_ENCRYPTION_KEY and optional previous keys |
| API contracts / route owners | Bounded JSON parsing and nested validation | Body owner publishes src/lib/request-body.ts; each route owner adopts; endpoint audit prevents partial issue closure |
| API contracts / mobile design | AdminPanel and roster changes | API owner owns request/session logic and roster state; mobile owns RosterView rendering and avoids AdminPanel while its logic changes |
| Reports / war UI / dashboard | Stable IDs, snapshot tokens, history and deep links | Backend reports publishes exact DTO; war UI owns shared types and selection state; dashboard negotiates reportId deep links |
| Reports / mobile design | Accolades appearance and payout controls | Reports owns accolades and server payout service/store provenance guards; mobile owns PayoutPanel accessibility only |
| Imports / war UI | Job progress, resume/retry/cancel and destructive preview | Imports owns server lifecycle/schema; war UI implements exact published JSON contracts |
| Reports / war UI | Raw events versus summary | Reports summary returns no unbounded raw rows; war UI owns bounded raw endpoint, rendering and index proposals |
| Guides / API contracts / sessions | Mutation and draft authority | Guide owner adopts body/fresh-auth helpers; drafts are verified-user scoped and credential-free |
| All schema tracks | Drizzle journal and snapshot history | Disjoint table blocks/isolated schema modules only; pending SQL proposals; one reviewed final migration at integration |
| Audit events / sensitive route owners | Auth, permission and destructive-operation events | Event owner publishes allowlisted emitter/sink contract; owners adopt; integration checks all callsites and redaction |
| Mobile design / all visual owners | Reusable style/icon conventions | Shared theme-panel/theme-actions/theme-status and SVG icon primitives; owners adopt, preserving brown/gold/teal identity |
| Build trust / imports | Persistent process start/stop and configuration | Imports supplies actual JS runner/lease design; build trust owns image/Compose/CI wiring |

## Task internal consistency scan

| Track | Requirements and checks |
| --- | --- |
| Sessions | All four issue acceptance sets require server session state and storage-independent browser behavior; DB/crypto/reauth/browser tests must reflect new issuer/audience/session requirements rather than accepting legacy bare JWTs |
| Imports | Durable jobs and scoped deletion share ingestion ownership; checkpoints/cancellation must preserve ownership and partial counts; disposable DB rollback/restart tests are required |
| Reports | Stable IDs/versioning and frozen trusted snapshots must retain named payout compatibility; legacy readability cannot confer new payout trust |
| API contracts | Streamed bounds must precede parsing/writes; roster render-required fields are covered independently and malformed refreshes preserve good snapshots |
| Guides | Immutable edit slug is the selected safe rename policy; create collisions/stale edits must not upsert; preview shares the published sanitizer |
| Mobile design | UI-only ownership preserves payout business logic and current table/chart accessibility; actual browser/contrast evidence is separate from unavailable physical-device claims |
| War UI | Bounded raw pages, durable job recovery, stable history and danger preview consume peer contracts; no independent replacement backend for those features |
| Dashboard | Useful next actions and honest defined-source states satisfy scope without widening Torn access; no placeholder shown as live data |
| Audit events | Real allowlisted events, bounded sink/retention and mocked synthetic alert evidence; no real recipient contact |
| Build trust | Immutable verified pins plus update cadence, both images scanned, existing audit/CI retained; actual job/session runtime wiring required |
| CSP | Actual production root/subpath script execution/hydration proof; development exceptions cannot weaken final production headers |

## Resource scheduling

All eleven workers were started before waiting. Each owns a separate checkout and distinct browser/DB port (4601–4611 / 5461–5471). Initial tests are targeted. CSP has a narrow grant for production Astro builds and Chromium probes. Docker image builds and full integration suites remain coordinator-scheduled. No worker uses real environment files or the original development database.
