import { spawnSync } from 'node:child_process';
import { disposableDatabaseUrl } from './dependencies-database';

try {
  disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
  const mode = process.argv[2];
  if (!['db', 'smoke'].includes(mode)) throw new Error('Expected integration mode db or smoke.');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  if (mode === 'db') {
    env.IMPORT_TEST_DATABASE_URL = disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
    env.FINAL_REVIEW_REAL_PG = '1';
  }
  if (mode === 'smoke') env.CI_BROWSER_SMOKE = '1';
  const files = mode === 'db'
    ? ['tests/ci/migrations.test.ts', 'tests/final-review/payout-identity.test.ts', 'tests/final-review/worker-role.test.ts', 'tests/imports/jobs-postgres.test.ts', 'tests/imports/session-fence-postgres.test.ts', 'tests/imports/shared-budget-postgres.test.ts', 'tests/imports/runtime-postgres.test.ts', 'tests/integration/payout-report.test.ts', 'tests/guides/postgres.test.ts', 'tests/guides/routes.test.ts', 'tests/sessions/postgres.test.ts', 'tests/payouts/http-smoke.test.ts']
    : ['tests/ci/browser-smoke.test.ts', 'tests/helpers/dependencies-mobile.mjs', 'tests/sessions/logout-cookie.test.ts', 'tests/roster-admin/permission-notifications.test.ts'];
  // Apply migrations before route contracts; discovery alone would run these in parallel.
  for (const file of files) {
    const args = file.endsWith('dependencies-mobile.mjs') ? [file] : ['--import', 'tsx', '--test', file];
    const childEnv = { ...env };
    if (file.endsWith('logout-cookie.test.ts')) childEnv.SESSION_COOKIE_BROWSER = '1';
    if (file.endsWith('permission-notifications.test.ts')) childEnv.PERMISSION_UI_CONTRACT = '1';
    const databaseFlags: Record<string,string> = {
      'tests/guides/postgres.test.ts': 'RUN_GUIDES_POSTGRES',
      'tests/guides/routes.test.ts': 'RUN_GUIDES_ROUTES',
      'tests/sessions/postgres.test.ts': 'RUN_SESSIONS_POSTGRES',
      'tests/payouts/http-smoke.test.ts': 'RUN_PAYOUT_ROUTES_POSTGRES',
    };
    if (databaseFlags[file]) childEnv[databaseFlags[file]] = '1';
    const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: childEnv });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    if (process.exitCode) break;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
