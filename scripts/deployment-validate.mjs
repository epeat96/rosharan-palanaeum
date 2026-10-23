// No caller-provided URL is used: every database and credential is disposable.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import pg from 'pg';
import { migrateDatabase } from './deployment-migrate.mjs';
import { backupDatabase } from './deployment-backup.mjs';
import { restoreDatabase } from './deployment-restore.mjs';
import { assertRuntimeRole } from './deployment-db-role.mjs';

function docker(args) {
  const result = spawnSync('docker', args, { encoding: 'utf8', env: process.env });
  if (result.status !== 0) throw new Error(`Disposable Docker command failed: ${result.stderr}`);
  return result.stdout.trim();
}

const suffix = randomBytes(6).toString('hex');
const container = `rosharan-deployment-validation-${suffix}`;
const network = `${container}-network`;
const appContainer = `${container}-app`;
const runtimeImage = process.argv.find((arg) => arg.startsWith('--image='))?.slice('--image='.length);
const migrationImage = process.argv.find((arg) => arg.startsWith('--migration-image='))?.slice('--migration-image='.length);
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'));
const appPort = Number(process.env.DEPLOYMENT_VALIDATION_PORT || '4501');
assert.ok(Number.isInteger(appPort) && appPort > 1024 && appPort < 65536);
const appOrigin = `http://127.0.0.1:${appPort}`;
const directory = mkdtempSync(resolve(tmpdir(), 'rosharan-deployment-validation-'));
const password = `${randomBytes(16).toString('hex')}@:/%#$?`;
const runtimePassword = `${randomBytes(16).toString('hex')}@:/%#$?`;
const previousClientContainer = process.env.DEPLOYMENT_PG_CLIENT_CONTAINER;
let started = false;
let networkStarted = false;
let appStarted = false;
try {
  docker(['network', 'create', network]);
  networkStarted = true;
  docker(['run', '-d', '--name', container, '-e', 'POSTGRES_USER=rosharan', '-e', `POSTGRES_PASSWORD=${password}`,
    '-e', 'POSTGRES_DB=rosharan_db', '-e', 'POSTGRES_RUNTIME_USER=rosharan_runtime', '-e', `POSTGRES_RUNTIME_PASSWORD=${runtimePassword}`,
    '--network', network, '--network-alias', 'db', '-p', '127.0.0.1::5432', '-v', `${resolve('scripts/deployment-init-db.sh')}:/docker-entrypoint-initdb.d/10-runtime-role.sh:ro`, 'postgres:16-alpine@sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea']);
  started = true;
  const port = docker(['port', container, '5432/tcp']).split(':').at(-1);
  const url = (database, role = 'rosharan') => `postgresql://${role}:${encodeURIComponent(role === 'rosharan' ? password : runtimePassword)}@127.0.0.1:${port}/${database}`;
  const config = (database) => ({ NODE_ENV: 'production', MIGRATION_DATABASE_URL: url(database), DATABASE_URL: url(database, 'rosharan_runtime'), POSTGRES_RUNTIME_USER: 'rosharan_runtime', POSTGRES_PASSWORD: password, POSTGRES_RUNTIME_PASSWORD: runtimePassword });
  const clientFor = (database, role = 'rosharan') => new pg.Client({ connectionString: url(database, role), connectionTimeoutMillis: 1000 });
  let admin;
  for (let attempt = 0; attempt < 100; attempt++) {
    const candidate = clientFor('rosharan_db');
    try { await candidate.connect(); admin = candidate; break; }
    catch { await candidate.end(); await new Promise((resolve) => setTimeout(resolve, 200)); }
  }
  if (!admin) throw new Error('Disposable Postgres did not become ready');
  try {
    for (const database of ['deployment_clean', 'deployment_older', 'deployment_untracked', 'deployment_failed', 'deployment_restore']) await admin.query(`CREATE DATABASE ${database}`);
  } finally { await admin.end(); }

  await migrateDatabase(config('deployment_clean'));
  await migrateDatabase(config('deployment_clean'));
  if (migrationImage) {
    const containerConfig = { ...config('deployment_clean'),
      MIGRATION_DATABASE_URL: `postgresql://rosharan:${encodeURIComponent(password)}@db:5432/deployment_clean`,
      DATABASE_URL: `postgresql://rosharan_runtime:${encodeURIComponent(runtimePassword)}@db:5432/deployment_clean` };
    docker(['run', '--rm', '--network', network, '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
      ...Object.entries(containerConfig).flatMap(([key, value]) => ['-e', `${key}=${value}`]), migrationImage]);
    console.log('PASS restricted one-shot migration image applies committed history');
  }
  const clean = clientFor('deployment_clean');
  await clean.connect();
  try {
    assert.equal((await clean.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')).rows[0].count, journal.entries.length);
    await clean.query("INSERT INTO reports(name, faction_id, data) VALUES ('restore-fixture', 17, '{\"source\":\"disposable\"}')");
    await assert.rejects(assertRuntimeRole(clean), /DML permissions only/);
  } finally { await clean.end(); }
  const runtime = clientFor('deployment_clean', 'rosharan_runtime');
  await runtime.connect();
  try {
    await assertRuntimeRole(runtime);
    assert.equal((await runtime.query('SELECT count(*)::int AS count FROM reports WHERE faction_id=17')).rows[0].count, 1);
    await assert.rejects(runtime.query('CREATE TABLE runtime_must_not_create(id int)'), { code: '42501' });
    await assert.rejects(runtime.query('SELECT * FROM drizzle.__drizzle_migrations'), { code: '42501' });
  } finally { await runtime.end(); }
  console.log('PASS clean history, repeat deployment, runtime DML and denied DDL/ledger access');

  const olderFolder = resolve(directory, 'older');
  mkdirSync(resolve(olderFolder, 'meta'), { recursive: true });
  writeFileSync(resolve(olderFolder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
  const firstSql = `${journal.entries[0].tag}.sql`;
  copyFileSync(resolve('drizzle', firstSql), resolve(olderFolder, firstSql));
  await migrateDatabase(config('deployment_older'), olderFolder);
  const older = clientFor('deployment_older');
  await older.connect();
  try {
    await older.query("INSERT INTO reports(name, data) VALUES ('preserved-legacy-report', '{\"legacy\":true}')");
    await assert.rejects(migrateDatabase(config('deployment_older')), /faction_id backfill/);
    // Known disposable fixture mapping; production requires operator review.
    await older.query('ALTER TABLE reports ADD COLUMN faction_id bigint');
    await older.query('UPDATE reports SET faction_id = 17');
  } finally { await older.end(); }
  await migrateDatabase(config('deployment_older'));
  const upgraded = clientFor('deployment_older');
  await upgraded.connect();
  try {
    const row = (await upgraded.query("SELECT faction_id, data FROM reports WHERE name='preserved-legacy-report'")).rows[0];
    assert.equal(row.faction_id, '17');
    assert.deepEqual(row.data, { legacy: true, provenance: { version: 1, trust: 'legacy-unverified' } });
  } finally { await upgraded.end(); }
  console.log('PASS older tracked schema preserves data after explicit known-faction backfill');

  const untracked = clientFor('deployment_untracked');
  await untracked.connect();
  try { await untracked.query('CREATE TABLE legacy_fixture(id int)'); }
  finally { await untracked.end(); }
  await assert.rejects(migrateDatabase(config('deployment_untracked')), /Untracked existing schema/);
  const failedFolder = resolve(directory, 'failed');
  mkdirSync(resolve(failedFolder, 'meta'), { recursive: true });
  copyFileSync(resolve(olderFolder, 'meta/_journal.json'), resolve(failedFolder, 'meta/_journal.json'));
  writeFileSync(resolve(failedFolder, firstSql), `${readFileSync(resolve('drizzle', firstSql), 'utf8')}\n--> statement-breakpoint\nSELECT missing_fixture_column;`);
  await assert.rejects(migrateDatabase(config('deployment_failed'), failedFolder));
  const failed = clientFor('deployment_failed');
  await failed.connect();
  try { assert.equal((await failed.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'")).rows[0].count, 0); }
  finally { await failed.end(); }
  await migrateDatabase(config('deployment_failed'));
  writeFileSync(resolve(olderFolder, firstSql), '-- checksum drift fixture');
  await assert.rejects(migrateDatabase(config('deployment_clean'), olderFolder), /history differs/);
  console.log('PASS untracked schemas/checksum drift rejected, failed SQL rolls back, corrected deployment retries');

  process.env.DEPLOYMENT_PG_CLIENT_CONTAINER = container;
  const archive = await backupDatabase(resolve(directory, 'backups'), url('deployment_clean'));
  assert.equal(statSync(archive).mode & 0o777, 0o600);
  await restoreDatabase(archive, url('deployment_restore'), 'deployment_restore');
  await migrateDatabase(config('deployment_restore'));
  const restored = clientFor('deployment_restore');
  await restored.connect();
  try {
    assert.deepEqual((await restored.query("SELECT data FROM reports WHERE name='restore-fixture' AND faction_id=17")).rows[0].data, { source: 'disposable' });
    assert.equal((await restored.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')).rows[0].count, journal.entries.length);
  } finally { await restored.end(); }
  await assert.rejects(restoreDatabase(archive, url('deployment_restore'), 'deployment_restore'), /not empty/);
  console.log('PASS private pg_dump archive, empty-target restore, data/history preserved, nonempty restore refused');
  if (runtimeImage) {
    const signingKey = randomBytes(32).toString('hex');
    const settings = ['-e', `SESSION_ENCRYPTION_KEY=${randomBytes(32).toString('base64')}`, '-e', 'TORN_LIMIT_MODE=single-instance', '-e', 'TORN_CLIENT_IP_MODE=shared'];
    const runtimeUrl = `postgresql://rosharan_runtime:${encodeURIComponent(runtimePassword)}@db:5432/deployment_clean`;
    const invalid = spawnSync('docker', ['run', '--rm', '--network', network, ...settings, '-e', `DATABASE_URL=${runtimeUrl}`, '-e', 'JWT_SECRET=rosharan-palanaeum-fallback-dev-secret-42', runtimeImage], { encoding: 'utf8' });
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /JWT_SECRET/);
    const adminCredentials = spawnSync('docker', ['run', '--rm', '--network', network, ...settings, '-e', `DATABASE_URL=postgresql://rosharan:${encodeURIComponent(password)}@db:5432/deployment_clean`, '-e', `JWT_SECRET=${signingKey}`, runtimeImage], { encoding: 'utf8' });
    assert.notEqual(adminCredentials.status, 0);
    assert.match(adminCredentials.stderr, /DML permissions only/);
    docker(['run', '-d', '--name', appContainer, '--network', network, '--read-only', '--tmpfs', '/tmp:size=16m,mode=1777', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
      '--health-interval', '1s', '-p', `127.0.0.1:${appPort}:4321`, ...settings, '-e', `DATABASE_URL=${runtimeUrl}`, '-e', `JWT_SECRET=${signingKey}`, runtimeImage]);
    appStarted = true;
    let healthy = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await fetch(`${appOrigin}/rosharan-palanaeum/api/health`, { signal: AbortSignal.timeout(1000) });
        if (response.status === 200 && (await response.json()).status === 'ok') { healthy = true; break; }
      } catch { /* wait for the disposable server */ }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(healthy, `built container must become healthy on port ${appPort}`);
    assert.equal(docker(['exec', appContainer, 'id', '-u']), '1000');
    docker(['exec', appContainer, 'node', 'scripts/deployment-healthcheck.mjs']);
    assert.equal((await fetch(`${appOrigin}/rosharan-palanaeum/`)).status, 200);
    console.log('PASS built runtime health probe and subpath response before DB outage');
    docker(['stop', container]);
    assert.equal((await fetch(`${appOrigin}/rosharan-palanaeum/api/health`)).status, 503);
    console.log('PASS built non-root read-only runtime serves subpath, rejects fallback JWT and reports DB outage as 503');
  }
} catch (error) {
  if (appStarted) console.error(docker(['logs', appContainer]));
  throw error;
} finally {
  if (previousClientContainer === undefined) delete process.env.DEPLOYMENT_PG_CLIENT_CONTAINER;
  else process.env.DEPLOYMENT_PG_CLIENT_CONTAINER = previousClientContainer;
  if (appStarted) docker(['rm', '-fv', appContainer]);
  if (started) docker(['rm', '-fv', container]);
  if (networkStarted) docker(['network', 'rm', network]);
  rmSync(directory, { recursive: true, force: true });
}
