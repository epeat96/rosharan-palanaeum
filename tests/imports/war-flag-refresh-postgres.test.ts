import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {FixtureImportJobStore,ownerA,seedImportSessions} from '../helpers/import-session-fixture';
import {flattenAttackToDrizzle} from '../../src/lib/import-mappers';
import {buildWarMetrics} from '../../src/lib/warMetrics';
import {runImportJob} from '../../src/lib/import-job-worker';

const enabled=process.env.IMPORT_TEST_DATABASE_URL;
const schema=`war_flag_refresh_${process.pid}`;
const pool=enabled?new pg.Pool({connectionString:enabled,options:`-c search_path=${schema},public`}):null;
const attack=(id:number,result='Assist',overrides:Record<string,unknown>={})=>({...flattenAttackToDrizzle({
 id,started:10,ended:20,attacker:{id:7,name:'Helper',faction:{id:55523}},
 defender:{id:9,name:'Opponent',faction:{id:42}},result,is_ranked_war:true,modifiers:{war:1},
}),...overrides});
before(async()=>{
 if(!pool)return;
 await pool.query(`CREATE SCHEMA ${schema}`);
 const ddl=await readFile(new URL('../../drizzle/0000_overconfident_proemial_gods.sql',import.meta.url),'utf8');
 await pool.query(ddl.split('--> statement-breakpoint')[0]);
 await pool.query('CREATE TABLE revives(id bigint PRIMARY KEY,timestamp bigint)');
 for(const name of ['sessions','imports'])await pool.query(await readFile(new URL(`../../drizzle/pending/${name}.sql`,import.meta.url),'utf8'));
});
beforeEach(async()=>{
 if(!pool)return;
 await pool.query('TRUNCATE import_jobs,import_ownership,import_legacy_retention,import_faction_state,attacks,revives,sessions');
 await seedImportSessions(pool);
});
after(async()=>{if(pool){await pool.query(`DROP SCHEMA ${schema} CASCADE`);await pool.end();}});
async function seed(rows:Record<string,unknown>[]){await pool!.query('INSERT INTO attacks SELECT * FROM jsonb_populate_recordset(NULL::attacks,$1::jsonb)',[JSON.stringify(rows)]);}
async function claim(){const store=new FixtureImportJobStore(pool!);await store.start(ownerA,{from:1,to:100});return {store,job:(await store.claim('flag-refresh'))!};}
// JSON matches Drizzle's numeric bigint mapping used by production metrics.
async function rows(){return (await pool!.query('SELECT to_jsonb(a) AS attack FROM attacks a ORDER BY id')).rows.map(row=>row.attack);}

test('re-fetching existing assists and losses refreshes war credit through the real worker',{skip:!enabled},async()=>{
 const fresh=[attack(1),attack(2,'Lost'),attack(3,'Interrupted'),attack(4)];
 await seed(fresh.map((a,i)=>({...a,is_ranked_war:i===3?null:false})));
 const {store,job}=await claim();
 await runImportJob(store,job,{getCredential:async()=> 'synthetic-flag-refresh',delay:async()=>{},fetchApi:async url=>{
  const path=new URL(url).pathname;
  if(path==='/v2/user')return new Response(JSON.stringify({profile:{id:7},faction:{id:55523,position:'Commander'}}));
  const attacks=fresh.map(a=>({id:a.id,started:a.started,ended:a.ended,
   attacker:{id:a.attacker_id,name:a.attacker_name,faction:{id:a.attacker_faction_id}},
   defender:{id:a.defender_id,name:a.defender_name,faction:{id:a.defender_faction_id}},
   result:a.result,is_ranked_war:true,modifiers:{war:1}}));
  return new Response(JSON.stringify(path.endsWith('attacks')?{attacks}:{revives:[]}));
 }});
 const stored=await rows();
 assert.deepEqual(stored.map(a=>a.is_ranked_war),[true,true,true,true]);
 const metric=buildWarMetrics(stored,[],55523,new Map([[7,'Squire']])).attacks.members[0];
 assert.equal(metric.inside,4);assert.equal(metric.validScore,4);assert.equal(metric.lostWarAttacks,1);
 const result=(await store.get(ownerA,job.id))!;
 assert.equal(result.status,'completed');assert.equal(result.stages.attacks.inserted,0);assert.equal(result.stages.attacks.duplicates,4);
 assert.equal((await pool!.query('SELECT * FROM import_legacy_retention')).rowCount,4);
 const repeat=await claim();await repeat.store.commitPage(repeat.job.id,repeat.job.leaseToken,'attacks',fresh,null);
 assert.equal((await rows()).length,4);assert.equal((await repeat.store.get(ownerA,repeat.job.id))!.stages.attacks.inserted,0);
});

