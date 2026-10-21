# Supported theme and payout browser checks

Both checks reuse `tests/mobile-design/fixture`; neither signs JWTs or starts another application transport harness. They preserve the valid theme assertions and current payout view behavior, block external network, and produce no screenshots. Missing flags explicitly skip; opted-in failures remain failures.

With a mobile fixture already running on an owned loopback port:

```sh
RUN_THEME_BROWSER=1 MOBILE_BASE_URL=http://127.0.0.1:<owned-port> node --test tests/theme/browser-check.mjs
RUN_PAYOUT_BROWSER=1 MOBILE_BASE_URL=http://127.0.0.1:<owned-port> node --test tests/payouts/browser.test.mjs
```

To create a fresh dynamic-port background fixture and always stop it, reuse this lifecycle helper (no build, existing installed dependencies only):

```sh
node --input-type=module <<'JS'
import { isolatedDevServer } from './tests/helpers/isolated-dev-server.mjs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const env = { ...process.env, NODE_ENV: 'development', MOBILE_BASE_PATH: '/' };
const server = await isolatedDevServer(resolve('tests/mobile-design/fixture'), env);
try {
  await server.start();
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1',
    'tests/theme/browser-check.mjs', 'tests/payouts/browser.test.mjs'], {
    env: { ...env, MOBILE_BASE_URL: server.origin, RUN_THEME_BROWSER: '1', RUN_PAYOUT_BROWSER: '1' },
    stdio: 'inherit', timeout: 150000,
  });
  process.exitCode = result.status ?? 1;
} finally { await server.close(); }
JS
```

The helper refuses existing locks, uses `astro dev --background` / `astro dev stop`, an OS-assigned loopback port and a temporary Vite cache, and allows linked installed dependencies to be served without modifying them. Use `MOBILE_BASE_PATH=/palanaeum` and the matching URL prefix for subpath view checks. The integrator can append both files to its existing mobile test invocation and enable the two flags with the same `MOBILE_BASE_URL`.

Theme assertions cover filled badges/alerts/disabled control contrast, metadata/table readability, full row opacity, numeric glyphs, border/radius tokens, reduced motion, visible keyboard focus and body overflow at1280/320px. The older authenticated dashboard/roster/accolades navigation probes map to current production browser and CI smoke coverage, detailed in the [legacy fixture report](../../docs/superpowers/progress/2026-10-21-legacy-fixtures.md).
