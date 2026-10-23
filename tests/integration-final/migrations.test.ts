import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { disposableDatabaseUrl } from '../helpers/dependencies-database';
import { migrateDatabase } from '../../scripts/deployment-migrate.mjs';
import { assertRuntimeRole } from '../../scripts/deployment-db-role.mjs';
import { postgresSessionRepository } from '../../src/lib/session-repository';
import { createSessionService, SESSION_IDLE_MS } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
import { runSessionExpiryCleanup } from '../../src/lib/session-cleanup';
import { createSecurityEventRecorder } from '../../src/lib/security-events';

const enabled = process.env.INTEGRATION_FINAL_DB === '1';
const expected = 'postgresql://rosharan_ci:ci-only@127.0.0.1:5459/rosharan_ci';
const ownerPassword = 'ci-migration-only-disposable-2026';
const runtimePassword = 'ci-runtime-only-disposable-2026';
const env = {
  MIGRATION_DATABASE_URL: 'postgresql://rosharan_ci_migration:'+ownerPassword+'@127.0.0.1:5459/rosharan_ci',
  DATABASE_URL: 'postgresql://rosharan_ci_runtime:'+runtimePassword+'@127.0.0.1:5459/rosharan_ci',
  POSTGRES_PASSWORD: ownerPassword, POSTGRES_RUNTIME_PASSWORD: runtimePassword, POSTGRES_RUNTIME_USER: 'rosharan_ci_runtime',
};