test('refresh requires matching players, factions and timestamps within the importing faction',{skip:!enabled},async()=>{
 const mismatches=[{attacker_id:8},{defender_id:8},{attacker_faction_id:53765},{defender_faction_id:53765},{started:11},{ended:21},
  {attacker_faction_id:53765,defender_faction_id:42},{attacker_id:null},{defender_id:null}];
 const original=mismatches.map((_,i)=>attack(i+1,'Assist',{is_ranked_war:false}));
 const incoming=original.map((a,i)=>({...a,...mismatches[i],is_ranked_war:true}));
 // Same unrelated identity is still not authority to refresh another faction.
 original[6]={...original[6],attacker_faction_id:53765};
 original[7]={...original[7],attacker_id:null};original[8]={...original[8],defender_id:null};
 await seed(original);const {store,job}=await claim();
 await store.commitPage(job.id,job.leaseToken,'attacks',incoming,null);
 assert.ok((await rows()).every(a=>a.is_ranked_war===false));
});

test('refresh preserves confirmed flags and unrelated historical fields',{skip:!enabled},async()=>{
 await seed([attack(1),attack(2),attack(3,'Assist',{is_ranked_war:false,attacker_level:10,respect_gain:0}),attack(4,'Assist',{is_ranked_war:false})]);
 const {store,job}=await claim();
 const missing=attack(2);delete (missing as Record<string,unknown>).is_ranked_war;
 await store.commitPage(job.id,job.leaseToken,'attacks',[attack(1,'Assist',{is_ranked_war:false}),missing,
  attack(3,'Lost',{attacker_level:99,respect_gain:100}),attack(4,'Assist',{is_ranked_war:false})],null);
 const stored=await rows();assert.deepEqual(stored.map(a=>a.is_ranked_war),[true,true,true,false]);
 assert.equal(stored[2].result,'Assist');assert.equal(stored[2].attacker_level,10);assert.equal(stored[2].respect_gain,0);
});

test('a failure after refreshing a flag rolls back the entire page',{skip:!enabled},async()=>{
 await seed([attack(1,'Assist',{is_ranked_war:false})]);const {store,job}=await claim();
 await pool!.query(`CREATE FUNCTION reject_checkpoint() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic checkpoint failure'; END$$;
  CREATE TRIGGER reject_checkpoint BEFORE UPDATE ON import_jobs FOR EACH ROW EXECUTE FUNCTION reject_checkpoint()`);
 try{await assert.rejects(store.commitPage(job.id,job.leaseToken,'attacks',[attack(1)],null),/synthetic checkpoint failure/);}
 finally{await pool!.query('DROP TRIGGER reject_checkpoint ON import_jobs; DROP FUNCTION reject_checkpoint()');}
 assert.equal((await rows())[0].is_ranked_war,false);
 assert.equal((await pool!.query('SELECT * FROM import_ownership')).rowCount,0);
 assert.equal((await pool!.query('SELECT * FROM import_legacy_retention')).rowCount,0);
 assert.equal((await store.get(ownerA,job.id))!.stages.attacks.pages,0);
});

test('a revoked import session cannot refresh an existing attack',{skip:!enabled},async()=>{
 await seed([attack(1,'Assist',{is_ranked_war:false})]);const {store,job}=await claim();
 const fence=await store.getSessionFence(ownerA);
 await pool!.query('UPDATE sessions SET revoked_at=$2 WHERE id=$1',[ownerA.sessionId,Date.now()]);
 await assert.rejects(store.commitPage(job.id,job.leaseToken,'attacks',[attack(1)],null,fence));
 assert.equal((await rows())[0].is_ranked_war,false);
 assert.equal((await pool!.query('SELECT * FROM import_ownership')).rowCount,0);
 assert.equal((await store.get(ownerA,job.id))!.stages.attacks.pages,0);
});
