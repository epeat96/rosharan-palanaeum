import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp, mkdir, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { ReportStore } from '../../src/lib/report-store';
import { generateSnapshot } from '../../src/lib/report-snapshot';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { applyPayoutMutation } from '../../src/lib/payout-service';
import { migrateDatabase } from '../../scripts/deployment-migrate.mjs';

const enabled = process.env.RUN_LEGACY_ARCHIVE_POSTGRES === '1';
const manifest = JSON.parse(await readFile(new URL('./manifest.json',import.meta.url),'utf8'));
const canonical = (value:any) => JSON.stringify(value,(_key,v)=>v && typeof v==='object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
const sha = (value:any) => createHash('sha256').update(canonical(value)).digest('hex');
const actor = {id:99,name:'Current viewer',factionId:53765,position:'Leader'};
const snapshot = () => generateSnapshot([],[],{factionId:53765,factionName:'Current Family',from:1,to:100,warId:null,outcome:'victory',outcomeSource:'leadership-override',generatedAt:100,rosterAt:100,roster:[{id:7,name:'Member',role:'Recruit'}],coverage:{status:'unknown',attacks:0,revives:0}});
const query = {limit:100,offset:0,q:'',sort:'name' as const,direction:'asc' as const,archived:'all' as const};

test('self-contained archive migration retains five exact source snapshots, payouts and unknowns on fresh and tracked upgrade', {skip:!enabled,timeout:120000}, async()=>{
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  const scratch = await mkdtemp(join(tmpdir(),'legacy-archive-migrations-'));
  try {
    // Use the deployment entry point and its real ledger/transaction conventions.
    const ownerPassword='legacy_fixture_owner_password';
    const runtimePassword='legacy_fixture_runtime_password';
    await pool.query(`CREATE ROLE legacy_archive_owner LOGIN PASSWORD '${ownerPassword}'; CREATE ROLE legacy_archive_runtime LOGIN PASSWORD '${runtimePassword}'; GRANT CREATE ON DATABASE transaction_fixture TO legacy_archive_owner`);
    const ownerUrl=new URL(fixture.url);ownerUrl.username='legacy_archive_owner';ownerUrl.password=ownerPassword;
    const runtimeUrl=new URL(fixture.url);runtimeUrl.username='legacy_archive_runtime';runtimeUrl.password=runtimePassword;
    const env={MIGRATION_DATABASE_URL:ownerUrl.href,DATABASE_URL:runtimeUrl.href,POSTGRES_PASSWORD:ownerPassword,POSTGRES_RUNTIME_PASSWORD:runtimePassword,POSTGRES_RUNTIME_USER:'legacy_archive_runtime'};
    const reset=()=>pool.query('DROP SCHEMA public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public AUTHORIZATION legacy_archive_owner');
    const verify=async(foreignCount=0)=>{
      const rows=(await pool.query('SELECT * FROM reports WHERE faction_id=53765 ORDER BY created_at')).rows;
      assert.equal(rows.length,5);
      for (const [i,row] of rows.entries()) {
        const source=manifest[i];
        assert.equal(row.id,source.id);assert.equal(row.name,source.name);
        assert.equal(Number(row.created_at),source.created_at);assert.equal(row.updated_at,row.created_at);
        assert.equal(row.revision,1);assert.equal(row.created_by,null);assert.equal(row.updated_by,null);
        assert.equal(row.archived_at,null);assert.equal(row.parent_id,null);assert.deepEqual(row.versions,[]);
        assert.equal(row.war_result,'unknown');assert.equal(row.snapshot_trust,'legacy-unverified');
        assert.equal(row.data.meta.ourFactionName,'Rosharan Vanguard');
        assert.deepEqual(row.data.provenance,{version:1,trust:'legacy-unverified'});
        const original=structuredClone(row.data);delete original.meta.ourFactionName;delete original.provenance;
        assert.equal(sha(original),source.sourceSha256,`${row.name}: every original field retained`);
        assert.equal(row.data.payout ? sha(row.data.payout) : null,source.payoutSha256);
        if(row.data.payout) {
          assert.equal(row.data.payout.distribution.length,10);
          assert.equal(row.data.payout.distribution.reduce((a:number,r:any)=>a+r.amount,0),source.allocated);
          assert.ok(row.data.payout.distribution.filter((r:any)=>r.amount>0).every((r:any)=>r.paid===true));
          assert.ok(row.data.payout.distribution.every((r:any)=>r.paidAt===undefined && r.paymentHistory===undefined));
          assert.equal(row.data.payout.acceptedAt,undefined);
        }
        const loaded=await new ReportStore(pool).load(53765,row.id);
        assert.equal(loaded.report.trust,'legacy-unverified');assert.equal(loaded.report.ourFactionName,'Rosharan Vanguard');
        assert.equal(loaded.warResult,'unknown');assert.equal(loaded.provenance.from,undefined);assert.equal(loaded.provenance.warId,undefined);
        assert.ok(Array.isArray(loaded.accolades.victory));assert.ok(Array.isArray(loaded.accolades.defeat));
      }
      assert.deepEqual(rows[0].data.attacks,rows[1].data.attacks);assert.deepEqual(rows[0].data.revives,rows[1].data.revives);
      assert.equal(rows.filter(r=>r.data.payout).length,4);
      assert.deepEqual(rows.slice(2).map(r=>r.data.payout.distribution.reduce((a:number,x:any)=>a+x.amount,0)-r.data.payout.budget),[25080000,59787000,64155000]);
      assert.deepEqual(rows[3].data.payout.distribution.filter((r:any)=>!r.paid).map((r:any)=>[r.amount,r.shares]),[[0,0]]);
      for(const table of ['attacks','revives','guides','users','import_ownership','import_legacy_retention']) assert.equal((await pool.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n,0,table);
      assert.equal((await new ReportStore(pool).list(55523,query)).rows.length,foreignCount);
    };
    await reset();await migrateDatabase(env);await verify();
    const before=(await pool.query('SELECT * FROM reports ORDER BY id')).rows;
    await migrateDatabase(env);assert.deepEqual((await pool.query('SELECT * FROM reports ORDER BY id')).rows,before);
    // Direct SQL replay is safe only for exact previously imported rows.
    const sql=await readFile('drizzle/0005_legacy_war_archive.sql','utf8');
    await pool.query(sql);assert.deepEqual((await pool.query('SELECT * FROM reports ORDER BY id')).rows,before);
    const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
    assert.equal((await pool.query('SELECT count(*)::int n FROM drizzle.__drizzle_migrations')).rows[0].n,journal.entries.length);

    await mkdir(join(scratch,'meta'));
    const old={...journal,entries:journal.entries.filter((e:any)=>e.idx<5)};
    await writeFile(join(scratch,'meta/_journal.json'),JSON.stringify(old));
    for(const entry of old.entries) await copyFile(`drizzle/${entry.tag}.sql`,join(scratch,`${entry.tag}.sql`));
    await reset();await migrate(drizzle(pool),{migrationsFolder:scratch});
    // The old tracked schema was created by the admin in this fixture.
    // The migration role must own guides for the later identity-column upgrade.
    const grantOld=()=>pool.query('ALTER TABLE guides OWNER TO legacy_archive_owner; GRANT USAGE, CREATE ON SCHEMA drizzle TO legacy_archive_owner; GRANT ALL ON ALL TABLES IN SCHEMA drizzle TO legacy_archive_owner; GRANT ALL ON ALL SEQUENCES IN SCHEMA drizzle TO legacy_archive_owner; GRANT ALL ON ALL TABLES IN SCHEMA public TO legacy_archive_owner');
    await grantOld();
    const retained={arbitrary:'preexisting',payout:{budget:19,distribution:[]}};
    await pool.query("INSERT INTO reports(name,faction_id,data,created_at,updated_at) VALUES('Unrelated tracked report',55523,$1,123,123)",[retained]);
    await migrateDatabase(env);await verify(1);
    assert.deepEqual((await pool.query("SELECT data FROM reports WHERE faction_id=55523")).rows[0].data,retained);
    // Deployment collisions must roll back all five imports and the ledger entry,
    // including when the conflict is the last source row. Reviewed recovery can retry.
    await reset();await migrate(drizzle(pool),{migrationsFolder:scratch});await grantOld();
    await pool.query('INSERT INTO reports(name,faction_id,data) VALUES($1,53765,$2)',[manifest[4].name,{unrelated:true}]);
    const collisionBefore=(await pool.query('SELECT * FROM reports')).rows;
    await assert.rejects(migrateDatabase(env),(e:any)=>e.code==='23505'||e.cause?.code==='23505');
    assert.deepEqual((await pool.query('SELECT * FROM reports')).rows,collisionBefore);
    assert.equal((await pool.query('SELECT count(*)::int n FROM drizzle.__drizzle_migrations')).rows[0].n,old.entries.length);
    await pool.query('DELETE FROM reports');await migrateDatabase(env);await verify();
    // An untracked schema is still rejected, never automatically adopted.
    await pool.query('DROP SCHEMA drizzle CASCADE');
    await assert.rejects(migrateDatabase(env),/Untracked existing schema/);
  } finally {await rm(scratch,{recursive:true,force:true});await fixture.close();}
});

test('legacy archive collision fails transactionally for a changed name, ID, snapshot or metadata', {skip:!enabled,timeout:60000},async()=>{
  const fixture=await disposablePostgres();const pool=await fixture.admin.connect();
  try {
    const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));
    const sql=await readFile('drizzle/0005_legacy_war_archive.sql','utf8');
    const last=manifest[4];
    const originals=(await pool.query('SELECT * FROM reports ORDER BY created_at')).rows;
    assert.equal(originals.length,5);
    for(const mutation of [
      {sql:'UPDATE reports SET name=$2 WHERE id=$1',values:[last.id,'Mismatched identifier']},
      {sql:'UPDATE reports SET id=$2 WHERE id=$1',values:[last.id,'11111111-1111-4111-a111-111111111111']},
      {sql:"UPDATE reports SET data=jsonb_set(data,'{payout,budget}','1') WHERE id=$1",values:[last.id]},
      {sql:'UPDATE reports SET revision=2 WHERE id=$1',values:[last.id]},
      {sql:'UPDATE reports SET faction_id=55523 WHERE id=$1',values:[last.id]},
    ]) {
      await pool.query('BEGIN');
      await pool.query('DELETE FROM reports WHERE id<>$1',[last.id]);
      await pool.query(mutation.sql,mutation.values);
      const before=(await pool.query('SELECT * FROM reports')).rows;
      await pool.query('SAVEPOINT collision');
      await assert.rejects(pool.query(sql),{code:'23505'});
      await pool.query('ROLLBACK TO SAVEPOINT collision');
      assert.deepEqual((await pool.query('SELECT * FROM reports')).rows,before,'Earlier inserted archive rows rolled back');
      await pool.query('ROLLBACK');
    }
    assert.equal(journal.entries.find((entry:any)=>entry.idx===5).tag,'0005_legacy_war_archive');
  } finally {pool.release();await fixture.close();}
});

