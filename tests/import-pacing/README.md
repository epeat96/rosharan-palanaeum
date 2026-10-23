# Shared import owner budget regression

Run `npm test -- tests/imports/pacing.test.ts` and
`node --import tsx tests/import-pacing/browser.mjs` from the repository root.
The browser runner uses only synthetic responses, strips inherited application
credentials, blocks external traffic, and starts/stops isolated background Astro
servers through `astro dev --background`, `status`, `logs`, and `stop`.

The panel polls every 10 seconds, including the first scheduled poll. The worker
pauses 6 seconds between pages and between attacks and revives. With instantaneous
upstream responses, this permits at most 30 worker requests (two fresh identity /
rank proofs plus a data request per page) and six progress authority proofs per
sliding minute. The remaining 24 requests allow ordinary shell permission checks,
control actions and worker credential refresh. Neither proof nor session/write
fence is removed or cached. The shared/local 60/minute limits are unchanged.

The deterministic test runs the actual worker through 55 attack and 55 revive
pages, with zero upstream/database latency and a virtual delay. It feeds every
request into the real local `UpstreamBudget`, together with progress proofs,
shell proofs every 15 seconds, eight clustered control proofs per minute (initial history, create authority/identity,
reconnect, cancel, retry authority/identity, and another reconnect), and two
extra credential refresh proofs per minute (more frequent than the actual
five-minute refresh policy). Maximum traffic is **50 requests in any sliding
60-second window**, including startup and the attacks/revives transition,
leaving **10 requests** beyond this modeled activity. Assertions also retain all
220 worker identity proofs, 220 credential reads and 110 page commits.

The browser test runs the actual hydrated panel for six virtual minutes at `/`
and `/palanaeum/`, recording real fetch timestamps. It combines those timestamps
with the actual worker trace and the same shell/control/refresh load. Both paths
produce six progress proofs and 50 total requests per sliding minute. A synthetic
429 with `Retry-After: 120` causes no polls during the next 110 seconds, retains
the job/cancel controls, and recovers on the 120-second tick. Poll failures wait
at least 60 seconds; numeric server cooldowns are bounded to one hour.

Before the fix, the worker regression exhausted the real limiter at 49 seconds
(**61 requests**, even after reducing modeled polling to ten seconds). The
browser regression independently observed **30 progress proofs/minute** with the
old two-second schedule. The cooldown regression observed eleven unwanted
additional authority requests during the requested 120-second cooldown.

This is a pacing policy for one active import and one progress viewer, not an
unlimited global scheduler. Multiple tabs, concurrent sessions/jobs for one Torn
owner, other tools using that owner's keys, repeated manual reconnects/retries,
and pre-existing traffic can still exhaust the enforced quota. Transient auth
failure/state handling belongs to the companion auth fix; this fixture stubs HTTP
and storage and does not claim PostgreSQL or real Torn integration coverage.

Verification on 2026-10-23: full `npm test` passed 1,026 tests with 106
explicit environment-gated skips and no failures; the focused imports/war UI/
authorization run passed 123 with 37 gated skips. `npm run check` reported zero
errors, zero warnings and 25 hints. No database, production traffic or repository
credential files were used for the new regression; optional PostgreSQL suites
remain for coordinator CI.