test('fresh and pg_dump-restored migrations retain history/backfills and enforce runtime DML-only roles', { skip: !enabled, timeout: 60000 }, async () => {
  assert.equal(disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL), expected);
  const container = 'audit2-integration-pg-33758696';
  const inspection = JSON.parse(execFileSync('docker',['inspect',container],{encoding:'utf8'}))[0];
  assert.equal(inspection.Config.Env.includes('POSTGRES_DB=rosharan_ci'),true);
  assert.equal(inspection.HostConfig.PortBindings['5432/tcp'][0].HostPort,'5459');
  const admin = new pg.Client({ connectionString: expected }); await admin.connect();
  let migration: pg.Client | undefined; let runtime: pg.Pool | undefined;
  const scratch = await mkdtemp(join(tmpdir(),'audit2-integration-migrations-'));
  try {
    // CI smoke intentionally drops its temporary runtime role. Recreate each
    // owned fixture role independently when the migration role already exists.
    for (const [name,password] of [['rosharan_ci_migration',ownerPassword],['rosharan_ci_runtime',runtimePassword]]) {
      try { await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}'`); }
      catch (error: any) { if(error.code !== '42710') throw error; }
    }
    await admin.query('GRANT CREATE ON DATABASE rosharan_ci TO rosharan_ci_migration; REVOKE CREATE ON DATABASE rosharan_ci FROM PUBLIC, rosharan_ci_runtime');
    const reset = async () => { await admin.query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public AUTHORIZATION rosharan_ci_migration'); };
    migration = new pg.Client({ connectionString: env.MIGRATION_DATABASE_URL }); await migration.connect();
    runtime = new pg.Pool({ connectionString: env.DATABASE_URL });
    const validateRoles = async () => {
      const client = await runtime!.connect();
      try {
        await assertRuntimeRole(client);
        const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows;
        assert.equal(tables.length,14);
        for (const {tablename} of tables) {
          for (const privilege of ['SELECT','INSERT','UPDATE','DELETE']) {
            const privileges = await client.query('SELECT has_table_privilege(current_user,$1,$2) AS allowed',[tablename,privilege]);
            assert.equal(privileges.rows[0].allowed,true,`${tablename} ${privilege}`);
          }
        }
        await assert.rejects(client.query('CREATE TABLE public.forbidden(id integer)'), { code:'42501' });
        await assert.rejects(client.query('ALTER TABLE reports ADD COLUMN forbidden integer'), { code:'42501' });
        await assert.rejects(client.query('SELECT * FROM drizzle.__drizzle_migrations'), { code:'42501' });
      } finally { client.release(); }
      await migration!.query('CREATE TABLE integration_default_grants(id integer)');
      await runtime!.query('INSERT INTO integration_default_grants VALUES (1)');
      assert.equal((await runtime!.query('SELECT id FROM integration_default_grants')).rows[0].id,1);
      await runtime!.query('UPDATE integration_default_grants SET id=2');
      await runtime!.query('DELETE FROM integration_default_grants');
      await migration!.query('DROP TABLE integration_default_grants');
    };
    await reset();
    await migrateDatabase(env); await validateRoles(); await migrateDatabase(env);
    const journal = JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
    assert.equal((await migration.query('SELECT count(*)::int n FROM drizzle.__drizzle_migrations')).rows[0].n,journal.entries.length);

    // Restore an actual tracked pre-upgrade dump, including arbitrary legacy JSON and payout locks.
    await reset(); await mkdir(join(scratch,'meta'));
    const oldJournal = {...journal,entries:journal.entries.filter((entry:any)=>entry.idx<4)};
    await writeFile(join(scratch,'meta/_journal.json'),JSON.stringify(oldJournal));
    for (const entry of oldJournal.entries) await copyFile(`drizzle/${entry.tag}.sql`,join(scratch,`${entry.tag}.sql`));
    await migrate(drizzle(migration),{migrationsFolder:scratch});
    const legacy = { provenance:{trust:'server-generated',forged:true},members:[{id:42}],
      payouts:{revision:9,accepted:true,distribution:[{id:42,amount:1234}],acknowledgement:'unknown',locked:true,history:[{revision:8,accepted:true}]} };
    await migration.query('INSERT INTO reports(name,faction_id,created_at,data) VALUES ($1,55523,1700000000,$2)', ['Retained accepted payout',legacy]);
    await migration.query("INSERT INTO attacks(id,started) VALUES (101,1700000000); INSERT INTO revives(id,timestamp) VALUES (202,1700000000); INSERT INTO guides(slug,title,description,author,\"pubDate\",content) VALUES ('legacy','Legacy','Kept','Historical author',1700000000000,'unchanged')");
    const dump = execFileSync('docker',['exec',container,'pg_dump','-U','rosharan_ci','-d','rosharan_ci','--schema=public','--schema=drizzle','--no-owner','--no-acl']);
    await admin.query('DROP SCHEMA public CASCADE; DROP SCHEMA drizzle CASCADE');
    execFileSync('docker',['exec','-i',container,'psql','-U','rosharan_ci_migration','-d','rosharan_ci','--quiet','--set=ON_ERROR_STOP=1'],{input:dump,stdio:['pipe','pipe','pipe']});
    await migrateDatabase(env); await validateRoles();
    const report=(await runtime.query('SELECT * FROM reports WHERE faction_id=55523')).rows[0];
    assert.equal(report.updated_at,'1700000000'); assert.equal(report.revision,1); assert.match(report.id,/^[a-f\d-]{36}$/);
    assert.equal(report.snapshot_trust,'legacy-unverified'); assert.deepEqual(report.versions,[]);
    assert.deepEqual(report.data,{...legacy,provenance:{version:1,trust:'legacy-unverified'}});
    assert.deepEqual((await runtime.query('SELECT kind,event_id FROM import_legacy_retention ORDER BY kind')).rows,[{kind:'attacks',event_id:'101'},{kind:'revives',event_id:'202'}]);
    assert.equal((await runtime.query('SELECT count(*)::int n FROM import_ownership')).rows[0].n,0);
    const guide=(await runtime.query('SELECT * FROM guides')).rows[0]; assert.equal(guide.author,'Historical author'); assert.equal(guide.pubDate,'1700000000000'); assert.equal(guide.updated_by,null); assert.equal(guide.revision,1);
    await assert.rejects(runtime.query("UPDATE reports SET revision=0"),{code:'23514'});
    await assert.rejects(runtime.query("UPDATE reports SET snapshot_trust='client-trusted'"),{code:'23514'});
    await assert.rejects(runtime.query("UPDATE reports SET versions='{}'::jsonb"),{code:'23514'});
    await assert.rejects(runtime.query("INSERT INTO import_legacy_retention VALUES ('private-kind',999)"),{code:'23514'});

    const now=Date.now();const actor={id:123,name:'private-name',factionId:55523,position:'Leader'};
    const store=postgresSessionRepository(runtime);
    const service=createSessionService({repository:store,cipher:createCredentialCipher([randomBytes(32)]),validate:async()=>actor,now:()=>now});
    const sessions=[];for(let i=0;i<4;i++)sessions.push(await service.create(actor,'private-raw-key'));
    await runtime.query('UPDATE sessions SET last_seen_at=$2 WHERE id=$1',[sessions[0].id,now-SESSION_IDLE_MS-1]);
    await runtime.query('UPDATE sessions SET expires_at=$2 WHERE id=$1',[sessions[1].id,now-1]);
    await runtime.query('UPDATE sessions SET revoked_at=$2 WHERE id=$1',[sessions[2].id,now-1]);
    const lines:string[]=[]; const record=createSecurityEventRecorder({stderr:line=>lines.push(line)});
    assert.equal(await runSessionExpiryCleanup(store,now,record),3);
    const events=lines.map(line=>JSON.parse(line));assert.equal(events.length,2);
    assert.ok(events.every(event=>event.actorId===123&&event.factionId===55523&&event.action==='revoke'&&event.outcome==='success'));
    assert.doesNotMatch(lines.join(''),/private-|credential|token_hash/);
    assert.equal((await runtime.query('SELECT count(*)::int n FROM sessions WHERE credential IS NOT NULL')).rows[0].n,1);
    assert.equal(await runSessionExpiryCleanup(store,now,record),0);assert.equal(lines.length,2);
    await migration.query('REVOKE UPDATE ON sessions FROM rosharan_ci_runtime');
    await assert.rejects(runSessionExpiryCleanup(store,now,record),{code:'42501'});
    assert.equal(JSON.parse(lines[2]).outcome,'failure');assert.equal(lines.length,3);
    await migration.query('GRANT UPDATE ON sessions TO rosharan_ci_runtime');
  } finally { await runtime?.end(); await migration?.end(); await admin.end(); await rm(scratch,{recursive:true,force:true}); }
});