test('all legacy-unverified reports reject storage mutations, retain readable history and cannot spoof server trust', {skip:!enabled,timeout:60000},async()=>{
  const fixture=await disposablePostgres();const pool=fixture.admin;const store=new ReportStore(pool);
  try {
    // Includes arbitrary preexisting rows, and forged JSON claiming trusted origin.
    const forged={...snapshot(),payout:{budget:10,remainder:0,distribution:[{memberId:7,member:'Member',amount:10,shares:1,enabled:true,paid:false}]}};
    await pool.query("INSERT INTO reports(name,faction_id,data,snapshot_trust) VALUES('Forged legacy',53765,$1,'legacy-unverified')",[forged]);
    await pool.query("INSERT INTO reports(name,faction_id,data,snapshot_trust,archived_at) VALUES('Archived legacy',53765,$1,'legacy-unverified',123)",[forged]);
    const rows=(await pool.query('SELECT * FROM reports ORDER BY id')).rows;
    for(const row of rows) {
      for(const operation of ['replace','version'] as const) await assert.rejects(store.save(actor,{operation,id:row.id,name:operation==='replace'?row.name:'New version',expectedRevision:1,snapshot:snapshot()}),{status:409});
      for(const archived of [true,false]) await assert.rejects(store.archive(actor,row.id,1,archived),{status:409});
      for(const action of ['accept','confirm','correct']) await assert.rejects(updatePayoutLocked(pool,row.name,53765,data=>applyPayoutMutation(data,{action,memberId:7,expectedRevision:0,reason:'Reversed'},actor,'now')),{status:409});
      // The storage boundary must reject even a callback that ignores provenance.
      await assert.rejects(updatePayoutLocked(pool,row.name,53765,()=>forged.payout),{status:409});
      assert.equal((await store.load(53765,row.id)).report.trust,'legacy-unverified');
      assert.equal((await store.history(53765,row.id,{limit:10,offset:0})).length,1);
      await assert.rejects(store.load(55523,row.id),{status:404});
      await assert.rejects(store.archive({...actor,factionId:55523},row.id,1,true),{status:404});
      await assert.rejects(updatePayoutLocked(pool,row.name,55523,()=>forged.payout),{status:404});
    }
    assert.deepEqual((await pool.query('SELECT * FROM reports ORDER BY id')).rows,rows);
    // Ordinary trusted reports keep replace/version/archive/payment semantics.
    const created=await store.save(actor,{operation:'create',name:'Current trusted',snapshot:snapshot()});
    await store.save(actor,{operation:'replace',id:created.id,name:'Current trusted',expectedRevision:1,snapshot:snapshot()});
    await store.save(actor,{operation:'version',id:created.id,name:'Trusted version',expectedRevision:2,snapshot:snapshot()});
    await store.archive(actor,created.id,2,true);await store.archive(actor,created.id,3,false);
    const mutate=(body:any)=>updatePayoutLocked(pool,'Current trusted',53765,data=>applyPayoutMutation(data,body,actor,'now'));
    await mutate({action:'accept',budget:10,remainder:0,distribution:[{memberId:7,amount:10,shares:1,enabled:true}]});
    await mutate({action:'confirm',memberId:7,expectedRevision:0});
    await mutate({action:'correct',memberId:7,expectedRevision:1,reason:'Reversed'});
    const loaded=await store.load(53765,created.id);assert.equal(loaded.report.trust,'server-generated');assert.equal(loaded.payout.distribution[0].paymentHistory.length,2);
  } finally {await fixture.close();}
});
