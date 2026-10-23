import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import pg from 'pg';
import {trackPoolShutdown} from '../helpers/postgres-pool';
const enabled=process.env.IMPORT_TEST_DATABASE_URL;
test('fixture pool shutdown waits for delayed socket disconnection',{skip:!enabled,timeout:10000},async()=>{
 class SlowCloseClient extends pg.Client {
  end():Promise<void>;
  end(callback:(err:Error)=>void):void;
  end(callback?:(err:Error)=>void):Promise<void>|void {
   if(callback){setTimeout(()=>super.end(callback),75);return;}
   return new Promise((resolve,reject)=>setTimeout(()=>super.end().then(resolve,reject),75));
  }
 }
 const pool=new pg.Pool({connectionString:enabled,Client:SlowCloseClient});
 const close=trackPoolShutdown(pool);
 let disconnected=false;
 let closed!:Promise<void>;
 pool.on('connect',client=>{closed=new Promise(resolve=>client.once('end',()=>{disconnected=true;resolve();}));});
 let shutdown:Promise<void>|undefined;
 try {
  await pool.query('SELECT 1');
  await (shutdown=close());
  assert.equal(disconnected,true,'a database drop must not race the last socket closing');
 }finally{await (shutdown??close());await closed;}
});
test('real encrypted sessions authorize job routes and production worker starts, reports health, and stops',{skip:!enabled,timeout:30000},async()=>{
 const admin=new pg.Pool({connectionString:enabled}),name=`imports_runtime_${process.pid}`,runtimeName=`${name}_dml`,password=randomBytes(24).toString('hex');
 const url=new URL(enabled!);url.username=name;url.password=password;url.pathname=`/${name}`;
 let pool:pg.Pool|undefined,applicationPool:pg.Pool|undefined,child:ReturnType<typeof spawn>|undefined;
 let closeOwnerPool:(()=>Promise<void>)|undefined,closeApplicationPool:(()=>Promise<void>)|undefined;
 const temp=await mkdtemp(join(tmpdir(),'imports-runtime-'));
 const originalFetch=globalThis.fetch;
 try{
  await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${password}'`);await admin.query(`CREATE DATABASE ${name} OWNER ${name}`);
  pool=new pg.Pool({connectionString:url.toString()});
  closeOwnerPool=trackPoolShutdown(pool);
  await pool.query('CREATE TABLE attacks(id bigint PRIMARY KEY,started bigint);CREATE TABLE revives(id bigint PRIMARY KEY,timestamp bigint)');
  for(const path of ['imports.sql','shared-torn-budget.sql','sessions.sql'])await pool.query(await readFile(new URL(`../../drizzle/pending/${path}`,import.meta.url),'utf8'));
  await admin.query(`CREATE ROLE ${runtimeName} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`);
  await pool.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO ${runtimeName}; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO ${runtimeName}; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO ${runtimeName}`);
  const runtimeUrl=new URL(url);runtimeUrl.username=runtimeName;
  process.env.NODE_ENV='production';process.env.JWT_SECRET=randomBytes(40).toString('hex');process.env.SESSION_ENCRYPTION_KEY=randomBytes(32).toString('base64');
  process.env.DATABASE_URL=runtimeUrl.toString();process.env.TORN_LIMIT_MODE='single-instance';
  let position='Leader',factionId=55523;const upstreamKeys:string[]=[];
  globalThis.fetch=async input=>{const u=new URL(String(input));upstreamKeys.push(u.searchParams.get('key')??'');return new Response(JSON.stringify({profile:{id:7,name:'Synthetic private name'},faction:{id:factionId,position}}));};
  const {sessionService}=await import('../../src/lib/sessions');const {signJwt}=await import('../../src/lib/jwt');
  applicationPool=(await import('../../src/lib/db')).getPool();
  closeApplicationPool=trackPoolShutdown(applicationPool);
  const auth={id:7,name:'Synthetic private name',factionId:55523,position:'Leader'},key='synthetic-encrypted-runtime-key';
  const session=await sessionService.create(auth,key),token=await signJwt({...auth,sid:session.id,jti:session.tokenId});
  const {importJobApi}=await import('../../src/lib/import-job-api');
  const request=(body:unknown)=>new Request('https://app.test/api/war/import-jobs',{method:'POST',headers:{cookie:`rosharan_jwt=${token}`,'X-Torn-ApiKey':'synthetic-untrusted-header'},body:JSON.stringify(body)});
  const created=await importJobApi.start(request({from:1,to:100}));assert.equal(created.status,202);const {job}=await created.json();
  assert.deepEqual([...new Set(upstreamKeys)],[key],'only encrypted-session credential reaches Torn');
  const list=await (await importJobApi.list(request({}))).json();assert.equal(list.jobs[0].id,job.id);
  const read=await importJobApi.get(request({}),job.id);assert.equal(read.status,200);
  assert.equal((await importJobApi.cancel(request({}),job.id)).status,200);
  position='Member';assert.equal((await importJobApi.clear(request({action:'preview',from:1,to:100}))).status,403,'fresh demotion rejects destructive action');
  position='Leader';const preview=await (await importJobApi.clear(request({action:'preview',from:1,to:100}))).json();assert.ok(preview.confirmation);
  assert.equal((await importJobApi.clear(request({action:'clear',from:1,to:100,confirmation:preview.confirmation}))).status,200);
  const rows=(await pool.query('SELECT * FROM import_jobs')).rows;assert.ok(!JSON.stringify(rows).includes(key));assert.ok(!JSON.stringify(rows).includes('synthetic-untrusted-header'));
  const credential=(await pool.query('SELECT credential FROM sessions')).rows[0].credential;assert.notEqual(credential,key);assert.ok(!credential.includes(key));
  factionId=53765;assert.equal((await importJobApi.clear(request({action:'preview',from:1,to:100}))).status,401);assert.equal((await importJobApi.get(request({}),job.id)).status,401);
  const {ImportJobStore}=await import('../../src/lib/import-job-store');
  const abandoned=await new ImportJobStore(pool).start({sessionId:session.id,userId:7,factionId:55523},{from:1,to:100});
  const build=spawnSync(process.execPath,['scripts/build-import-worker.mjs'],{encoding:'utf8'});assert.equal(build.status,0,build.stderr);
  const healthFile=join(temp,'health.json'),env={...process.env,IMPORT_WORKER_HEALTH_FILE:healthFile};
  child=spawn(process.execPath,['dist/import-worker/runner.mjs'],{env,stdio:['ignore','pipe','pipe']});let stderr='';child.stderr!.on('data',b=>stderr+=b);
  const exited=new Promise(resolve=>child!.once('exit',resolve));
  let healthy=false;
  for(let n=0;n<100;n++){
   if(child.exitCode!==null)break;
   try{await stat(healthFile);healthy=true;break;}catch{await new Promise(resolve=>setTimeout(resolve,25));}
  }
  assert.equal(healthy,true,stderr);
  const health=spawnSync(process.execPath,['dist/import-worker/runner.mjs','--healthcheck'],{env,encoding:'utf8'});assert.equal(health.status,0,health.stderr);
  assert.equal((await stat(healthFile)).mode&0o777,0o600);
  let processed=false;
  for(let n=0;n<100;n++){
   const result=(await pool.query('SELECT status FROM import_jobs WHERE id=$1',[abandoned.job.id])).rows[0];
   if(result.status==='failed'){processed=true;break;}await new Promise(resolve=>setTimeout(resolve,25));
  }
  assert.equal(processed,true,'real worker must fail the revoked-session job without an upstream call');
  child.kill('SIGTERM');assert.equal(await exited,0,stderr);assert.equal((await stat(healthFile).catch(()=>null)),null);
 }finally{
  globalThis.fetch=originalFetch;if(child&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
  await closeApplicationPool?.();await closeOwnerPool?.();await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);await admin.query(`DROP ROLE IF EXISTS ${runtimeName}`);await admin.query(`DROP ROLE IF EXISTS ${name}`);await admin.end();await rm(temp,{recursive:true,force:true});
 }
});
