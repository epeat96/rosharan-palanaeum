import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV='development';
process.env.DATABASE_URL='postgres://fixture:fixture@127.0.0.1:1/disposable';
process.env.JWT_SECRET='imports-route-fixture-secret-for-tests-only';
const {signJwt}=await import('../../src/lib/jwt');
const {POST:attacks}=await import('../../src/pages/api/war/fetch-attacks');
const {POST:revives}=await import('../../src/pages/api/war/fetch-revives');
const {POST:clear}=await import('../../src/pages/api/war/clear');
const {GET:list,POST:start}=await import('../../src/pages/api/war/import-jobs/index');
const {GET:get}=await import('../../src/pages/api/war/import-jobs/[id]/index');
const {POST:cancel}=await import('../../src/pages/api/war/import-jobs/[id]/cancel');
const {POST:retry}=await import('../../src/pages/api/war/import-jobs/[id]/retry');
const bare=await signJwt({id:7,name:'Fixture',factionId:55523,position:'Leader'});
for(const [name,handler] of Object.entries({attacks,revives,clear,list,start,get,cancel,retry})){
 test(`${name} denies header-only, forged and old identity-only tokens without reading body or job DB`,async()=>{
  for(const cookie of ['', 'rosharan_jwt=forged',`rosharan_jwt=${bare}`]){
   const request=new Request('https://app.test/api/war/import-jobs',{method:'POST',headers:{cookie,'X-Torn-ApiKey':'synthetic-old-header'},body:new ReadableStream({pull(){throw new Error('unauthenticated body was read');}}),duplex:'half'} as RequestInit);
   const response=await handler({request,params:{id:'75db38c2-6520-40ae-8cce-963147ef62c9'}} as never);
   assert.equal(response.status,401);assert.match(response.headers.get('Cache-Control')??'',/no-store/);
   assert.equal((await response.json()).ok,false);
  }
 });
}
