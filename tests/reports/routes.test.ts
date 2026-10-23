import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyRouteFixture } from '../helpers/legacy-route-fixture';
const enabled=process.env.RUN_REPORT_ROUTES_POSTGRES==='1';
test('actual Astro API exports use real PG snapshots at root/subpath with synthetic session/upstream', {skip:enabled?false:'Set RUN_REPORT_ROUTES_POSTGRES=1 to create a fresh Docker/Postgres fixture',timeout:60000},async t=>{
 const fixture=await legacyRouteFixture(t);const pool=fixture.admin;
 try {
  const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};
  const session=await fixture.session(actor);
  const originalFetch=globalThis.fetch;
  let name='Frozen Name',role='Recruit',factionName='Verified Family';
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL)=>{
   const path=new URL(String(input)).pathname;
   if(path==='/v2/user'){
    const result=await originalFetch(input);const data=await result.json();
    return Response.json({...data,faction:{...data.faction,name:factionName}});
   }
   assert.equal(new URL(String(input)).origin,'https://api.torn.com');
   assert.equal(path,'/v2/faction/55523/members');
   return Response.json({members:[{id:7,name,position:role}]});
  });
  await pool.query("INSERT INTO attacks(id,started,attacker_id,attacker_name,attacker_faction_id,defender_id,defender_name,defender_faction_id,defender_faction_name,mod_war,chain,result,respect_gain,mod_fair_fight) VALUES(1,150,7,'Old',55523,8,'Enemy',42,'Enemy',2,1,'Hospitalized',1,2)");
  const live=await import('../../src/pages/api/war/report');
  const saves=await import('../../src/pages/api/war/reports/index');
  const stable=await import('../../src/pages/api/war/reports/id/[id]/index');
  const names=await import('../../src/pages/api/war/reports/[name]');
  const cookie=`rosharan_jwt=${session.token}`;
  const req=(path:string,method='GET',body?:unknown)=>new Request(`https://app.test${path}`,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  for(const base of ['', '/palanaeum']) {
   const response=await live.GET({request:req(`${base}/api/war/report?from=100&to=200`)} as any);assert.equal(response.status,200);
   const generated=await response.json();assert.equal(generated.attacks.members[0].attackerId,7);assert.equal(generated.attacks.members[0].validScore,1);assert.equal(generated.attacks.members[0].member,name);assert.deepEqual(generated.attacks.raw,[]);
   assert.equal(generated.meta.ourFactionName,factionName);assert.equal(generated.provenance.factionName,factionName);
   const savedResponse=await saves.POST({request:req(`${base}/api/war/reports`,'POST',{name:`War${base.replaceAll('/','-')}`,operation:'create',snapshotToken:generated.snapshotToken,warResult:'victory'})} as any);assert.equal(savedResponse.status,200);const saved=await savedResponse.json();
   name='Changed Name';role='Leader';factionName='Renamed Current Family';
   const loadedResponse=await stable.GET({request:req(`${base}/api/war/reports/id/${saved.id}`),params:{id:saved.id}} as any);assert.equal(loadedResponse.status,200);const loaded=await loadedResponse.json();
   assert.deepEqual(loaded.attacks,generated.attacks);assert.deepEqual(loaded.accolades,generated.accolades);assert.equal(loaded.warResult,'victory');assert.equal(loaded.provenance.from,100);
   assert.deepEqual(loaded.meta,generated.meta);assert.equal(loaded.report.ourFactionName,generated.meta.ourFactionName);
   const listResponse=await saves.GET({request:req(`${base}/api/war/reports`)} as any);assert.equal(listResponse.status,200);
   const entry=(await listResponse.json()).find((row:any)=>row.id===saved.id);
   assert.equal(entry.ourFactionName,generated.meta.ourFactionName);assert.equal(entry.ourFactionId,55523);assert.equal(entry.opposingFactionName,'Enemy');
   assert.equal((await names.GET({request:req(`${base}/api/war/reports/War`),params:{name:`War${base.replaceAll('/','-')}`}} as any)).status,200);
   assert.equal((await stable.PATCH({request:req(`${base}/api/war/reports/id/${saved.id}`,'PATCH',{operation:'archive',expectedRevision:1}),params:{id:saved.id}} as any)).status,200);
   assert.equal((await stable.GET({request:req(`${base}/api/war/reports/id/${saved.id}?revision=1`),params:{id:saved.id}} as any)).status,200);
  }
 }finally{
  await fixture.close();
 }
});
