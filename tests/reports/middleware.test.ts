import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
process.env.NODE_ENV='development';process.env.JWT_SECRET='reports-middleware-synthetic-signing-credential-2026';
const auth=await import('../../src/lib/auth');const permissions=await import('../../src/lib/permissions');
const {unitSessionToken}=await import('../helpers/session-fixture');
const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};
async function middleware(base='/',identity:typeof actor|null=actor) {
 const source=readFileSync(new URL('../../src/middleware.ts',import.meta.url),'utf8').replaceAll('import.meta.env.BASE_URL',JSON.stringify(base)).replaceAll('import.meta.env.DEV','false');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const module={exports:{} as any};const localRequire=createRequire(new URL('../../src/middleware.ts',import.meta.url));
 vm.runInNewContext(compiled,{module,exports:module.exports,Response,console,require(id:string){if(id==='astro:middleware')return localRequire('astro/middleware');if(id==='./lib/auth')return auth;if(id==='./lib/permissions')return permissions;return localRequire(id);}});
 const cookie=identity?`rosharan_jwt=${await unitSessionToken(identity)}`:'';
 return async(path:string,next:(request:Request)=>Promise<Response>,body?:unknown)=>{
  const url=new URL(`https://fixture.test${path}`);const request=new Request(url,{method:body?'POST':'GET',headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return module.exports.onRequest({url,request,redirect:(location:string,status:number)=>new Response(null,{status,headers:{Location:location}})},()=>next(request)) as Promise<Response>;
 };
}
const existing={id:'12345678-1234-4234-8234-123456789abc',name:'War',revision:2};
test('actual middleware retains only valid authenticated correlated report conflict identity',async()=>{
 for(const base of ['/','/palanaeum/']){
  const path=`${base.replace(/\/$/,'')}/api/war/reports`;const run=await middleware(base);
  const response=await run(path,async()=>permissions.jsonResponse({error:'Exists',existing:{...existing,secret:'discard-me'},snapshotToken:'discard-me'},409));
  const data=await response.json();assert.deepEqual(data.existing,existing);assert.ok(!JSON.stringify(data).includes('discard-me'));assert.equal(data.requestId,response.headers.get('X-Request-Id'));assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 }
});
test('actual middleware suppresses invalid identities, unrelated paths/status, uncorrelated and anonymous conflicts',async()=>{
 const run=await middleware();
 for(const value of [{...existing,id:'not-a-uuid'},{...existing,name:'x'.repeat(201)},{...existing,name:''},{...existing,revision:0},{...existing,revision:Number.MAX_SAFE_INTEGER+1},[existing]]){
  const r=await run('/api/war/reports',async()=>permissions.jsonResponse({error:'Exists',existing:value},409));assert.equal((await r.json()).existing,undefined);
 }
 for(const [path,status,correlated] of [['/api/guides',409,true],['/api/war/reports',400,true],['/api/war/reports',409,false]] as const){
  const r=await run(path,async()=>correlated?permissions.jsonResponse({existing},status):new Response(JSON.stringify({existing}),{status}));assert.equal((await r.json()).existing,undefined);
 }
 const anonymous=await middleware('/',null);const response=await anonymous('/api/war/reports',async()=>{assert.fail('Must authenticate before route');});assert.equal(response.status,401);assert.equal((await response.json()).existing,undefined);
});
test('middleware and actual report save preserve faction-owned exact conflict identity through real PostgreSQL', {skip:!process.env.REPORT_TEST_DATABASE_URL},async()=>{
 const url=process.env.REPORT_TEST_DATABASE_URL;assert.equal(url,'postgresql://postgres:reports_fixture_dummy@127.0.0.1:5463/reports_fixture');
 const admin=new pg.Pool({connectionString:url});const database=`reports_middleware_${randomUUID().replaceAll('-','')}`;await admin.query(`CREATE DATABASE ${database}`);const address=new URL(url!);address.pathname=`/${database}`;const pool=new pg.Pool({connectionString:address.toString()});
 try{
  await pool.query("CREATE TABLE reports(name text NOT NULL,faction_id bigint NOT NULL,created_at bigint,data jsonb,war_result text DEFAULT 'unknown',PRIMARY KEY(name,faction_id))");
  await pool.query(readFileSync(new URL('../../drizzle/pending/reports.sql',import.meta.url),'utf8'));
  const {ReportStore}=await import('../../src/lib/report-store');const {createReportHandlers}=await import('../../src/lib/report-handler');const {generateSnapshot,sealSnapshot}=await import('../../src/lib/report-snapshot');const secret=new Uint8Array(32).fill(7);
  const handlers=createReportHandlers({auth:auth.getUserAuth,freshAuth:auth.requireFreshUserAuth,key:auth.getRequestTornKey,store:new ReportStore(pool),secret,live:async()=>{throw new Error('No live upstream fixture');},audit:async()=>{},requestId:auth.authRequestId});
  const create=async(identity:typeof actor,run:Awaited<ReturnType<typeof middleware>>)=>{
   const snapshot=generateSnapshot([],[],{factionId:identity.factionId,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:2,rosterAt:2,roster:[],coverage:{status:'unknown',attacks:0,revives:0}});
   return run('/api/war/reports',r=>handlers.save(r),{operation:'create',name:'Same name',snapshotToken:await sealSnapshot(snapshot,secret)});
  };
  const run=await middleware();const saved=await(await create(actor,run)).json();const conflict=await create(actor,run);assert.equal(conflict.status,409);assert.equal((await conflict.json()).existing.id,saved.id);
  const foreign={...actor,factionId:53765};const other=await middleware('/',foreign);const foreignSaved=await(await create(foreign,other)).json();assert.notEqual(foreignSaved.id,saved.id);const foreignConflict=await create(foreign,other);assert.equal(foreignConflict.status,409);const otherData=await foreignConflict.json();assert.equal(otherData.existing.id,foreignSaved.id);assert.notEqual(otherData.existing.id,saved.id);
 }finally{await pool.end();await admin.query(`DROP DATABASE ${database} WITH(FORCE)`);await admin.end();}
});
