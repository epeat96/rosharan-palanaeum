import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { legacyRouteFixture } from '../helpers/legacy-route-fixture';
const actor={id:99,name:'Leader',factionId:55523,position:'Leader'};
const enabled=process.env.RUN_REPORT_MIDDLEWARE_POSTGRES==='1';
test('middleware and actual report save preserve faction-owned exact conflict identity through real PostgreSQL', {skip:enabled?false:'Set RUN_REPORT_MIDDLEWARE_POSTGRES=1 to create a fresh Docker/Postgres fixture',timeout:60000},async t=>{
 const fixture=await legacyRouteFixture(t);const pool=fixture.admin;
 try{
  const auth=await import('../../src/lib/auth');const permissions=await import('../../src/lib/permissions');
  async function middleware(base='/',identity:typeof actor=actor) {
   const source=readFileSync(new URL('../../src/middleware.ts',import.meta.url),'utf8').replaceAll('import.meta.env.BASE_URL',JSON.stringify(base)).replaceAll('import.meta.env.DEV','false');
   const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
   const module={exports:{} as any};const localRequire=createRequire(new URL('../../src/middleware.ts',import.meta.url));
   vm.runInNewContext(compiled,{module,exports:module.exports,Response,console,require(id:string){if(id==='astro:middleware')return localRequire('astro/middleware');if(id==='./lib/auth')return auth;if(id==='./lib/permissions')return permissions;return localRequire(id);}});
   const {token}=await fixture.session(identity);
   return async(path:string,next:(request:Request)=>Promise<Response>,body?:unknown)=>{
    const url=new URL(`https://fixture.test${path}`);const request=new Request(url,{method:body?'POST':'GET',headers:{Cookie:`rosharan_jwt=${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    return module.exports.onRequest({url,request,redirect:(location:string,status:number)=>new Response(null,{status,headers:{Location:location}})},()=>next(request)) as Promise<Response>;
   };
  }
  const {ReportStore}=await import('../../src/lib/report-store');const {createReportHandlers}=await import('../../src/lib/report-handler');const {generateSnapshot,sealSnapshot}=await import('../../src/lib/report-snapshot');const secret=new Uint8Array(32).fill(7);
  const handlers=createReportHandlers({auth:auth.getUserAuth,freshAuth:auth.requireFreshUserAuth,key:auth.getRequestTornKey,store:new ReportStore(pool),secret,live:async()=>{throw new Error('No live upstream fixture');},audit:async()=>{},requestId:auth.authRequestId});
  const create=async(identity:typeof actor,run:Awaited<ReturnType<typeof middleware>>)=>{
   const snapshot=generateSnapshot([],[],{factionId:identity.factionId,from:1,to:2,warId:null,outcome:'unknown',outcomeSource:'unspecified',generatedAt:2,rosterAt:2,roster:[],coverage:{status:'unknown',attacks:0,revives:0}});
   return run('/api/war/reports',r=>handlers.save(r),{operation:'create',name:'Same name',snapshotToken:await sealSnapshot(snapshot,secret)});
  };
  const run=await middleware();const created=await create(actor,run);assert.equal(created.status,200);const saved=await created.json();const conflict=await create(actor,run);assert.equal(conflict.status,409);assert.equal((await conflict.json()).existing.id,saved.id);
  const foreign={...actor,factionId:53765};const other=await middleware('/',foreign);const foreignCreate=await create(foreign,other);assert.equal(foreignCreate.status,200);const foreignSaved=await foreignCreate.json();assert.notEqual(foreignSaved.id,saved.id);const foreignConflict=await create(foreign,other);assert.equal(foreignConflict.status,409);const otherData=await foreignConflict.json();assert.equal(otherData.existing.id,foreignSaved.id);assert.notEqual(otherData.existing.id,saved.id);
 }finally{await fixture.close();}
});
