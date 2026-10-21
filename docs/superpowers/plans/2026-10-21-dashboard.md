# Dashboard #39 implementation checklist

Approved scope: a member landing page for the current verified faction, its roster health, latest faction report, and family-shared guides. Remove unsupported OC/chain/war cards and unversioned policy copy. No new Torn selections or credential requirements.

- [x] Add test-first read-only service/handler: authenticate before lazy DB access, resolve Torn credential server-side, never trust browser faction/key headers, bound report/guide selects to three metadata rows.
- [x] Summarize only current faction members (total, online, hospitalized), validate upstream shape, show source and UTC timestamp; distinguish loading, zero, denied, reconnect, unavailable and stale.
- [x] Use existing upstream budgets plus bounded summary-only cache: 60s fresh/backoff, 15min maximum stale, coalesce concurrent requests, max 256 principal/credential entries, no raw keys retained in cache.
- [x] Add compact account settings, recoverable refresh and direct authenticated roster/report/guide actions. Consume sessions helper contract and mobile shared visual primitives; do not edit shared owners' files.
- [x] Add API/service fixtures for time, zero, stale expiry, permission, transient failures, credential changes, cache bounds, auth-before-DB and faction scope. Verify UI with isolated Astro/Chromium fixtures at 320/390px, blocked browser storage and base paths.
- [x] Run focused tests and Astro check, record exact evidence/limits in progress report, commit owned changes and send coordinator base/head and integration contracts.

Integration contracts: sessions exports `getUserAuth(request)` and `getRequestTornKey(request)`, plus `useSession()` from the credential-free shared client store; normal read-only membership refresh is bounded to five minutes by sessions. No fallback is supplied. Reports owner supplies supported direct-link query; coordinator relays shared visual primitive classes. Existing upstream limiter remains single-instance. Browser evidence will use disposable fixture responses, never a live Torn account or existing DB.

Official Astro routing, components, framework islands and styling guides consulted on 2026-10-21. The approved execution brief supersedes further design permission gates and whole-suite test guidance; coordinator owns integration/full-suite validation.
