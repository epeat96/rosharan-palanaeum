# Payout regressions

Unit tests need no external services:

```sh
node --import tsx --test tests/payouts/*.test.ts
```

The following opt-ins create and remove their own UUID-named pinned PostgreSQL containers, use dynamic loopback ports and apply the entire committed migration journal. They ignore external database URLs; no server or preexisting schema is needed.

```sh
RUN_PAYOUT_POSTGRES=1 node --import tsx --test tests/payouts/postgres.test.ts
RUN_PAYOUT_ROUTES_POSTGRES=1 node --import tsx --test tests/payouts/http-smoke.test.ts
```

`http-smoke.test.ts` now tests the actual handler with genuine encrypted, revocable PostgreSQL sessions via `databaseSessionToken`, shared admission and synthetic Torn HTTP responses. It validates saved report UUID/revision, role/faction/body boundaries, concurrent confirmations, correction conflicts and payment history. It does not start a listening HTTP server. Actual production transport at both bases belongs to `npm run test:smoke` and `tests/integration-final/product-browser.test.ts` under the integrator's owned fixtures/builds.

The old fixed55406/4506 setup, `PAYOUT_HTTP_TEST`, `PAYOUT_TEST_DATABASE_URL`, `run-browser.mjs` and its obsolete bundled browser fixture are retired. `run-browser.mjs` fails with a replacement command; retirement is not a pass. Current 500/network mutation failures require reloading because persistence may have succeeded; the old assertion permitting an immediate retry was invalid.

Reuse the supported mobile view fixture for focused client behavior:

```sh
RUN_PAYOUT_BROWSER=1 MOBILE_BASE_URL=http://127.0.0.1:<owned-port> node --test tests/payouts/browser.test.mjs
```

Start/stop that server with `tests/helpers/isolated-dev-server.mjs` as shown in [the theme fixture instructions](../theme/README.md). The test intercepts API responses, blocks external network/payment navigation, and checks member controls, editable 4xx drafts, payment navigation without mutation, and reflow at desktop/mobile widths. This is view evidence; the PG tests establish server authority and payment history. Current pending/uncertain acknowledgement/correction keyboard behavior is covered by `tests/mobile-design/browser.test.mjs`; actual persisted unknown acknowledgement is covered by `tests/integration-final/product-browser.test.ts`.

Full coverage mapping and flags: [legacy fixture report](../../docs/superpowers/progress/2026-10-21-legacy-fixtures.md).
