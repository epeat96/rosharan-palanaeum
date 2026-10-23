import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { createSessionService } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
import { postgresSessionRepository } from '../../src/lib/session-repository';
// Explicit opt-in disposable fixture only; never read DATABASE_URL for this test.
const enabled = process.env.RUN_SESSIONS_POSTGRES === '1';
test('disposable PostgreSQL enforces hash lookup, revocation race, expiry purge and encrypted key rotation', { skip: enabled ? false : 'Set RUN_SESSIONS_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  try {
    let at = 1700000000000;
    const auth = {id:123,name:'Fixture',factionId:55523,position:'Member'};
    const oldKey=randomBytes(32), newKey=randomBytes(32), repo=postgresSessionRepository(pool);
    const service=createSessionService({repository:repo,cipher:createCredentialCipher([oldKey]),validate:async()=>auth,now:()=>at});
    const s=await service.create(auth,'synthetic-raw-key');
    const row=await repo.get(s.id); assert.ok(row); assert.notEqual(row.tokenHash,s.tokenId);
    assert.doesNotMatch(JSON.stringify(row),/synthetic-raw-key/);
    assert.equal((await service.resolve(s.id,s.tokenId))?.auth.id,123);
    const rotated=createSessionService({repository:repo,cipher:createCredentialCipher([newKey,oldKey]),validate:async()=>auth,now:()=>at});
    assert.equal(await rotated.credential(s.id,123,55523),'synthetic-raw-key');
    assert.equal(createCredentialCipher([newKey]).decrypt((await repo.get(s.id))!.credential!,`${s.id}:123`).key,'synthetic-raw-key');
    // Independent service/repository instances simulate web/job processes sharing only PostgreSQL.
    let release!:(value:typeof auth)=>void, entered!:()=>void;
    const waiting=new Promise<void>(resolve=>{entered=resolve;});
    const leader={...auth,position:'Leader'};
    const older=createSessionService({repository:postgresSessionRepository(pool),cipher:createCredentialCipher([newKey]),now:()=>at,
      validate:()=>{entered();return new Promise(resolve=>{release=resolve;});}});
    const newer=createSessionService({repository:postgresSessionRepository(pool),cipher:createCredentialCipher([newKey]),now:()=>at,validate:async()=>auth});
    const concurrent=await older.create(leader,'synthetic-raw-key');
    const late=older.resolve(concurrent.id,concurrent.tokenId,true);await waiting;
    assert.equal((await newer.resolve(concurrent.id,concurrent.tokenId,true))?.auth.position,'Member');
    release(leader);assert.equal(await late,null);
    assert.equal((await repo.get(concurrent.id))?.auth.position,'Member');
    // Request start precedes another refresh, but its DB reservation happens later.
    let releaseBegin!:()=>void, enteredBegin!:()=>void;
    const beginEntered=new Promise<void>(resolve=>{enteredBegin=resolve;});
    const beginBarrier=new Promise<void>(resolve=>{releaseBegin=resolve;});
    const delayedRepo={...postgresSessionRepository(pool),async beginRefresh(id:string,now:number){enteredBegin();await beginBarrier;return repo.beginRefresh(id,now);}};
    const delayed=createSessionService({repository:delayedRepo,cipher:createCredentialCipher([newKey]),now:()=>at,validate:async()=>auth});
    const fast=createSessionService({repository:postgresSessionRepository(pool),cipher:createCredentialCipher([newKey]),now:()=>at,validate:async()=>leader});
    const reservation=await fast.create(leader,'synthetic-raw-key');
    const delayedResult=delayed.resolve(reservation.id,reservation.tokenId,true);await beginEntered;
    at+=100;assert.equal((await fast.resolve(reservation.id,reservation.tokenId,true))?.auth.position,'Leader');
    at+=100;releaseBegin();assert.equal((await delayedResult)?.auth.position,'Member');
    assert.equal((await repo.get(reservation.id))?.auth.position,'Member');
    await rotated.revoke(s.id,s.tokenId);
    assert.equal(await service.resolve(s.id,s.tokenId),null);
    assert.equal(await repo.updateLive(s.id,{lastSeenAt:at,credential:'resurrection'},at),null);
    assert.equal((await repo.get(s.id))?.credential,null);
    const unattended=await service.create(auth,'synthetic-raw-key');
    const expired=await service.create(auth,'synthetic-raw-key'); at+=43200000;
    assert.equal(await service.resolve(expired.id,expired.tokenId),null);
    assert.equal((await repo.get(expired.id))?.credential,null);
    assert.ok((await repo.purgeExpired(at)).cleaned>0);
    assert.equal((await repo.get(unattended.id))?.credential,null);
  } finally { await fixture.close(); }
});

