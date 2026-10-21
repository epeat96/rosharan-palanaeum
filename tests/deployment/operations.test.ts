import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { migrateDatabase } from '../../scripts/deployment-migrate.mjs';

test('migration rejects missing, mismatched and reused DB passwords before connecting', async () => {
  const owner = 'dummy-owner-secret-with-32-characters';
  const runtime = 'dummy-runtime-secret-with-32-characters';
  const env = { NODE_ENV: 'production', POSTGRES_RUNTIME_USER: 'runtime', POSTGRES_PASSWORD: owner, POSTGRES_RUNTIME_PASSWORD: runtime,
    MIGRATION_DATABASE_URL: `postgresql://owner:${owner}@127.0.0.1:1/app`, DATABASE_URL: `postgresql://runtime:${runtime}@127.0.0.1:1/app` };
  await assert.rejects(migrateDatabase({ ...env, POSTGRES_PASSWORD: undefined }), /POSTGRES_PASSWORD/);
  await assert.rejects(migrateDatabase({ ...env, POSTGRES_RUNTIME_PASSWORD: owner }), /Distinct raw Postgres passwords/);
  await assert.rejects(migrateDatabase({ ...env, POSTGRES_PASSWORD: runtime, MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL.replace(owner, runtime) }), /Distinct raw Postgres passwords/);
});

test('backup keeps a private complete archive and cleans up a failed dump', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'deployment-backup-test-'));
  try {
    const client = resolve(dir, 'pg_dump');
    writeFileSync(client, '#!/bin/sh\nprintf "fixture archive"\n', { mode: 0o700 });
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, BACKUP_DATABASE_URL: 'postgresql://backup:fixture-strong-db-secret@localhost/app' };
    const command = [resolve('scripts/deployment-backup.mjs'), dir];
    const result = spawnSync(process.execPath, command, { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const archives = readdirSync(dir).filter((file) => file.endsWith('.dump'));
    assert.equal(archives.length, 1);
    assert.equal(statSync(resolve(dir, archives[0])).mode & 0o777, 0o600);
    assert.equal(readFileSync(resolve(dir, archives[0]), 'utf8'), 'fixture archive');
    writeFileSync(client, '#!/bin/sh\nprintf "partial"\nexit 1\n', { mode: 0o700 });
    const failed = spawnSync(process.execPath, command, { env, encoding: 'utf8' });
    assert.notEqual(failed.status, 0);
    assert.equal(readdirSync(dir).filter((file) => /\.dump|\.partial/.test(file)).length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('restore refuses a target without an explicit matching confirmation', () => {
  const result = spawnSync(process.execPath, ['scripts/deployment-restore.mjs', '/tmp/not-an-archive'], {
    env: { ...process.env, RESTORE_DATABASE_URL: 'postgresql://backup:fixture-strong-db-secret@localhost/app' }, encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /confirm-empty-target/);
});

test('startup rejects configuration before attempting to load any server', () => {
  const env = { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'replace_with_secure_random_jwt_secret', SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64'), SESSION_ENCRYPTION_PREVIOUS_KEYS:'', DATABASE_URL: 'postgresql://runtime:fixture-strong-db-secret@localhost/app' };
  const result = spawnSync(process.execPath, ['scripts/deployment-start.mjs'], { env, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET/);
  assert.ok(!result.stderr.includes('ERR_MODULE_NOT_FOUND'));
});
