import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const root = fileURLToPath(new URL('./roster-fixture/', import.meta.url));
const astro = fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs', import.meta.url));
function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, { cwd: repo, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Fixture command exited ${result.status}`);
}
try {
  run([astro, 'dev', '--root', root, '--host', '127.0.0.1', '--port', '4604', '--background']);
  const status = spawnSync(process.execPath, [astro, 'dev', 'status', '--root', root], { cwd: repo, encoding: 'utf8' });
  if (!status.stdout?.includes('http://127.0.0.1:4604')) throw new Error('Fixture did not bind assigned port 4604');
  run([fileURLToPath(new URL('./roster-browser.mjs', import.meta.url))]);
  run(['scripts/run-tests.mjs', 'tests/roster-admin/browser.test.ts'], { ...process.env, BROWSER_BASE_URL: 'http://127.0.0.1:4604' });
} finally { run([astro, 'dev', 'stop', '--root', root]); }
