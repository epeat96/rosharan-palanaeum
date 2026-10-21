import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import pg from 'pg';
const enabled=process.env.IMPORT_TEST_DATABASE_URL;
const pool=enabled?new pg.Pool({connectionString:enabled,options:'-c search_path=imports_budget_test,public'}):null;
let Budget:any;
before(async()=>{
 if(!pool)return;await pool.query('DROP SCHEMA IF EXISTS imports_budget_test CASCADE;CREATE SCHEMA imports_budget_test');
 const module=await import('../../src/lib/shared-torn-budget').catch(()=>({}));Budget=(module as any).SharedTornBudget;
});
after(async()=>{if(pool){await pool.query('DROP SCHEMA imports_budget_test CASCADE');await pool.end();}});
test('DB shared budget accounts owner aliases, bootstrap reservations, cooldowns and two OS processes',{skip:!enabled},async()=>{
 assert.equal(typeof Budget,'function','shared owner-aware DB admission is required for web and worker');
 await pool!.query(await readFile(new URL('../../drizzle/pending/shared-torn-budget.sql',import.meta.url),'utf8'));
 const budget=new Budget(pool);
 await budget.reserve('synthetic-bootstrap');await budget.register('synthetic-bootstrap',7);
 await budget.register('synthetic-alias',7);
 const child=(key:string)=>new Promise<number>((resolve,reject)=>{
  const p=spawn(process.execPath,['--import','tsx','tests/helpers/import-budget-process.ts',key,'40'],{env:{...process.env,IMPORT_TEST_DATABASE_URL:enabled},stdio:['ignore','pipe','pipe']});
  let out='',err='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>err+=b);p.on('error',reject);p.on('exit',code=>code===0?resolve(Number(out.trim())):reject(new Error(`fixture failed ${code}: ${err}`)));
 });
 const accepted=await Promise.all([child('synthetic-bootstrap'),child('synthetic-alias')]);
 assert.equal(accepted.reduce((a,b)=>a+b,0),59,'pre-proof reservation plus both process quotas share the 60/min owner window');
 const rows=(await pool!.query('SELECT * FROM torn_shared_reservations')).rows;
 assert.equal(rows.length,60);assert.ok(rows.every(r=>Number(r.owner_id)===7));assert.ok(!JSON.stringify(rows).includes('synthetic-'));
 await pool!.query('TRUNCATE torn_shared_reservations');
 await budget.noteResponse('synthetic-bootstrap',429,undefined,'60');
 await assert.rejects(budget.reserve('synthetic-alias'),(e:any)=>e.status===429);
 await budget.forget('synthetic-bootstrap');
 await assert.rejects(budget.reserve('synthetic-alias'),(e:any)=>e.status===429,'forgetting key cannot reset owner cooldown');
});
test('DB admission outages fail closed with a safe retryable error',{skip:!enabled},async()=>{
 assert.equal(typeof Budget,'function');const broken=new pg.Pool({connectionString:'postgres://fixture:fixture@127.0.0.1:1/disposable',connectionTimeoutMillis:100});
 try{await assert.rejects(new Budget(broken).reserve('synthetic-sensitive-key'),(e:any)=>e.status===503&&!e.message.includes('synthetic-sensitive-key'));}finally{await broken.end();}
});
test('real Torn boundary reserves every underlying call and persists proved aliases before returning',{skip:!enabled},async()=>{
 assert.equal(typeof Budget,'function');
 const module=await import('../../src/lib/shared-torn-fetcher').catch(()=>({}));const wrap=(module as any).createSharedTornFetcher;
 assert.equal(typeof wrap,'function','shared admission must wrap actual upstream requests, including cold owner proof');
 await pool!.query('TRUNCATE torn_shared_reservations,torn_shared_aliases,torn_shared_cooldowns');
 const {createUpstreamFetcher}=await import('../../src/lib/upstream-fetch');
 const {createTornClient}=await import('../../src/lib/upstream-client');let network=0;
 const raw=createUpstreamFetcher({fetch:async()=>{network++;return new Response(JSON.stringify({profile:{id:77},faction:{id:55523}}));}});
 const budget=new Budget(pool),client=createTornClient(wrap(raw,async()=>budget));
 await client.fetch('https://api.torn.com/v2/faction/attacks?from=1&to=2','synthetic-real-boundary');
 assert.equal(network,2,'cold owner proof and data fetch both spend reservations');
 const rows=(await pool!.query('SELECT owner_id FROM torn_shared_reservations')).rows;
 assert.equal(rows.length,2);assert.ok(rows.every(row=>Number(row.owner_id)===77));
 const other=new Budget(pool);await other.register('synthetic-other-process',77);await other.noteResponse('synthetic-other-process',429,undefined,'60');
 await assert.rejects(client.fetch('https://api.torn.com/v2/faction/attacks?from=1&to=2','synthetic-real-boundary'),(e:any)=>e.status===429);assert.equal(network,2);
});
test('successful owner proof cannot recycle the shared cold-key bootstrap budget',{skip:!enabled},async()=>{
 await pool!.query('TRUNCATE torn_shared_reservations,torn_shared_aliases,torn_shared_cooldowns');
 const budget=new Budget(pool);
 for(let n=0;n<20;n++){await budget.reserve(`synthetic-cold-${n}`);await budget.register(`synthetic-cold-${n}`,1000+n);}
 await assert.rejects(budget.reserve('synthetic-cold-overflow'),(e:any)=>e.status===429,'successful bootstrap must remain charged globally for the full window');
});
