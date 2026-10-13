# Authorization implementation plan

Baseline: 01cebd035f44531e229feb36491a5759eaacaa05. Exclusive authorization stream; no real database, Torn credentials, .env edits, deployment, or remote Git changes.

## Evidence and policy

Middleware calls next without authentication; root queries guides before BaseLayout's client overlay. Live reports and accolades query global time ranges and infer faction from attack data. Report mutations accept any member; permission upsert trusts body identity/faction. init-db directly invokes migrate over HTTP. Several failures expose SQL and private responses lack no-store.

Trusted identity remains the verified session (revocation #11 deferred), restricted to faction IDs 55523/53765/56416. Members read their faction's war data and family-wide guides. Leaders/Co-leaders manage their own faction's reports/payouts and family-wide permissions. Delegated editors need a DB permission matching their session ID and faction. Permission targets are resolved against a server-fetched allowed-family roster; request name/faction is never authoritative.

## File/test sequence

1. Write node:test regressions in tests/authorization for signed non-family/invalid sessions, ordinary-member mutations before SQL, faction predicates, duplicate names, sanitized failures, guide delegation, and trusted roster targets; establish red baseline with dummy DB URL.
2. Harden src/lib/auth.ts preserving getUserAuth/getFactionId; add reusable src/lib/permissions.ts for family/capability rules, scoped SQL predicates, private JSON/error responses, and delegated guide checks.
3. Gate middleware before next; allow explicit login/logout/health/assets/framework internals; private responses/errors receive no-store and correlation IDs. Coordinate a public login route because root is private and already queries SQL.
4. Remove migration execution from init-db (410 tombstone); notify UI/import owner to remove its calls and operator/dependency owner to document migrations/runtime DDL restrictions.
5. Harden owned profile/admin/guide/report APIs; enforce schema checks and capabilities before mutation; use trusted server roster identity for admin updates.
6. Gate admin/new/edit pages and render guide edit capability server-side. Scope accolades by verified faction for both named and live reports; sanitize failures. Fix base favicon/back link in owned layout/accolades.
7. Run node --import tsx --test tests/authorization/*.test.ts, slot-limited Astro check/build, and dummy-DB HTTP smoke tests on port 4502 with astro dev --background; stop server, review diff, commit isolated branch, report partial cross-stream acceptance and exact evidence.

Official Astro routing/components guides consulted before route/component edits. No shared schema, package manifests, imports/payout/UI worker files edited without explicit coordinator assignment.

## Coordinator extension before settlement

Normalize Sidebar.astro/MobileNav.astro bases without changing navigation UI; audit owned redirects with trailing BASE_PATH. Preserve optional warControlsSource as untrusted navigation context in report JSON. Adopt committed import credential proof (and upstream key-owner registration only after fresh proof) once exact dependencies are available through coordinator-authorized integration; no unauthorized sibling copies/cherry-picks. Re-run route suite, Astro check/build and non-root browser/HTTP verification for these changes.

Coordinator clarified: keep equivalent inline report credential proof in this bounded branch; helper adoption/key-owner registration are coordinator integration work. MobileNav ownership includes a verified isAdmin prop from BaseLayout for SSR capability rendering; no localStorage/inline role reveal.
