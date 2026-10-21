import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const enabled = process.env.IMPORT_TEST_DATABASE_URL;
// Explicit opt-in. This fixture drops its own isolated schema, never application tables.
const pool = enabled ? new pg.Pool({ connectionString: enabled, options: '-c search_path=imports_test,public' }) : null;
let Store: any;
const ownerA = { sessionId: 'session-a', userId: 7, factionId: 55523 };
const ownerB = { sessionId: 'session-b', userId: 8, factionId: 53765 };
before(async () => {
  if (!pool) return;
  await pool.query('DROP SCHEMA IF EXISTS imports_test CASCADE; CREATE SCHEMA imports_test');
  await pool.query('CREATE TABLE attacks(id bigint PRIMARY KEY, started bigint); CREATE TABLE revives(id bigint PRIMARY KEY, timestamp bigint)');
  // No undeclared imports from a not-yet-created module hide the RED assertion.
  const module = await import('../../src/lib/import-job-store').catch(() => ({}));
  Store = (module as any).ImportJobStore;
});
after(async () => { if (pool) { await pool.query('DROP SCHEMA imports_test CASCADE'); await pool.end(); } });

test('durable imports expose the PostgreSQL implementation', { skip: !enabled }, () => {
  assert.equal(typeof Store, 'function', 'ImportJobStore must implement durable job and ownership transactions');
});

test('PostgreSQL jobs: idempotency, lease restart fencing, checkpoints, cancellation and stage retry', { skip: !enabled }, async () => {
  assert.equal(typeof Store, 'function');
  await pool!.query(await readFile(new URL('../../drizzle/pending/imports.sql', import.meta.url), 'utf8'));
  const store = new Store(pool);
  const [first, second] = await Promise.all([store.start(ownerA, {from:1,to:100}), store.start(ownerA, {from:1,to:100})]);
  assert.equal(first.job.id, second.job.id); assert.equal([first.reused,second.reused].filter(Boolean).length,1);
  const claim = await store.claim('worker-one'); assert.equal(claim.id, first.job.id);
  await store.commitPage(claim.id, claim.leaseToken, 'attacks', [{id:101,started:10},{id:102,started:20}], 30);
  let job = await store.get(ownerA, claim.id);
  assert.equal(job.stages.attacks.inserted,2); assert.equal(job.stages.attacks.checkpoint,30);
  assert.equal(await store.get(ownerB, claim.id),null);
  assert.equal(await new Store(pool).claim('worker-two'),null,'live lease is not stolen');
  await pool!.query("UPDATE import_jobs SET lease_until=0 WHERE id=$1",[claim.id]);
  const recovered = await new Store(pool).claim('after-process-restart');
  assert.equal(recovered.id,claim.id); assert.notEqual(recovered.leaseToken,claim.leaseToken);
  assert.equal(recovered.stages.attacks.checkpoint,30);
  await assert.rejects(store.commitPage(claim.id,claim.leaseToken,'attacks',[{id:999,started:40}],null));
  await store.commitPage(claim.id,recovered.leaseToken,'attacks',[{id:102,started:20},{id:103,started:40}],null);
  await store.fail(claim.id,recovered.leaseToken,'revives','Upstream unavailable');
  job = await store.get(ownerA,claim.id); assert.equal(job.status,'failed'); assert.equal(job.stages.attacks.status,'completed');
  assert.equal(job.stages.attacks.pages,2); assert.equal(job.stages.attacks.duplicates,1);
  await assert.rejects(store.retry(ownerA,claim.id,'attacks'));
  await store.retry(ownerA,claim.id,'revives');
  const retry = await store.claim('retry-worker');
  assert.equal(retry.stages.attacks.status,'completed'); assert.equal(retry.stages.revives.checkpoint,1);
  await store.commitPage(retry.id,retry.leaseToken,'revives',[{id:201,timestamp:12}],50);
  await store.cancel(ownerA,retry.id);
  await assert.rejects(store.commitPage(retry.id,retry.leaseToken,'revives',[{id:202,timestamp:55}],null));
  await store.settleCancellation(retry.id,retry.leaseToken);
  job=await store.get(ownerA,retry.id); assert.equal(job.status,'cancelled'); assert.equal(job.partial,true);
  assert.equal(job.stages.attacks.status,'completed'); assert.equal(job.stages.revives.inserted,1);
  assert.equal((await pool!.query('SELECT id FROM revives ORDER BY id')).rows.length,1);
});

