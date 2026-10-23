import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import {ImportJobStore} from '../../src/lib/import-job-store';
import {runImportJob} from '../../src/lib/import-job-worker';
import {createCredentialCipher} from '../../src/lib/session-credentials';

const enabled=process.env.IMPORT_TEST_DATABASE_URL;
const admin=enabled?new pg.Pool({connectionString:enabled}):null;
const schema=`imports_fence_${process.pid}`,role=`imports_fence_app_${process.pid}`;
const encryptionKey=randomBytes(32),cipher=createCredentialCipher([encryptionKey]);
const originalFetch=globalThis.fetch;
let pool:pg.Pool,applicationPool:pg.Pool;
let sessions:typeof import('../../src/lib/sessions');
const auth={id:7,name:'Synthetic fixture',factionId:55523,position:'Commander'};
const key='synthetic-fence-key',replacement='synthetic-replacement-key';

before(async()=>{
 if(!admin)return;
 await admin.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema},public`);
 await admin.query(`CREATE TABLE ${schema}.attacks(id bigint PRIMARY KEY,started bigint); CREATE TABLE ${schema}.revives(id bigint PRIMARY KEY,timestamp bigint)`);
 // A single checked-out connection makes migration search_path deterministic.
 const connection=await admin.connect();
 try{
  await connection.query(`SET search_path TO ${schema},public`);
  for(const file of ['sessions.sql','imports.sql'])await connection.query(await readFile(new URL(`../../drizzle/pending/${file}`,import.meta.url),'utf8'));
 }finally{connection.release();}
 const password=randomBytes(24).toString('hex');
 await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'; ALTER ROLE ${role} SET search_path TO ${schema},public; GRANT USAGE ON SCHEMA ${schema} TO ${role}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${role}`);
 const url=new URL(enabled!);url.username=role;url.password=password;
 process.env.NODE_ENV='production';process.env.DATABASE_URL=url.toString();process.env.SESSION_ENCRYPTION_KEY=encryptionKey.toString('base64');
 process.env.JWT_SECRET=randomBytes(40).toString('hex');process.env.TORN_LIMIT_MODE='single-instance';
 globalThis.fetch=async()=>{throw new Error('Unexpected physical network request');};
 pool=new pg.Pool({connectionString:url.toString()});
 sessions=await import('../../src/lib/sessions');applicationPool=(await import('../../src/lib/db')).getPool();
 assert.deepEqual((await pool.query('SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname=current_user')).rows,[{rolsuper:false,rolcreatedb:false,rolcreaterole:false}]);
});
after(async()=>{
 if(!admin)return;
 globalThis.fetch=originalFetch;
 await applicationPool?.end();await pool?.end();
 await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE; DROP ROLE IF EXISTS ${role}`);await admin.end();
});

async function fixture(){
 await pool.query('DELETE FROM import_jobs; DELETE FROM import_ownership; DELETE FROM import_faction_state; DELETE FROM attacks; DELETE FROM revives; DELETE FROM sessions');
 const session=await sessions.sessionService.create(auth,key);
 const owner={sessionId:session.id,userId:7,factionId:55523};
 const stored=(await pool.query('SELECT credential,last_seen_at FROM sessions WHERE id=$1',[session.id])).rows[0];
 assert.notEqual(stored.credential,key);assert.equal(cipher.decrypt(stored.credential,`${session.id}:7`).key,key);
 assert.equal(await sessions.getSessionTornKey(session.id,7,55523),key);
 return {session,owner,lastSeen:stored.last_seen_at};
}
async function mutate(session:{id:string;tokenId:string},change:string){
 const id=session.id;
 if(change==='revoke')await sessions.sessionService.revoke(id,session.tokenId);
 if(change==='replace')await pool.query('UPDATE sessions SET credential=$2 WHERE id=$1',[id,cipher.encrypt(replacement,`${id}:7`)]);
 if(change==='expire')await pool.query('UPDATE sessions SET expires_at=0 WHERE id=$1',[id]);
 if(change==='idle')await pool.query('UPDATE sessions SET last_seen_at=0 WHERE id=$1',[id]);
}
const proof=()=>new Response(JSON.stringify({profile:{id:7},faction:{id:55523,position:'Commander'}}));
const page=(id=4101,next:string|null=null)=>new Response(JSON.stringify({attacks:[{id,started:id===4101?10:40}],_metadata:{links:{next}}}));
async function assertNoPage(store:ImportJobStore,owner:any,id:string){
 assert.equal((await pool.query('SELECT * FROM attacks')).rowCount,0,'unauthorized raw rows must not persist');
 assert.equal((await pool.query('SELECT * FROM import_ownership')).rowCount,0,'unauthorized associations must not persist');
 const job=(await store.get(owner,id))!;
 assert.equal(job.status,'failed');
 assert.equal(job.stages.attacks.pages,0);assert.equal(job.stages.attacks.rows,0);assert.equal(job.stages.attacks.inserted,0);assert.equal(job.stages.attacks.duplicates,0);assert.equal(job.stages.attacks.checkpoint,1);
 assert.equal((await pool.query('SELECT revision::integer AS revision FROM import_faction_state')).rows[0].revision,0);
}

// Removing the post-proof key check or the transactional session fence must let these rows through.
for(const boundary of ['final-proof','before-store'] as const)for(const change of ['revoke','replace','expire','idle']){
 test(`encrypted session ${change} at ${boundary} cannot authorize a page`,{skip:!enabled},async()=>{
  const {session,owner,lastSeen}=await fixture();let proofs=0,mutated=false;
  class BoundaryStore extends ImportJobStore{
   override async commitPage(...args:Parameters<ImportJobStore['commitPage']>){
    if(boundary==='before-store'){await mutate(session,change);mutated=true;}
    return super.commitPage(...args);
   }
  }
  const store=new BoundaryStore(pool),{job}=await store.start(owner,{from:1,to:100});
  await runImportJob(store,(await store.claim('credential-race'))!,{getCredential:sessions.getSessionTornKey,delay:async()=>{},fetchApi:async url=>{
   if(new URL(url).pathname!=='/v2/user')return page();
   if(++proofs===2&&boundary==='final-proof'){await mutate(session,change);mutated=true;}
   return proof();
  }});
  assert.equal(mutated,true,'deterministic mutation boundary must be reached');
  assert.equal(await sessions.getSessionTornKey(session.id,7,55523),change==='replace'?replacement:null);
  await assertNoPage(store,owner,job.id);
  if(change!=='idle')assert.equal((await pool.query('SELECT last_seen_at FROM sessions WHERE id=$1',[session.id])).rows[0].last_seen_at,lastSeen,'worker does not extend session idle lifetime');
 });
}

function observedPool(afterQuery:(text:string,connection:pg.PoolClient)=>Promise<void>):pg.Pool{
 return new Proxy(pool,{get(target,property){
  if(property==='connect')return async()=>{
   const connection=await target.connect();
   return new Proxy(connection,{get(client,key){
    if(key==='query')return async(config:any,values?:any[])=>{
     const result=await client.query(config,values);
     await afterQuery(typeof config==='string'?config:config.text,client);
     return result;
    };
    const value=Reflect.get(client,key);return typeof value==='function'?value.bind(client):value;
   }});
  };
  const value=Reflect.get(target,property);return typeof value==='function'?value.bind(target):value;
 }});
}
async function blocked(pid:number){
 const deadline=Date.now()+2000;
 while(Date.now()<deadline){
  if((await pool.query('SELECT cardinality(pg_blocking_pids($1)) AS n',[pid])).rows[0].n>0)return;
  await new Promise(resolve=>setTimeout(resolve,10));
 }
 assert.fail('session mutation must be observed waiting on the page transaction row lock');
}
// Without a conflicting session row lock, ordinary DML revocation could commit before this page.
for(const change of ['revoke','replace'])test(`page session lock serializes ${change} after page commit`,{skip:!enabled,timeout:15000},async()=>{
 const {session,owner}=await fixture();let pending:Promise<any>|undefined,checked=false;
 const mutator=await pool.connect();
 const pid=(await mutator.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
 const instrumented=observedPool(async text=>{
  if(!checked&&/FROM sessions .*FOR UPDATE/.test(text)){
   checked=true;
   pending=change==='revoke'
    ?mutator.query('UPDATE sessions SET revoked_at=$2,credential=NULL WHERE id=$1',[session.id,Date.now()])
    :mutator.query('UPDATE sessions SET credential=$2 WHERE id=$1',[session.id,cipher.encrypt(replacement,`${session.id}:7`)]);
   await blocked(pid);
  }
 });
 try{
  const store=new ImportJobStore(instrumented),{job}=await store.start(owner,{from:1,to:100});
  const claim=(await store.claim('serialize-before-revoke'))!;
  const fence=await store.getSessionFence(owner);
  await store.commitPage(claim.id,claim.leaseToken,'attacks',[{id:4101,started:10}],null,fence);
  await pending;assert.equal(checked,true);
  const result=(await store.get(owner,job.id))!;
  assert.equal(result.stages.attacks.status,'completed');assert.equal(result.stages.attacks.pages,1);
  assert.equal((await pool.query('SELECT * FROM attacks')).rowCount,1);assert.equal((await pool.query('SELECT * FROM import_ownership')).rowCount,1);
  assert.equal(await sessions.getSessionTornKey(session.id,7,55523),change==='revoke'?null:replacement);
 }finally{await pending;mutator.release();}
});

for(const change of ['revoke','replace'])test(`${change} holding the session lock rejects a waiting page after it commits`,{skip:!enabled,timeout:15000},async()=>{
 const {session,owner}=await fixture();let identify!:(pid:number)=>void;
 const identified=new Promise<number>(resolve=>{identify=resolve;});
 const store=new ImportJobStore(observedPool(async(text,client)=>{
  if(text==='SELECT faction_id FROM import_jobs WHERE id=$1')identify((await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid);
 }));
 const {job}=await store.start(owner,{from:1,to:100}),claim=(await store.claim('revoke-before-page'))!,fence=await store.getSessionFence(owner);
 const mutator=await pool.connect();let committed=false,persisted:Promise<any>|undefined;
 try{
  await mutator.query('BEGIN');
  if(change==='revoke')await mutator.query('UPDATE sessions SET revoked_at=$2,credential=NULL WHERE id=$1',[session.id,Date.now()]);
  else await mutator.query('UPDATE sessions SET credential=$2 WHERE id=$1',[session.id,cipher.encrypt(replacement,`${session.id}:7`)]);
  persisted=store.commitPage(claim.id,claim.leaseToken,'attacks',[{id:4101,started:10}],null,fence);
  const rejected=assert.rejects(persisted);
  await blocked(await identified);
  await mutator.query('COMMIT');committed=true;
  await rejected;
  await store.fail(claim.id,claim.leaseToken,'attacks','Session changed');
  await assertNoPage(store,owner,job.id);
 }finally{
  if(!committed)await mutator.query('ROLLBACK');
  await persisted?.catch(()=>{});mutator.release();
 }
});

// The final live check must roll back page work if wall-clock expiry occurs after the first check.
test('expiry during page persistence rolls back raw row, ownership, revision and checkpoint',{skip:!enabled,timeout:15000},async()=>{
 const {session,owner}=await fixture();let expired=false;
 const instrumented=observedPool(async text=>{
  if(!expired&&text.startsWith('INSERT INTO attacks SELECT')){
   expired=true;
   // Wait on the actual database clock, not a mocked Date or session accessor.
   await pool.query('SELECT pg_sleep(GREATEST(0,($1-extract(epoch FROM clock_timestamp())*1000)/1000)+0.02)',[expires]);
  }
 });
 const store=new ImportJobStore(instrumented),{job}=await store.start(owner,{from:1,to:100}),claim=(await store.claim('expiry-during-write'))!;
 const fence=await store.getSessionFence(owner),expires=Date.now()+300;
 await pool.query('UPDATE sessions SET expires_at=$2 WHERE id=$1',[session.id,expires]);
 await assert.rejects(store.commitPage(claim.id,claim.leaseToken,'attacks',[{id:4101,started:10}],null,fence));
 assert.equal(expired,true,'write must start while session is still live');
 await store.fail(claim.id,claim.leaseToken,'attacks','Session expired');
 await assertNoPage(store,owner,job.id);
});

for(const change of ['revoke','replace'])test(`second-page ${change} retains the first page and replacement retry resumes its cursor`,{skip:!enabled},async()=>{
 const {session,owner,lastSeen}=await fixture();const store=new ImportJobStore(pool),{job}=await store.start(owner,{from:1,to:100});
 let proofs=0;
 const fetchApi=async(url:string)=>{
  if(new URL(url).pathname==='/v2/user'){
   if(++proofs===4)await mutate(session,change);
   return proof();
  }
  return new URL(url).searchParams.get('from')==='1'?page(4101,'?from=30'):page(4102);
 };
 await runImportJob(store,(await store.claim('partial-race'))!,{getCredential:sessions.getSessionTornKey,fetchApi,delay:async()=>{}});
 let result=(await store.get(owner,job.id))!;
 assert.equal(result.status,'failed');assert.equal(result.partial,true);assert.equal(result.stages.attacks.pages,1);assert.equal(result.stages.attacks.rows,1);assert.equal(result.stages.attacks.checkpoint,30);
 assert.deepEqual((await pool.query('SELECT id::integer AS id FROM attacks')).rows,[{id:4101}]);
 assert.equal((await pool.query('SELECT * FROM import_ownership')).rowCount,1);
 if(change==='replace'){
  await store.retry(owner,job.id,'attacks');
  const cursors:string[]=[];
  await runImportJob(store,(await store.claim('replacement-retry'))!,{getCredential:sessions.getSessionTornKey,delay:async()=>{},fetchApi:async(url,apiKey)=>{
   assert.equal(apiKey,replacement);
   const u=new URL(url);
   if(u.pathname==='/v2/user')return proof();
   if(u.pathname.endsWith('attacks')){cursors.push(u.searchParams.get('from')!);return page(4102);}
   return new Response(JSON.stringify({revives:[],_metadata:{links:{next:null}}}));
  }});
  result=(await store.get(owner,job.id))!;assert.equal(result.status,'completed');assert.equal(result.stages.attacks.pages,2);assert.equal(result.stages.attacks.rows,2);
  assert.deepEqual(cursors,['30']);assert.equal((await pool.query('SELECT * FROM attacks')).rowCount,2);
 }
 assert.equal((await pool.query('SELECT last_seen_at FROM sessions WHERE id=$1',[session.id])).rows[0].last_seen_at,lastSeen);
});

for(const change of ['revoke','replace','expire'])test(`last revive proof ${change} cannot complete the job`,{skip:!enabled},async()=>{
 const {session,owner}=await fixture();const store=new ImportJobStore(pool),{job}=await store.start(owner,{from:1,to:100});
 let proofs=0;
 await runImportJob(store,(await store.claim('last-revive-race'))!,{getCredential:sessions.getSessionTornKey,delay:async()=>{},fetchApi:async url=>{
  const pathname=new URL(url).pathname;
  if(pathname==='/v2/user'){
   if(++proofs===4)await mutate(session,change);
   return proof();
  }
  return new Response(JSON.stringify({[pathname.endsWith('attacks')?'attacks':'revives']:pathname.endsWith('attacks')?[]:[{id:5101,timestamp:10}],_metadata:{links:{next:null}}}));
 }});
 const result=(await store.get(owner,job.id))!;
 assert.equal(proofs,4);assert.equal(result.status,'failed');assert.equal(result.stages.attacks.status,'completed');assert.equal(result.stages.attacks.pages,1);
 assert.equal(result.stages.revives.status,'failed');assert.equal(result.stages.revives.pages,0);assert.equal(result.stages.revives.rows,0);assert.equal(result.stages.revives.inserted,0);assert.equal(result.stages.revives.checkpoint,1);
 assert.equal((await pool.query('SELECT * FROM revives')).rowCount,0);assert.equal((await pool.query('SELECT * FROM import_ownership')).rowCount,0);
});

test('demotion committed before the page transaction rejects raw rows and ownership atomically',{skip:!enabled},async()=>{
 const {owner}=await fixture();
 class DemotionStore extends ImportJobStore {
  override async commitPage(...args:Parameters<ImportJobStore['commitPage']>){
   await pool.query("UPDATE sessions SET authority=jsonb_set(authority,'{position}','\"Bondsmith\"') WHERE id=$1",[owner.sessionId]);
   return super.commitPage(...args);
  }
 }
 const store=new DemotionStore(pool),{job}=await store.start(owner,{from:1,to:100});
 await runImportJob(store,(await store.claim('role-demotion'))!,{getCredential:sessions.getSessionTornKey,delay:async()=>{},fetchApi:async url=>new URL(url).pathname==='/v2/user'?proof():page()});
 await assertNoPage(store,owner,job.id);
});
