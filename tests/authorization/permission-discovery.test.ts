import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setImmediate } from 'node:timers/promises';
import { createSessionService, type SessionRecord, type SessionRepository } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
process.env.NODE_ENV='development';process.env.JWT_SECRET='capability-discovery-fixture-not-for-production';
process.env.DATABASE_URL='postgresql://dummy:dummy@127.0.0.1:1/disposable';
const {signJwt}=await import('../../src/lib/jwt');
const {sessionService}=await import('../../src/lib/sessions');
const {db}=await import('../../src/lib/db');
const {GET}=await import('../../src/pages/api/users/me');
const {createImportJobApi}=await import('../../src/lib/import-job-api');
const identity={id:123,name:'Fixture',factionId:55523,position:'Leader'};
async function fixture(t: any) {
 const rows=new Map<string,SessionRecord>();
 let reads=0;const readers=new Map<number,()=>void>();
 let entered!:()=>void;const proofEntered=new Promise<void>(resolve=>entered=resolve);
 const repository:SessionRepository={
  async insert(row){rows.set(row.id,structuredClone(row));},
  async get(id){readers.get(++reads)?.();return structuredClone(rows.get(id)??null);},
  async beginRefresh(id,now){const row=rows.get(id);if(!row||row.revokedAt!==null||row.expiresAt<=now||row.lastSeenAt+43200000<=now)return null;row.refreshVersion++;return structuredClone(row);},
  async updateLive(id,patch,now,version){const row=rows.get(id);if(!row||row.revokedAt!==null||row.expiresAt<=now||row.lastSeenAt+43200000<=now||(version!==undefined&&row.refreshVersion!==version))return null;Object.assign(row,patch);return structuredClone(row);},
  async revoke(id,now){const row=rows.get(id);if(row)Object.assign(row,{revokedAt:now,credential:null});},
 };
 let authority={...identity},calls=0,release!:()=>void,failure:Error|null=null;
 let pending=Promise.resolve();
 const service=createSessionService({repository,cipher:createCredentialCipher([randomBytes(32)]),validate:async()=>{calls++;entered();await pending;if(failure)throw failure;return {...authority};}});
 const session=await service.create(identity,'synthetic-discovery-key');
 const token=await signJwt({...identity,sid:session.id,jti:session.tokenId});
 t.mock.method(sessionService,'resolve',service.resolve);
 t.mock.method(db,'select',()=>({from:()=>({where:()=>({limit:async()=>[]})})}) as any);
 return {service,session,fail:(error:Error|null)=>failure=error,proofEntered,read:(count:number)=>reads>=count?Promise.resolve():new Promise<void>(resolve=>readers.set(count,resolve)),calls:()=>calls,demote:()=>{authority.position='Bondsmith';},hold:()=>{pending=new Promise(resolve=>release=resolve);},release:()=>release(),
  request:(path='/api/users/me',role?:string)=>new Request(`${role?'http://localhost':'https://app.test'}${path}`,{headers:{Cookie:`rosharan_jwt=${token}${role?`; rosharan_dev_role=${role}`:''}`}})};
}
test('concurrent capability discovery shares only in-flight fresh authority and rechecks the next request',async t=>{
 const f=await fixture(t);f.hold();
 const first=GET({request:f.request()} as any);await f.proofEntered;
 const second=GET({request:f.request()} as any);
 await f.read(2);await setImmediate();f.release();
 const responses=await Promise.all([first,second]);assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(f.calls(),1);
 f.demote();const downgraded=await GET({request:f.request()} as any);assert.equal(downgraded.status,200);
 assert.equal((await downgraded.json()).can_manage_reports,false);assert.equal(f.calls(),2);
});
test('permission discovery and import progress share a fresh proof across endpoints',async t=>{
 const f=await fixture(t);f.hold();
 const api=createImportJobApi({getStore:()=>({get:async()=>({id:'fixture-job',status:'running'})}) as any});
 const discovery=GET({request:f.request()} as any);
 await f.proofEntered;
 const progress=api.get(f.request('/api/war/import-jobs/75db38c2-6520-40ae-8cce-963147ef62c9'),'75db38c2-6520-40ae-8cce-963147ef62c9');
 await f.read(2);await setImmediate();f.release();
 const responses=await Promise.all([discovery,progress]);
 assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(f.calls(),1);
 assert.equal((await responses[0].json()).can_manage_reports,true);
 assert.equal((await responses[1].json()).job.status,'running');
 f.demote();
 assert.equal((await api.get(f.request('/api/war/import-jobs/75db38c2-6520-40ae-8cce-963147ef62c9'),'75db38c2-6520-40ae-8cce-963147ef62c9')).status,403);
 assert.equal(f.calls(),2);
});
test('simultaneous dev-role discovery shares actual proof and applies each role cookie independently',async t=>{
 const f=await fixture(t);f.hold();const roles=['Recruit','Commander'];
 const pending=roles.map(role=>GET({request:f.request('/api/users/me',role)} as any));
 await f.read(2);await setImmediate();f.release();const results=await Promise.all(pending);
 for(const [index,response] of results.entries()){assert.equal(response.status,200);const body=await response.json();assert.equal(body.position,roles[index]);assert.equal(body.can_manage_reports,index===1);}
 assert.equal(f.calls(),1);
});

test('temporary shared proof failures report retryable status across discovery and import progress',async t=>{
 const {RequestLimitError}=await import('../../src/lib/request-limits');
 const {UpstreamError}=await import('../../src/lib/upstream-fetch');
 const f=await fixture(t);
 const api=createImportJobApi({getStore:()=>{throw new Error('unproven authority reached job storage');}});
 for(const [error,status] of [[new RequestLimitError(17),429],[new UpstreamError('temporary',503),503]] as const){
  f.fail(error);
  const discovery=await GET({request:f.request()} as any);
  const progress=await api.get(f.request('/api/war/import-jobs/75db38c2-6520-40ae-8cce-963147ef62c9'),'75db38c2-6520-40ae-8cce-963147ef62c9');
  assert.equal(discovery.status,status);assert.equal(progress.status,status);
  if(status===429){assert.equal(discovery.headers.get('Retry-After'),'17');assert.equal(progress.headers.get('Retry-After'),'17');}
 }
 f.fail(null);assert.equal((await GET({request:f.request()} as any)).status,200);
});
