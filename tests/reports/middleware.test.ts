import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
// Unit-only persistence/admission isolation; real PG coverage lives in
// middleware-postgres.test.ts and never installs unitSessionToken.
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