test('PostgreSQL ownership: two families, selected interval, conservative legacy retention and atomic rollback', { skip: !enabled }, async () => {
  assert.equal(typeof Store,'function');
  await pool!.query('TRUNCATE import_jobs,import_ownership,import_clear_previews,import_faction_state,import_legacy_retention,attacks,revives');
  await pool!.query('INSERT INTO attacks VALUES(900,10); INSERT INTO import_legacy_retention VALUES(\'attacks\',900)');
  const store = new Store(pool);
  for (const owner of [ownerA,ownerB]) {
    const {job}=await store.start(owner,{from:1,to:100}); const c=await store.claim('fixture');
    assert.equal(c.id,job.id);
    await store.commitPage(c.id,c.leaseToken,'attacks',[{id:301,started:10},{id:302,started:90},{id:900,started:10}],null);
    await store.commitPage(c.id,c.leaseToken,'revives',[{id:401,timestamp:10},{id:402,timestamp:90}],null);
  }
  const preview=await store.previewClear(ownerA,{from:1,to:50});
  assert.deepEqual(preview.counts,{attacks:2,revives:1});
  await assert.rejects(store.clear(ownerB,{from:1,to:50},preview.confirmation));
  const cleared=await store.clear(ownerA,{from:1,to:50},preview.confirmation);
  assert.deepEqual(cleared.removed,{attacks:2,revives:1}); assert.deepEqual(cleared.deleted,{attacks:0,revives:0});
  assert.equal((await pool!.query('SELECT * FROM import_ownership WHERE faction_id=53765')).rowCount,5);
  const p=await store.previewClear(ownerB,{from:1,to:50});
  // A real server trigger fails the second raw delete after the attack delete ran.
  await pool!.query("CREATE FUNCTION fail_revive_delete() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'fixture rollback'; END$$; CREATE TRIGGER fixture_fail BEFORE DELETE ON revives FOR EACH ROW EXECUTE FUNCTION fail_revive_delete()");
  await assert.rejects(store.clear(ownerB,{from:1,to:50},p.confirmation));
  assert.equal((await pool!.query('SELECT * FROM attacks WHERE id=301')).rowCount,1);
  assert.equal((await pool!.query('SELECT * FROM import_ownership WHERE faction_id=53765 AND event_time<=50')).rowCount,3);
  await pool!.query('DROP TRIGGER fixture_fail ON revives');
  const final=await store.clear(ownerB,{from:1,to:50},p.confirmation);
  assert.deepEqual(final.deleted,{attacks:1,revives:1});
  assert.equal((await pool!.query('SELECT * FROM attacks WHERE id IN (900,302)')).rowCount,2,'legacy and out-of-range retained');
  await assert.rejects(store.clear(ownerB,{from:1,to:50},p.confirmation),'confirmation is single use');
});

test('worker performs real page checkpoints, preserves attacks on revive failure, then retries only revives', {skip:!enabled},async()=>{
  assert.equal(typeof Store,'function');
  const module=await import('../../src/lib/import-job-worker').catch(()=>({}));
  const run=(module as any).runImportJob;assert.equal(typeof run,'function','HTTP-independent worker must execute jobs');
  await pool!.query('TRUNCATE import_jobs,import_ownership,import_clear_previews,import_faction_state,import_legacy_retention,attacks,revives');
  const store=new Store(pool);const {job}=await store.start(ownerA,{from:1,to:100});
  const calls:string[]=[];let reviveFails=true;
  const fetchApi=async(url:string)=>{
    const u=new URL(url);calls.push(u.pathname);
    if(u.pathname==='/v2/user')return new Response(JSON.stringify({profile:{id:7},faction:{id:55523}}));
    if(u.pathname.endsWith('revives')&&reviveFails)return new Response('{}',{status:503});
    const stage=u.pathname.endsWith('attacks')?'attacks':'revives';
    return new Response(JSON.stringify({[stage]:[{id:stage==='attacks'?501:601,started:10,timestamp:10}],_metadata:{links:{next:null}}}));
  };
  const options={getCredential:async()=> 'synthetic-owner-key',fetchApi,delay:async()=>{}};
  await run(store,await store.claim('engine'),options);
  let result=await store.get(ownerA,job.id);assert.equal(result.status,'failed');assert.equal(result.stages.attacks.status,'completed');assert.equal(result.stages.revives.status,'failed');
  const attackRequests=calls.filter(p=>p.endsWith('attacks')).length;reviveFails=false;
  await store.retry(ownerA,job.id,'revives');await run(store,await store.claim('engine-retry'),options);
  result=await store.get(ownerA,job.id);assert.equal(result.status,'completed');
  assert.equal(calls.filter(p=>p.endsWith('attacks')).length,attackRequests);assert.equal(result.stages.revives.inserted,1);
  assert.ok(!JSON.stringify((await pool!.query('SELECT * FROM import_jobs')).rows).includes('synthetic-owner-key'));
});

