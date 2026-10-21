import test from 'node:test';
import assert from 'node:assert/strict';
import { disposableDatabaseUrl } from '../helpers/dependencies-database';
import { unitSessionToken } from '../helpers/session-fixture';

// Real routes/Drizzle/row locks; session cipher/JWT are real, authority is synthetic.
test('integrated trusted reports preserve faction isolation, frozen payouts, two-admin confirmations and archived revisions', {
 skip:!process.env.CI_TEST_DATABASE_URL,timeout:30000,
},async()=>{
 process.env.NODE_ENV='development';process.env.JWT_SECRET='integration-disposable-signing-key-2026';
 process.env.DATABASE_URL=disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL);
 const {getPool}=await import('../../src/lib/db');
 const {generateSnapshot,sealSnapshot}=await import('../../src/lib/report-snapshot');
 const {snapshotSecret}=await import('../../src/lib/report-runtime');
 const reports=await import('../../src/pages/api/war/reports/index');
 const named=await import('../../src/pages/api/war/reports/[name]');
 const stable=await import('../../src/pages/api/war/reports/id/[id]/index');
 const payouts=await import('../../src/pages/api/war/payouts');
 const pool=getPool(),name=`integration-contracts-${Date.now()}`;
 const snapshot=generateSnapshot([],[],{factionId:55523,from:1,to:100,warId:null,outcome:'victory',outcomeSource:'leadership-override',generatedAt:100,rosterAt:100,roster:[1,2].map(id=>({id,name:`Member ${id}`,role:'Recruit'})),coverage:{status:'unknown',attacks:0,revives:0}});
 const snapshotToken=await sealSnapshot(snapshot,snapshotSecret);
 const actor={id:714,name:'Admin One',factionId:55523,position:'Leader'};
 const post=async(handler:any,body:any,identity=actor)=>handler({request:new Request('https://fixture.test/api/war/reports',{method:'POST',headers:{Cookie:`rosharan_jwt=${await unitSessionToken(identity)}`,'Content-Type':'application/json'},body:JSON.stringify(body)})}) as Promise<Response>;
 const read=async(factionId:number)=>named.GET({params:{name},request:new Request('https://fixture.test/api/war/reports/name',{headers:{Cookie:`rosharan_jwt=${await unitSessionToken({...actor,factionId,position:'Member'})}`}})} as any) as Promise<Response>;
 let accept:any={name,action:'accept',budget:10,remainder:0,distribution:[1,2].map(memberId=>({memberId,amount:5,shares:1,enabled:true}))};
 try {
  const create={name,snapshotToken,operation:'create'};
  assert.equal((await post(reports.POST,create,{...actor,position:'Member'})).status,403);
  const createdResponse=await post(reports.POST,create);assert.equal(createdResponse.status,200);const created=await createdResponse.json();
  accept={...accept,reportId:created.id,expectedReportRevision:created.revision};
  const collision=await post(reports.POST,create);assert.equal(collision.status,409);assert.equal((await collision.json()).existing.id,created.id);
  assert.equal((await read(53765)).status,404);assert.deepEqual((await(await read(55523)).json()).provenance,snapshot.provenance);
  assert.equal((await post(payouts.POST,accept,{...actor,position:'Member'})).status,403);
  assert.equal((await post(payouts.POST,accept,{...actor,factionId:53765})).status,404);
  const accepted=await post(payouts.POST,accept);assert.equal(accepted.status,200);assert.equal((await accepted.json()).payout.acceptedById,actor.id);
  assert.equal((await post(payouts.POST,accept)).status,409);
  const before=await(await read(55523)).json();
  const remove=async(expectedRevision=1)=>named.DELETE({params:{name},request:new Request(`https://fixture.test/api/war/reports/name?expectedRevision=${expectedRevision}`,{method:'DELETE',headers:{Cookie:`rosharan_jwt=${await unitSessionToken(actor)}`}})} as any) as Promise<Response>;
  const concurrent=await Promise.all([
   post(payouts.POST,{name,action:'confirm',memberId:1,expectedRevision:0}),
   post(payouts.POST,{name,action:'confirm',memberId:2,expectedRevision:0},{...actor,id:715,name:'Admin Two',position:'Co-leader'}),
   post(reports.POST,{name,id:created.id,operation:'replace',expectedRevision:1,snapshotToken}),
   remove(),
  ]);
  assert.deepEqual(concurrent.map(r=>r.status),[200,200,409,200]);
  const saved=await(await read(55523)).json();
  assert.deepEqual(saved.payout.distribution.map((row:any)=>row.paid),[true,true]);assert.deepEqual(saved.payout.distribution.map((row:any)=>row.paidById),[714,715]);
  assert.deepEqual(saved.provenance,snapshot.provenance);assert.deepEqual(saved.attacks,before.attacks);assert.deepEqual(saved.accolades,before.accolades);
  assert.equal(saved.payout.budget,before.payout.budget);assert.equal(saved.payout.acceptedAt,before.payout.acceptedAt);assert.equal(saved.report.revision,2);assert.notEqual(saved.report.archived_at,null);
  assert.equal((await post(payouts.POST,{name,action:'confirm',memberId:1,expectedRevision:0})).status,409);
  assert.equal((await post(reports.POST,{name,data:{...snapshot,payout:{budget:1}},overwrite:true})).status,400);
  assert.equal((await remove()).status,409);assert.equal((await remove(2)).status,409);
  const restored=await stable.PATCH({params:{id:created.id},request:new Request(`https://fixture.test/api/war/reports/id/${created.id}`,{method:'PATCH',headers:{Cookie:`rosharan_jwt=${await unitSessionToken(actor)}`,'Content-Type':'application/json'},body:JSON.stringify({operation:'restore',expectedRevision:2})})} as any);assert.equal(restored.status,200);
  assert.equal((await post(reports.POST,{name:`${name}-v2`,id:created.id,operation:'version',expectedRevision:3,snapshotToken})).status,200);
  assert.deepEqual((await(await read(55523)).json()).payout,saved.payout);assert.equal((await read(53765)).status,404);
 }finally{await pool.query('DELETE FROM reports WHERE name=$1 OR name=$2',[name,`${name}-v2`]);await pool.end();}
});