test('production shared proof spans discovery and import progress, and temporary upstream failures stay retryable', { skip: enabled ? false : 'Set RUN_SESSIONS_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async t => {
  const fixture=await disposablePostgres();
  const previous={...process.env};
  let applicationPool:import('pg').Pool|undefined;
  try {
    process.env.NODE_ENV='production';process.env.DATABASE_URL=fixture.url;
    process.env.JWT_SECRET=randomBytes(40).toString('hex');process.env.SESSION_ENCRYPTION_KEY=randomBytes(32).toString('base64');
    process.env.TORN_LIMIT_MODE='single-instance';
    const {sessionService}=await import('../../src/lib/sessions');
    const {getPool}=await import('../../src/lib/db');applicationPool=getPool();
    const {signJwt}=await import('../../src/lib/jwt');
    const {GET}=await import('../../src/pages/api/users/me');
    const {createImportJobApi}=await import('../../src/lib/import-job-api');
    const auth={id:123,name:'Production fixture',factionId:55523,position:'Commander'};
    let release!:()=>void,entered!:()=>void,proofs=0;
    const pending=new Promise<void>(resolve=>release=resolve),proofEntered=new Promise<void>(resolve=>entered=resolve);
    t.mock.method(globalThis,'fetch',async()=>{proofs++;entered();await pending;return Response.json({profile:{id:123,name:auth.name},faction:{id:55523,position:'Commander'}});});
    const s=await sessionService.create(auth,'synthetic-shared-pg-proof');
    const token=await signJwt({...auth,sid:s.id,jti:s.tokenId});
    const request=(path='/api/users/me')=>new Request(`http://localhost${path}`,{headers:{Cookie:`rosharan_jwt=${token}; rosharan_dev_role=Recruit`}});
    const api=createImportJobApi({getStore:()=>({get:async()=>({id:'fixture-job',status:'running'})}) as any});
    const discovery=GET({request:request()} as any);await proofEntered;
    // Observe the second request's actual DB read before releasing the network proof.
    const query=applicationPool.query.bind(applicationPool);let read!:()=>void,write!:()=>void,thirdWrite!:()=>void,releaseWrites!:()=>void,writes=0;
    const firstWrite=new Promise<void>(resolve=>write=resolve),allWrites=new Promise<void>(resolve=>thirdWrite=resolve),blockedWrites=new Promise<void>(resolve=>releaseWrites=resolve);
    const secondRead=new Promise<void>(resolve=>read=resolve);
    const spy=t.mock.method(applicationPool,'query',async(...args:any[])=>{
      if(typeof args[0]==='string'&&args[0].includes('authority=COALESCE')){if(++writes===1)write();if(writes===3)thirdWrite();await blockedWrites;}
      const result=await (query as any)(...args);
      if(typeof args[0]==='string'&&args[0].startsWith('SELECT id, refresh_version'))read();
      return result;
    });
    const progress=api.get(request('/api/war/import-jobs/75db38c2-6520-40ae-8cce-963147ef62c9'),'75db38c2-6520-40ae-8cce-963147ef62c9');
    await secondRead;await new Promise(resolve=>setImmediate(resolve));release();
    await firstWrite;
    const third=GET({request:request()} as any);await allWrites;releaseWrites();
    const responses=await Promise.all([discovery,progress,third]);spy.mock.restore();
    assert.deepEqual(responses.map(r=>r.status),[200,200,200]);assert.equal(proofs,1);
    assert.equal((await responses[0].json()).position,'Commander','production never applies local development role cookies');
    assert.equal((await postgresSessionRepository(fixture.admin).get(s.id))?.refreshVersion,1);
    // Each temporary response gets a new key so a prior throttle cannot mask HTTP/body classification.
    for(const [upstream,status] of [
      [()=>Response.json({error:{code:5}},{headers:{'Retry-After':'17'}}),429],
      [()=>Response.json({error:{code:5}},{status:429,headers:{'Retry-After':'17'}}),429],
      [()=>Response.json({error:{code:0}},{status:503}),503],
    ] as const){
      const temporary=await sessionService.create(auth,randomBytes(16).toString('hex'));
      const jwt=await signJwt({...auth,sid:temporary.id,jti:temporary.tokenId});
      t.mock.method(globalThis,'fetch',async()=>upstream());
      const response=await GET({request:new Request('https://app.test/api/users/me',{headers:{Cookie:`rosharan_jwt=${jwt}`}})} as any);
      assert.equal(response.status,status);if(status===429)assert.equal(response.headers.get('Retry-After'),'17');
      const row=await postgresSessionRepository(fixture.admin).get(temporary.id);
      assert.equal(row?.revokedAt,null);assert.ok(row?.credential);assert.equal(row?.auth.position,'Commander');
    }
  } finally {
    await applicationPool?.end();await fixture.close();
    for(const name of Object.keys(process.env))if(!(name in previous))delete process.env[name];
    Object.assign(process.env,previous);
  }
});
