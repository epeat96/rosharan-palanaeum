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
    ? ['tests/ci/migrations.test.ts', 'tests/legacy-archive/postgres.test.ts', 'tests/final-review/payout-identity.test.ts', 'tests/final-review/worker-role.test.ts', 'tests/imports/jobs-postgres.test.ts', 'tests/imports/session-fence-postgres.test.ts', 'tests/imports/shared-budget-postgres.test.ts', 'tests/imports/runtime-postgres.test.ts', 'tests/integration/payout-report.test.ts', 'tests/guides/postgres.test.ts', 'tests/guides/routes.test.ts', 'tests/sessions/postgres.test.ts', 'tests/payouts/http-smoke.test.ts', 'tests/payouts/postgres.test.ts', 'tests/reports/store.test.ts', 'tests/reports/middleware-postgres.test.ts', 'tests/reports/routes.test.ts', 'tests/war-ui/raw-db.test.ts', 'tests/integration/http-contracts.ts', 'tests/war-ui/response-performance.ts']
    : ['tests/ci/browser-smoke.test.ts', 'tests/helpers/dependencies-mobile.mjs', 'tests/sessions/logout-cookie.test.ts', 'tests/roster-admin/permission-notifications.test.ts', 'tests/sessions/browser-check.mjs', 'tests/integration-final/raw-pagination.test.ts'];
  if (mode === 'db') files.push('tests/imports/war-flag-refresh-postgres.test.ts');
  // Apply migrations before route contracts; discovery alone would run these in parallel.
  for (const file of files) {
    const args = file.endsWith('dependencies-mobile.mjs') ? [file] : ['--import', 'tsx', '--test', file];
    const childEnv = { ...env };
    if (file.endsWith('logout-cookie.test.ts')) childEnv.SESSION_COOKIE_BROWSER = '1';
    if (file.endsWith('permission-notifications.test.ts')) childEnv.PERMISSION_UI_CONTRACT = '1';
    if (file.endsWith('sessions/browser-check.mjs')) childEnv.RUN_SESSION_BROWSER = '1';
    if (file.endsWith('raw-pagination.test.ts')) childEnv.RAW_PAGINATION_BROWSER = '1';
    const databaseFlags: Record<string,string> = {
      'tests/legacy-archive/postgres.test.ts': 'RUN_LEGACY_ARCHIVE_POSTGRES',
      'tests/guides/postgres.test.ts': 'RUN_GUIDES_POSTGRES',
      'tests/guides/routes.test.ts': 'RUN_GUIDES_ROUTES',
      'tests/sessions/postgres.test.ts': 'RUN_SESSIONS_POSTGRES',
      'tests/payouts/http-smoke.test.ts': 'RUN_PAYOUT_ROUTES_POSTGRES',
      'tests/payouts/postgres.test.ts': 'RUN_PAYOUT_POSTGRES',
      'tests/reports/store.test.ts': 'RUN_REPORTS_POSTGRES',
      'tests/reports/middleware-postgres.test.ts': 'RUN_REPORT_MIDDLEWARE_POSTGRES',
      'tests/reports/routes.test.ts': 'RUN_REPORT_ROUTES_POSTGRES',
      'tests/war-ui/raw-db.test.ts': 'RUN_RAW_EVENTS_POSTGRES',
      'tests/integration/http-contracts.ts': 'RUN_HTTP_CONTRACTS_POSTGRES',
      'tests/war-ui/response-performance.ts': 'RUN_WAR_RESPONSE_POSTGRES',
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
