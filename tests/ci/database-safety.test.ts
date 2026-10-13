import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const helper = resolve('tests/helpers/dependencies-database.ts');
test('disposable database safety guard exists', () => assert.ok(existsSync(helper), 'Missing disposable DB guard'));
test('disposable database guard rejects production-shaped URLs before connecting', async () => {
  const { disposableDatabaseUrl } = await import('../helpers/dependencies-database');
  for (const url of [
    'postgres://rosharan_ci:ci-only@prod.example.com/rosharan_ci',
    'postgres://rosharan_ci:ci-only@localhost/production',
    'postgres://postgres:real-password@localhost/rosharan_ci',
    'postgres://rosharan_ci:ci-only@localhost/rosharan_ci?host=production.example.com',
    'https://localhost/rosharan_ci',
  ]) assert.throws(() => disposableDatabaseUrl(url), /disposable/);
  assert.equal(disposableDatabaseUrl('postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci'), 'postgres://rosharan_ci:ci-only@127.0.0.1:54503/rosharan_ci');
});

test('explicit integration commands fail without disposable credentials instead of silently skipping', () => {
  const env = { ...process.env };
  delete env.CI_TEST_DATABASE_URL;
  delete env.NODE_TEST_CONTEXT;
  for (const mode of ['db', 'smoke']) {
    const result = spawnSync(process.execPath, ['--import', import.meta.resolve('tsx'), 'tests/helpers/dependencies-integration.ts', mode], { env, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /local disposable rosharan_ci database/);
  }
});

test('runtime fixture URL derives only fixed dummy DML-role credentials from the guarded local database', async () => {
  const { disposableRuntimeDatabaseUrl } = await import('../helpers/dependencies-database');
  const admin = 'postgres://rosharan_ci:ci-only@127.0.0.1:54514/rosharan_ci';
  const url = new URL(disposableRuntimeDatabaseUrl(admin));
  assert.equal(url.username, 'rosharan_ci_runtime');
  assert.equal(url.password, 'ci-runtime-only-disposable-2026');
  assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '54514'); assert.equal(url.pathname, '/rosharan_ci');
  assert.equal(url.search, ''); assert.equal(url.hash, '');
  for (const bad of [undefined, 'postgres://rosharan_ci:ci-only@production.invalid/rosharan_ci',
    'postgres://rosharan_ci:ci-only@localhost/production', `${admin}?host=production.invalid`,
    'postgres://rosharan_ci_runtime:ci-runtime-only-disposable-2026@127.0.0.1:54514/rosharan_ci']) {
    assert.throws(() => disposableRuntimeDatabaseUrl(bad), /disposable/);
  }
});
