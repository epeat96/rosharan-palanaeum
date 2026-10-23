import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageReports, canManagePayouts, canManagePermissions, canEditGuides } from '../../src/lib/permissions';
import { DEV_ROLES } from '../../src/lib/dev-role';
import { createReportHandlers } from '../../src/lib/report-handler';
import { createRawEventsHandler } from '../../src/lib/raw-events-handler';
const actor = { id: 123, name: 'Archivist', factionId: 55523, position: 'Member' };
const low = ['Recruit','Squire','Knight','Bondsmith','Member','unknown','Commander aide','Lord Commander trainee','Co-leadership',''];
const high = ['Commander','Lord Commander','Leader','Co-leader','coleader',' CO-LEADER ',' commander ','LORD COMMANDER'];
test('exact normalized faction ranks grant war capabilities without Commander admin delegation', () => {
  for (const position of [...low,...high]) {
    const auth = { ...actor, position };
    for (const capability of [canManageReports,canManagePayouts]) {
      assert.equal(capability(auth), high.includes(position), position);
      assert.equal(capability({...auth,factionId:999}), false);
    }
    const admin = ['Leader','Co-leader','coleader',' CO-LEADER '].includes(position);
    assert.equal(canManagePermissions(auth), admin, position);
    assert.equal(canEditGuides(auth), admin, position);
  }
  for (const rank of ['Recruit','Squire','Knight','Bondsmith','Commander','Lord Commander','Leader','Co-leader','Member','actual']) assert.ok(DEV_ROLES.includes(rank as any), rank);
});
test('low ranks cannot generate snapshots or read raw events, before key, database or live work', async () => {
  for (const position of low.filter(Boolean)) {
    const auth={...actor,position}; let calls=0;
    const forbidden=async()=>{calls++;throw new Error('Must not run');};
    const h=createReportHandlers({auth:async()=>auth,freshAuth:async()=>auth,key:forbidden,store:{} as any,secret:new Uint8Array(32),live:forbidden,audit:async()=>{}});
    assert.equal((await h.live(new Request('https://app.test/api/war/report?from=1&to=2'))).status,403,position);
    const raw=createRawEventsHandler({getAuth:async()=>auth,loadDatabase:forbidden});
    assert.equal((await raw({request:new Request('https://app.test/api/war/raw-events?kind=attacks&from=1&to=2')})).status,403,position);
    assert.equal(calls,0);
  }
});
test('live generation freshly checks a demoted Commander before touching live work',async()=>{
  let calls=0;
  const h=createReportHandlers({auth:async()=>({...actor,position:'Commander'}),freshAuth:async()=>actor,key:async()=>{calls++;return 'key';},store:{} as any,secret:new Uint8Array(32),live:async()=>{calls++;throw new Error();},audit:async()=>{}});
  assert.equal((await h.live(new Request('https://app.test/api/war/report?from=1&to=2'))).status,403);
  assert.equal(calls,0);
});
test('Commander can generate and save a signed snapshot within the verified session faction',async()=>{
 const {generateSnapshot,sealSnapshot}=await import('../../src/lib/report-snapshot');
 const auth={...actor,factionId:53765,position:'Commander'};const secret=new Uint8Array(32).fill(4);let writes=0;
 const snapshot=generateSnapshot([],[],{factionId:53765,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:1,rosterAt:1,roster:[],coverage:{status:'unknown',attacks:0,revives:0}});
 const h=createReportHandlers({auth:async()=>auth,freshAuth:async()=>auth,key:async()=> 'synthetic',store:{save:async(current:any,input:any)=>{assert.equal(current.factionId,53765);assert.equal(input.snapshot.meta.ourFactionId,53765);writes++;return{id:'saved',name:'Saved Commander report',revision:1};}} as any,secret,live:async(current,key,range)=>{assert.equal(current.factionId,53765);assert.equal(key,'synthetic');assert.deepEqual(range,{from:1,to:2,warId:undefined,warResult:undefined});return snapshot;},audit:async()=>{}});
 assert.equal((await h.live(new Request('https://app.test/api/war/report?from=1&to=2'))).status,200);
 const token=await sealSnapshot(snapshot,secret);
 assert.equal((await h.save(new Request('https://app.test/api/war/reports',{method:'POST',body:JSON.stringify({name:'Saved Commander report',operation:'create',snapshotToken:token})}))).status,200);
 assert.equal(writes,1);
});
