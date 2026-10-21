import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { assertRuntimeRole } from '../../scripts/deployment-db-role.mjs';

test('actual bundled worker rejects elevated, owner and DDL roles before claims or healthy markers; DML role runs', { skip: process.env.FINAL_REVIEW_REAL_PG !== '1', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres(), temp = await mkdtemp(join(tmpdir(), 'final-worker-role-'));
  const pool = fixture.admin, role = `final_dml_${process.pid}`, owner = `final_owner_${process.pid}`, ddl = `final_ddl_${process.pid}`;
  const password = randomBytes(24).toString('hex'), id = randomUUID();
  const healthFile = join(temp, 'health.json');
  const env = { NODE_ENV: 'production', PATH: process.env.PATH, DATABASE_URL: fixture.url, JWT_SECRET: randomBytes(40).toString('hex'), SESSION_ENCRYPTION_KEY: randomBytes(32).toString('base64'), TORN_LIMIT_MODE: 'single-instance', TORN_CLIENT_IP_MODE: 'shared', IMPORT_WORKER_HEALTH_FILE: healthFile };
  const run = (url: string) => spawnSync(process.execPath, [join(temp, 'bundle/runner.mjs'), '--once'], { env: { ...env, DATABASE_URL: url }, encoding: 'utf8', timeout: 15000 });
  try {
    const build = spawnSync(process.execPath, ['scripts/build-import-worker.mjs', join(temp, 'bundle')], { encoding: 'utf8' }); assert.equal(build.status, 0, build.stderr);
    // Bundle dependency resolution needs only the existing installed packages.
    const { symlink } = await import('node:fs/promises'); await symlink(join(process.cwd(), 'node_modules'), join(temp, 'node_modules'));
    for (const name of [role, owner, ddl]) await pool.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
    await pool.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ${role},${owner},${ddl}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${role},${owner},${ddl}; GRANT CREATE ON SCHEMA public TO ${ddl}; CREATE TABLE owner_fixture(id int); ALTER TABLE owner_fixture OWNER TO ${owner}`);
    const stages = { attacks: { status: 'pending', checkpoint: 100, pages: 0, rows: 0, inserted: 0, duplicates: 0 }, revives: { status: 'pending', checkpoint: 100, pages: 0, rows: 0, inserted: 0, duplicates: 0 } };
    await pool.query("INSERT INTO import_jobs(id,session_id,user_id,faction_id,range_from,range_to,status,stages,created_at,updated_at) VALUES($1,$2,7,55523,100,200,'queued',$3,1,1)", [id, randomUUID(), JSON.stringify(stages)]);
    const before = (await pool.query('SELECT * FROM import_jobs WHERE id=$1', [id])).rows[0];
    for (const name of ['postgres', owner, ddl]) {
      const url = new URL(fixture.url); if (name !== 'postgres') { url.username = name; url.password = password; }
      const unsafe = new pg.Pool({ connectionString: url.toString() }); try { await assert.rejects(assertRuntimeRole(unsafe)); } finally { await unsafe.end(); }
      await writeFile(healthFile, JSON.stringify({ pid: process.pid, updatedAt: Date.now() }));
      const result = run(url.toString()); assert.notEqual(result.status, 0, `${name} must fail closed: ${result.stderr}`);
      assert.match(result.stderr, /startup rejected/i); assert.doesNotMatch(result.stderr, new RegExp(`${password}|postgresql:|${env.JWT_SECRET}|${env.SESSION_ENCRYPTION_KEY.replace(/[+]/g, '\\+')}`));
      assert.deepEqual((await pool.query('SELECT * FROM import_jobs WHERE id=$1', [id])).rows[0], before);
      assert.equal(await stat(healthFile).catch(() => null), null);
    }
    const safeUrl = new URL(fixture.url); safeUrl.username = role; safeUrl.password = password;
    const dml = new pg.Pool({ connectionString: safeUrl.toString() }); try { await assertRuntimeRole(dml); } finally { await dml.end(); }
    const safe = run(safeUrl.toString()); assert.equal(safe.status, 0, safe.stderr);
    // Missing session fence rejects before any credential or external transport.
    assert.equal((await pool.query('SELECT status FROM import_jobs WHERE id=$1', [id])).rows[0].status, 'failed');
    assert.equal(await stat(healthFile).catch(() => null), null);
    const health = spawnSync(process.execPath, [join(temp, 'bundle/runner.mjs'), '--healthcheck'], { env: { IMPORT_WORKER_HEALTH_FILE: healthFile }, encoding: 'utf8' }); assert.equal(health.status, 1);
  } finally { await fixture.close(); await rm(temp, { recursive: true, force: true }); }
});
