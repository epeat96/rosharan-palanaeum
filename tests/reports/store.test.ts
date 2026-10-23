import test from 'node:test';
import assert from 'node:assert/strict';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { ReportStore } from '../../src/lib/report-store';
import { generateSnapshot } from '../../src/lib/report-snapshot';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { applyPayoutMutation } from '../../src/lib/payout-service';
const enabled = process.env.RUN_REPORTS_POSTGRES === '1';
const actor = {id:99,name:'Leader',factionId:55523,position:'Leader'};
const snapshot = (name='Recruit',factionName='Original Family',factionId=55523) => generateSnapshot([], [], {factionId,factionName,from:100,to:200,warId:null,outcome:'victory',outcomeSource:'leadership-override',generatedAt:200,rosterAt:200,roster:[{id:7,name,role:'Recruit'}],coverage:{status:'unknown',attacks:0,revives:0}});
test('real PG conflicts, immutable revisions, archive recovery, bounded history and payout locks', {skip: enabled ? false : 'Set RUN_REPORTS_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000}, async () => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  try {
    const legacy=snapshot() as any;delete legacy.meta.ourFactionName;delete legacy.provenance.factionName;
    legacy.provenance.trust='server-generated'; // Arbitrary client JSON cannot override the current trust column.
    legacy.payout={budget:10,remainder:0,acceptedBy:'Historical',distribution:[{memberId:7,member:'Recruit',shares:1,amount:10,enabled:true,paid:false,paymentRevision:0,paymentHistory:[]}]};
    await pool.query('INSERT INTO reports(name,faction_id,data) VALUES($1,$2,$3)',['Legacy',actor.factionId,JSON.stringify(legacy)]);
    // Actual pre-upgrade journal/backfill preservation is covered by
    // tests/integration-final/migrations.test.ts; this tests current store reads.
    const migrated=(await pool.query("SELECT data,snapshot_trust FROM reports WHERE name='Legacy'")).rows[0];
    assert.deepEqual(migrated.data.payout,legacy.payout);assert.equal(migrated.snapshot_trust,'legacy-unverified');assert.equal((await new ReportStore(pool).load(actor.factionId,'Legacy',undefined,true)).provenance.trust,'legacy-unverified');
    await assert.rejects(updatePayoutLocked(pool,'Legacy',actor.factionId,data=>applyPayoutMutation(data,{action:'confirm',memberId:7,expectedRevision:0},actor,'now')),{status:409});

    const store = new ReportStore(pool);
    const created = await store.save(actor,{operation:'create',name:'War',snapshot:snapshot()});
    await assert.rejects(store.save(actor,{operation:'create',name:'War',snapshot:snapshot()}),(e:any)=>e.status===409 && e.existing.id===created.id && e.existing.revision===1);
    assert.equal(created.ourFactionId,55523);assert.equal(created.ourFactionName,'Original Family');
    const listed=(await store.list(actor.factionId,{limit:10,offset:0,q:'War',sort:'updated',direction:'desc',archived:'active'})).rows[0];
    assert.equal(listed.ourFactionName,'Original Family');assert.equal(listed.ourFactionId,55523);assert.equal(listed.opposingFactionName,'Opposing Faction');
    const candidates=[snapshot('Revision candidate 0','Renamed Family'),snapshot('Revision candidate 1','Renamed Family')];
    const results = await Promise.allSettled(candidates.map(candidate => store.save(actor,{operation:'replace',id:created.id,name:'War',expectedRevision:1,snapshot:candidate})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal((results.find(r=>r.status==='rejected') as PromiseRejectedResult).reason.status,409);
    const winner=results.findIndex(r=>r.status==='fulfilled');
    assert.equal((await store.load(actor.factionId,created.id)).attacks.members[0].member,`Revision candidate ${winner}`);
    const original=await store.load(actor.factionId,created.id,1);
    assert.equal(original.meta.ourFactionName,'Original Family');assert.equal(original.report.ourFactionName,'Original Family');
    assert.equal((await store.load(actor.factionId,created.id)).meta.ourFactionName,'Renamed Family');
    assert.equal((await store.list(actor.factionId,{limit:10,offset:0,q:'War',sort:'updated',direction:'desc',archived:'active'})).rows[0].ourFactionName,'Renamed Family');
    assert.equal(original.report.revision,1);assert.equal(original.attacks.members[0].member,'Recruit');
    assert.equal((await store.history(actor.factionId,created.id,{limit:1,offset:0})).length,1);
    await assert.rejects(store.load(53765,created.id),{status:404});
    assert.equal((await store.list(53765,{limit:10,offset:0,q:'War',sort:'updated',direction:'desc',archived:'all'})).rows.length,0);
    await assert.rejects(store.save({...actor,factionId:53765},{operation:'create',name:'Foreign',snapshot:snapshot()}),{status:422});
    const otherActor={...actor,factionId:53765};
    const other=await store.save(otherActor,{operation:'create',name:'War',snapshot:snapshot('Recruit','Other Family',53765)});
    const otherRows=(await store.list(53765,{limit:10,offset:0,q:'War',sort:'name',direction:'asc',archived:'all'})).rows;
    assert.equal(otherRows.length,1);assert.equal(otherRows[0].id,other.id);
    assert.equal(otherRows[0].ourFactionId,53765);assert.equal(otherRows[0].ourFactionName,'Other Family');
    await assert.rejects(store.load(actor.factionId,other.id),{status:404});
    await assert.rejects(store.history(53765,created.id,{limit:10,offset:0}),{status:404});
    const old=(await store.list(actor.factionId,{limit:10,offset:0,q:'Legacy',sort:'name',direction:'asc',archived:'all'})).rows[0];
    assert.equal(old.ourFactionId,55523);assert.equal(old.ourFactionName,null);
    const legacyLoaded=await store.load(actor.factionId,'Legacy',undefined,true);
    assert.equal(legacyLoaded.meta.ourFactionName,undefined);assert.equal(legacyLoaded.payout.distribution[0].paid,false);
    await store.archive(actor,created.id,2,true);
    assert.equal((await store.list(actor.factionId,{limit:10,offset:0,q:'War',sort:'updated',direction:'desc',archived:'active'})).rows.length,0);
    assert.equal((await store.load(actor.factionId,created.id)).report.archived_at !== null,true);
    await store.archive(actor,created.id,3,false);
    const payout = {action:'accept',budget:10,remainder:0,distribution:[{memberId:7,amount:10,enabled:true,shares:1}]};
    await updatePayoutLocked(pool,'War',actor.factionId,data=>applyPayoutMutation(data,payout,actor,'2026-10-21'));
    await assert.rejects(store.save(actor,{operation:'replace',id:created.id,name:'War',expectedRevision:4,snapshot:snapshot()}),{status:409});
    const version = await store.save(actor,{operation:'version',id:created.id,name:'War v2',expectedRevision:4,snapshot:snapshot()});
    assert.notEqual(version.id,created.id);
    await store.archive(actor,created.id,4,true);
    await updatePayoutLocked(pool,'War',actor.factionId,data=>applyPayoutMutation(data,{action:'confirm',memberId:7,expectedRevision:0},actor,'2026-10-21'));
    assert.equal((await store.load(actor.factionId,created.id)).payout.distribution[0].paid,true);
    assert.equal((await store.list(actor.factionId,{limit:1,offset:0,q:'War',sort:'name',direction:'asc',archived:'all'})).hasMore,true);
    const first = await store.load(actor.factionId,created.id,1);
    assert.equal(first.payout,undefined);
    // Hundreds of similarly named reports remain bounded and deterministically sortable.
    await pool.query("INSERT INTO reports(name,faction_id,created_at,updated_at,data) SELECT 'History '||lpad(i::text,3,'0'),55523,100+i,100+i,'{}'::jsonb FROM generate_series(1,230) i");
    const page=await store.list(actor.factionId,{limit:25,offset:25,q:'History',sort:'name',direction:'asc',archived:'active'});
    assert.equal(page.rows.length,25);assert.equal(page.hasMore,true);assert.equal(page.rows[0].name,'History 026');assert.equal(typeof page.rows[0].updated_at,'number');
    assert.equal(page.rows[0].ourFactionId,55523);assert.equal(page.rows[0].ourFactionName,null);
    await assert.rejects(store.archive(actor,created.id,4,false),{status:409});
    // Existing arbitrary JSON cannot grant trust, even if it spoofs the field.
    await pool.query("INSERT INTO reports(name,faction_id,data,snapshot_trust) VALUES('Spoof',55523,$1,'legacy-unverified')",[JSON.stringify(snapshot())]);
    await assert.rejects(updatePayoutLocked(pool,'Spoof',actor.factionId,data=>applyPayoutMutation(data,payout,actor,'now')),{status:409});

  } finally { await fixture.close(); }
});
