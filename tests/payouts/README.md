# Payout regressions

Unit tests (no external services):

```sh
node --import tsx --test tests/payouts/*.test.ts
```

Integration tests only use the explicitly named disposable local fixture and dummy credentials, never DATABASE_URL. Start the container, then the Astro server with matching dummy environment:

```sh
docker run --detach --rm --name rosharan-payouts-fixture-20261013 -e POSTGRES_PASSWORD=payout_fixture_dummy -e POSTGRES_DB=payout_fixture -p 127.0.0.1:55406:5432 postgres:16-alpine
DATABASE_URL=postgresql://postgres:payout_fixture_dummy@127.0.0.1:55406/payout_fixture JWT_SECRET=payout-fixture-dummy-secret npm exec astro dev -- --background --port 4506
PAYOUT_HTTP_TEST=1 PAYOUT_TEST_DATABASE_URL=postgresql://postgres:payout_fixture_dummy@127.0.0.1:55406/payout_fixture node --import tsx --test --test-concurrency=1 tests/payouts/*.test.ts
npm exec astro dev stop
docker stop rosharan-payouts-fixture-20261013
```

Browser QA needs an already-installed Playwright module (no added repository dependency). While Astro dev runs on 4506, run `PAYOUT_PLAYWRIGHT_MODULE=/absolute/path/to/playwright/index.mjs node tests/payouts/run-browser.mjs`. The harness mounts the real PayoutPanel, mocks the capability/mutation endpoint, prevents every external payment navigation, and exercises the same seven scenarios at desktop and mobile sizes; it creates screenshots and removes its temporary bundle.

During the parallel Orca fix wave, route installations, Astro build/check and browser builds through `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- <command>` to respect the shared resource limit.
