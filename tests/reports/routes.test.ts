import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const fixtureUrl=process.env.REPORT_TEST_DATABASE_URL;
test('actual Astro API exports use real PG snapshots at root/subpath with synthetic session/upstream', {skip:!fixtureUrl},async t=>{
 assert.equal(fixtureUrl,'postgresql://postgres:reports_fixture_dummy@127.0.0.1:5463/reports_fixture');
 const admin=new pg.Pool({connectionString:fixtureUrl});
 const database=`reports_routes_${randomUUID().replaceAll('-','')}`;
 await admin.query(`CREATE DATABASE ${database}`);
 const url=new URL(fixtureUrl!);url.pathname=`/${database}`;
 const pool=new pg.Pool({connectionString:url.toString()});
 let runtimePool:pg.Pool|undefined;
 try {
  for(const file of ['0000_overconfident_proemial_gods','0001_adorable_malice','0002_burly_spacker_dave','0003_productive_slayback'])await pool.query(await readFile(new URL(`../../drizzle/${file}.sql`,import.meta.url),'utf8'));
  await pool.query(await readFile(new URL('../../drizzle/pending/reports.sql',import.meta.url),'utf8'));
  process.env.NODE_ENV='development';process.env.JWT_SECRET='synthetic-report-test-signing-key-at-least-32-bytes';process.env.DATABASE_URL=url.toString();
  const {sessionService}=await import('../../src/lib/sessions');
  const {signJwt}=await import('../../src/lib/jwt');
  const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};const sid=randomUUID(),jti='a'.repeat(43);
  t.mock.method(sessionService,'resolve',async()=>({id:sid,auth:actor,key:'synthetic-report-key'}));
  let name='Frozen Name',role='Recruit';
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL)=>{
   const path=new URL(String(input)).pathname;
   return new Response(JSON.stringify(path==='/v2/user'?{profile:{id:99,name:'Leader'},faction:{id:55523,position:'Leader'}}:{members:[{id:7,name,position:role}]}));
  });
  await pool.query("INSERT INTO attacks(id,started,attacker_id,attacker_name,attacker_faction_id,defender_id,defender_name,defender_faction_id,defender_faction_name,mod_war,chain,result,respect_gain,mod_fair_fight) VALUES(1,150,7,'Old',55523,8,'Enemy',42,'Enemy',2,1,'Hospitalized',1,2)");
  const live=await import('../../src/pages/api/war/report');
  const saves=await import('../../src/pages/api/war/reports/index');
  const stable=await import('../../src/pages/api/war/reports/id/[id]/index');
  const names=await import('../../src/pages/api/war/reports/[name]');
  const {getPool}=await import('../../src/lib/db');runtimePool=getPool();
  const cookie=`rosharan_jwt=${await signJwt({...actor,sid,jti})}`;
  const req=(path:string,method='GET',body?:unknown)=>new Request(`https://app.test${path}`,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  for(const base of ['', '/palanaeum']) {
   const response=await live.GET({request:req(`${base}/api/war/report?from=100&to=200`)} as any);assert.equal(response.status,200);
   const generated=await response.json();assert.equal(generated.attacks.members[0].attackerId,7);assert.equal(generated.attacks.members[0].validScore,1);assert.equal(generated.attacks.members[0].member,name);assert.deepEqual(generated.attacks.raw,[]);
   const savedResponse=await saves.POST({request:req(`${base}/api/war/reports`,'POST',{name:`War${base.replaceAll('/','-')}`,operation:'create',snapshotToken:generated.snapshotToken,warResult:'victory'})} as any);assert.equal(savedResponse.status,200);const saved=await savedResponse.json();
   name='Changed Name';role='Leader';
   const loadedResponse=await stable.GET({request:req(`${base}/api/war/reports/id/${saved.id}`),params:{id:saved.id}} as any);assert.equal(loadedResponse.status,200);const loaded=await loadedResponse.json();
   assert.deepEqual(loaded.attacks,generated.attacks);assert.deepEqual(loaded.accolades,generated.accolades);assert.equal(loaded.warResult,'victory');assert.equal(loaded.provenance.from,100);
   assert.equal((await names.GET({request:req(`${base}/api/war/reports/War`),params:{name:`War${base.replaceAll('/','-')}`}} as any)).status,200);
   assert.equal((await stable.PATCH({request:req(`${base}/api/war/reports/id/${saved.id}`,'PATCH',{operation:'archive',expectedRevision:1}),params:{id:saved.id}} as any)).status,200);
   assert.equal((await stable.GET({request:req(`${base}/api/war/reports/id/${saved.id}?revision=1`),params:{id:saved.id}} as any)).status,200);
  }
 }finally{
  await runtimePool?.end();await pool.end();await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);await admin.end();
 }
});
