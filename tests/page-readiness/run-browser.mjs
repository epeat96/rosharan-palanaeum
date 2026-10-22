import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';
const root = fileURLToPath(new URL('./fixture/', import.meta.url));
for (const base of process.argv.includes('--root-only') ? ['/'] : ['/', '/palanaeum/']) {
  const server = await isolatedDevServer(root, { ...process.env, READINESS_BASE: base });
  try {
    console.log(await server.start());
    execFileSync(process.execPath, ['tests/page-readiness/browser.mjs'], { stdio: 'inherit', env: { ...process.env, READINESS_URL: server.origin + base, READINESS_CHECKS: process.env.READINESS_CHECKS || '1', READINESS_DEV_ROUTE: existsSync(new URL('../../src/pages/dev/roles.astro', import.meta.url)) ? '1' : '0' } });
  } finally { await server.close(); }
}