test('job and clear API validate bounded bodies, authorize exact scope, and emit committed purge counts', {skip:!enabled},async()=>{
  process.env.NODE_ENV='development';
  const module=await import('../../src/lib/import-job-api').catch(()=>({}));
  const createApi=(module as any).createImportJobApi;assert.equal(typeof createApi,'function','bounded authorized job routes required');
  await pool!.query('TRUNCATE import_jobs,import_ownership,import_clear_previews,import_faction_state,import_legacy_retention,attacks,revives');
  const store=new Store(pool);let authenticated=true,leader=true,keyOwner=7;const events:any[]=[];
  const api=createApi({getAuth:async()=>authenticated?{id:7,name:'Fixture',factionId:55523,position:'Member'}:null,
    getFreshAuth:async()=>authenticated?{id:7,name:'Fixture',factionId:55523,position:leader?'Leader':'Member'}:null,
    getSessionId:async()=>ownerA.sessionId,getKey:async()=> 'synthetic-route-key',getStore:()=>store,
    fetchApi:async()=>new Response(JSON.stringify({profile:{id:keyOwner},faction:{id:55523}})),recordEvent:async(e:any)=>events.push(e)});
  const request=(body:unknown)=>new Request('https://app.test/api/war/import-jobs',{method:'POST',body:JSON.stringify(body)});
  authenticated=false;
  const forbiddenBody=new Request('https://app.test/import',{method:'POST',body:new ReadableStream({pull(){throw new Error('unauthenticated body read');}}),duplex:'half'} as RequestInit);
  assert.equal((await api.start(forbiddenBody)).status,401);authenticated=true;
  assert.equal((await api.start(request({from:100,to:1}))).status,400);
  assert.equal((await api.start(request({from:1,to:100,padding:'x'.repeat(17000)}))).status,413);
  keyOwner=8;assert.equal((await api.start(request({from:1,to:100}))).status,403);assert.equal((await store.list(ownerA)).length,0);keyOwner=7;
  const first=await api.start(request({from:1,to:100}));assert.equal(first.status,202);const {job}=await first.json();
  const second=await (await api.start(request({from:1,to:100}))).json();assert.equal(second.job.id,job.id);assert.equal(second.reused,true);
  assert.equal((await (await api.list(new Request('https://app.test/jobs'))).json()).jobs[0].id,job.id);
  assert.equal((await api.get(new Request('https://app.test/jobs'), 'bad-id')).status,404);
  assert.equal((await api.retry(request({stage:'arbitrary'}),job.id)).status,400);
  assert.equal((await api.cancel(request({}),job.id)).status,200);
  leader=false;assert.equal((await api.clear(request({action:'preview',from:1,to:100}))).status,403);leader=true;
  const preview=await (await api.clear(request({action:'preview',from:1,to:100}))).json();
  assert.equal(typeof preview.confirmation,'string');
  assert.equal((await api.clear(request({action:'clear',from:1,to:100,confirmation:preview.confirmation}))).status,200);
  assert.equal(events.at(-1).outcome,'success');assert.deepEqual(events.at(-1).scope,{type:'faction',from:1,to:100,attacks:0,revives:0});
  assert.ok(!JSON.stringify(events).includes('synthetic-route-key'));
});
