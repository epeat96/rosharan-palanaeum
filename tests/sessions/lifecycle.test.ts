import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createSessionService, type SessionRecord, type SessionRepository } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
const auth = { id: 123, name: 'Archivist', factionId: 55523, position: 'Leader' };
const raw = '1234567890abcdef';
function fixture(cipher = createCredentialCipher([randomBytes(32)])) {
  let now = 1700000000000;
  let upstream: typeof auth | null | Error | Promise<typeof auth|null> = auth;
  let calls = 0;
  const rows = new Map<string, SessionRecord>();
  const repo: SessionRepository = {
    async insert(row) { rows.set(row.id, structuredClone(row)); },
    async get(id) { const row = rows.get(id); return row ? structuredClone(row) : null; },
    async beginRefresh(id, at) {
      const row=rows.get(id); if (!row || row.revokedAt !== null || row.expiresAt <= at || row.lastSeenAt+43200000<=at) return null;
      row.refreshVersion++;return structuredClone(row);
    },
    async updateLive(id, patch, at, refreshVersion) {
      const row = rows.get(id);
      if (!row || row.revokedAt !== null || row.expiresAt <= at || row.lastSeenAt + 43200000 <= at || (refreshVersion !== undefined && refreshVersion !== row.refreshVersion)) return null;
      Object.assign(row, patch); return structuredClone(row);
    },
    async revoke(id, at) { const row = rows.get(id); if (row) Object.assign(row, { revokedAt: at, credential: null }); },
  };
  const createService = () => createSessionService({ repository: repo, cipher, now: () => now,
    async validate(key) { assert.equal(key, raw); calls++; if (upstream instanceof Error) throw upstream; return upstream; } });
  return { service: createService(), createService, rows, repo, setNow: (value: number) => now = value,
    advance: (ms: number) => now += ms, upstream: (value: typeof upstream) => upstream = value, calls: () => calls };
}

test('session bearer nonce is stored hashed and raw credentials are encrypted and bound to the session owner', async () => {
  const f = fixture(); const created = await f.service.create(auth, raw);
  const row = f.rows.get(created.id)!;
  assert.notEqual(row.tokenHash, created.tokenId);
  assert.doesNotMatch(JSON.stringify(row), new RegExp(raw));
  assert.equal(await f.service.resolve(created.id, 'wrong-token'), null);
  assert.equal((await f.service.resolve(created.id, created.tokenId))?.auth.id, 123);
  assert.equal(await f.service.credential(created.id, 999, 55523), null);
  assert.equal(await f.service.credential(created.id, 123, 53765), null);
  assert.equal(await f.service.credential(created.id, 123, 55523), raw);
});

test('logout revokes copied tokens and deletes upstream credentials for jobs', async () => {
  const f = fixture(); const s = await f.service.create(auth, raw);
  await f.service.revoke(s.id, s.tokenId);
  assert.equal(await f.service.resolve(s.id, s.tokenId), null);
  assert.equal(await f.service.credential(s.id, 123, 55523), null);
  assert.equal(f.rows.get(s.id)?.credential, null);
});

test('absolute seven-day expiry and twelve-hour idle expiry deny and purge credentials', async () => {
  for (const expiredBy of ['idle', 'absolute']) {
    const f = fixture(); const s = await f.service.create(auth, raw);
    if (expiredBy === 'absolute') {
      for (let hour = 0; hour < 167; hour++) { f.advance(3600000); assert.ok(await f.service.resolve(s.id, s.tokenId)); }
      f.advance(3600000);
    } else f.advance(43200000);
    assert.equal(await f.service.resolve(s.id, s.tokenId), null);
    assert.equal(f.rows.get(s.id)?.credential, null);
  }
});

test('authority refresh is bounded by five minutes and sensitive access forces validation', async () => {
  const f = fixture(); const s = await f.service.create(auth, raw);
  f.upstream({ ...auth, position: 'Member' }); f.advance(299999);
  assert.equal((await f.service.resolve(s.id, s.tokenId))?.auth.position, 'Leader');
  assert.equal(f.calls(), 0);
  assert.equal((await f.service.resolve(s.id, s.tokenId, true))?.auth.position, 'Member');
  f.upstream(null); f.advance(300000);
  assert.equal(await f.service.resolve(s.id, s.tokenId), null);
  assert.equal(await f.service.credential(s.id, 123, 55523), null);
});

test('upstream outage fails fresh access closed; no stale identity survives refresh failure', async () => {
  const f = fixture(); const s = await f.service.create(auth, raw); f.upstream(new Error('secret key must never escape'));
  assert.equal(await f.service.resolve(s.id, s.tokenId, true), null);
  f.advance(300000); assert.equal(await f.service.resolve(s.id, s.tokenId), null);
  assert.equal(await f.service.credential(s.id, 123, 55523), null);
});

test('membership changes invalidate session instead of moving its faction or user scope', async () => {
  for (const change of [{ factionId: 53765 }, { factionId: 999 }, { id: 124 }]) {
    const f = fixture(); const s = await f.service.create(auth, raw); f.upstream({ ...auth, ...change });
    assert.equal(await f.service.resolve(s.id, s.tokenId, true), null);
    assert.equal(f.rows.get(s.id)?.credential, null);
  }
});

test('in-flight refresh cannot resurrect a session revoked concurrently', async () => {
  const f = fixture(); const s = await f.service.create(auth, raw);
  const original = f.repo.updateLive;
  f.repo.updateLive = async (...args) => { await f.repo.revoke(s.id, Date.now()); return original(...args); };
  assert.equal(await f.service.resolve(s.id, s.tokenId, true), null);
});

test('credential rotation reads previous key, reencrypts and denies tampered or transplanted ciphertext', async () => {
  const oldKey = randomBytes(32), newKey = randomBytes(32);
  const old = createCredentialCipher([oldKey]), rotated = createCredentialCipher([newKey, oldKey]);
  const stored = old.encrypt(raw, 'session:123');
  assert.equal(rotated.decrypt(stored, 'session:123').key, raw);
  assert.equal(rotated.decrypt(stored, 'session:123').needsRotation, true);
  const next = rotated.encrypt(raw, 'session:123');
  assert.equal(createCredentialCipher([newKey]).decrypt(next, 'session:123').key, raw);
  assert.throws(() => createCredentialCipher([newKey]).decrypt(stored, 'session:123'));
  assert.throws(() => rotated.decrypt(stored, 'session:124'));
  assert.throws(() => rotated.decrypt(stored.slice(0, -4) + 'xxxx', 'session:123'));
});

test('ordinary members retain generic session credential access without war-import authority', async () => {
  const f = fixture(); const s = await f.service.create({ ...auth, position: 'Member' }, raw);
  assert.equal(await f.service.credential(s.id, 123, 55523), raw);
});


test('independent service older Leader validation cannot overwrite a newer Member reply, including requests started in the same millisecond', async () => {
  const f=fixture();const s=await f.service.create(auth,raw);
  let release!:(value:typeof auth)=>void;
  f.upstream(new Promise(resolve=>{release=resolve;}));
  const older=f.createService().resolve(s.id,s.tokenId,true);
  await new Promise(resolve=>setImmediate(resolve));
  f.upstream({...auth,position:'Member'});
  assert.equal((await f.service.resolve(s.id,s.tokenId,true))?.auth.position,'Member');
  release(auth);
  assert.equal(await older,null);
  assert.equal((await f.service.resolve(s.id,s.tokenId))?.auth.position,'Member');
});

for (const boundary of ['revoke','idle','absolute'] as const) test(`shared fresh proof cannot survive ${boundary} while validation is pending`, async () => {
  const f=fixture(),s=await f.service.create(auth,raw);
  let release!:(value:typeof auth)=>void;f.upstream(new Promise(resolve=>release=resolve));
  const first=f.service.resolve(s.id,s.tokenId,true);
  await new Promise(resolve=>setImmediate(resolve));
  const second=f.service.resolve(s.id,s.tokenId,true);
  await new Promise(resolve=>setImmediate(resolve));
  if(boundary==='revoke')await f.service.revoke(s.id,s.tokenId);
  if(boundary==='idle')f.advance(43200000);
  if(boundary==='absolute')f.rows.get(s.id)!.expiresAt=0;
  release(auth);
  assert.deepEqual(await Promise.all([first,second]),[null,null]);
  assert.equal(f.calls(),1);
});

test('worker and browser share due proof while checking nonce and immutable worker owner separately', async () => {
  const f=fixture(),s=await f.service.create(auth,raw);f.advance(300000);
  const before=f.rows.get(s.id)!.lastSeenAt;
  let release!:(value:typeof auth)=>void;f.upstream(new Promise(resolve=>release=resolve));
  const worker=f.service.credential(s.id,auth.id,auth.factionId);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(await f.service.resolve(s.id,'wrong-token',true),null);
  assert.equal(await f.service.credential(s.id,999,auth.factionId),null);
  assert.equal(f.rows.get(s.id)!.lastSeenAt,before);
  const browser=f.service.resolve(s.id,s.tokenId,true);
  await new Promise(resolve=>setImmediate(resolve));release({...auth,position:'Member'});
  assert.equal(await worker,raw);assert.equal((await browser)?.auth.position,'Member');assert.equal(f.calls(),1);
  assert.equal(f.rows.get(s.id)!.lastSeenAt,before+300000);
});

test('shared proof is discarded after denial and never authorizes another session',async()=>{
  const f=fixture(),a=await f.service.create(auth,raw),b=await f.service.create(auth,raw);
  f.upstream(new Error('temporary outage'));
  assert.equal(await f.service.resolve(a.id,a.tokenId,true),null);
  f.upstream({...auth,position:'Member'});
  assert.equal((await f.service.resolve(a.id,a.tokenId,true))?.auth.position,'Member');
  assert.equal((await f.service.resolve(b.id,b.tokenId,true))?.auth.position,'Member');
  assert.equal(f.calls(),3);
});

test('typed temporary proof failures propagate without revoking or committing cached authority',async()=>{
  const {RequestLimitError}=await import('../../src/lib/request-limits');
  const {UpstreamError}=await import('../../src/lib/upstream-fetch');
  for(const error of [new RequestLimitError(17),new UpstreamError('unavailable',503)]){
    const f=fixture(),s=await f.service.create(auth,raw);const before=structuredClone(f.rows.get(s.id));
    f.upstream(error);
    await assert.rejects(f.service.resolve(s.id,s.tokenId,true),value=>value===error);
    const row=f.rows.get(s.id)!;assert.equal(row.revokedAt,null);assert.equal(row.credential,before!.credential);assert.deepEqual(row.auth,before!.auth);
    f.upstream({...auth,position:'Member'});
    assert.equal((await f.service.resolve(s.id,s.tokenId,true))?.auth.position,'Member');
  }
});

test('a third fresh request joins the wave while the first two durable commits are pending', {timeout:5000},async()=>{
  const f=fixture(),s=await f.service.create(auth,raw);
  let releaseProof!:(value:typeof auth)=>void;f.upstream(new Promise(resolve=>releaseProof=resolve));
  let releaseWrites!:()=>void,firstWrite!:()=>void,thirdWrite!:()=>void,writes=0;
  const blocked=new Promise<void>(resolve=>releaseWrites=resolve),entered=new Promise<void>(resolve=>firstWrite=resolve),allEntered=new Promise<void>(resolve=>thirdWrite=resolve);
  const update=f.repo.updateLive;
  f.repo.updateLive=async(...args)=>{if(++writes===1)firstWrite();if(writes===3)thirdWrite();await blocked;return update(...args);};
  const first=f.service.resolve(s.id,s.tokenId,true);await new Promise(resolve=>setImmediate(resolve));
  const second=f.service.resolve(s.id,s.tokenId,true);await new Promise(resolve=>setImmediate(resolve));
  releaseProof({...auth,position:'Member'});await entered;
  const third=f.service.resolve(s.id,s.tokenId,true);await allEntered;releaseWrites();
  const results=await Promise.all([first,second,third]);
  assert.deepEqual(results.map(result=>result?.auth.position),['Member','Member','Member']);assert.equal(f.calls(),1);
  f.upstream({...auth,position:'Bondsmith'});
  assert.equal((await f.service.resolve(s.id,s.tokenId,true))?.auth.position,'Bondsmith');assert.equal(f.calls(),2);
});

test('ciphertext rotation does not split an unfinished wave for the same credential', {timeout:5000},async()=>{
  const oldKey=randomBytes(32),newKey=randomBytes(32),cipher=createCredentialCipher([newKey,oldKey]);
  const f=fixture(cipher),s=await f.service.create(auth,raw);
  f.rows.get(s.id)!.credential=createCredentialCipher([oldKey]).encrypt(raw,`${s.id}:123`);
  let releaseProof!:(value:typeof auth)=>void;f.upstream(new Promise(resolve=>releaseProof=resolve));
  let releaseWrites!:()=>void,secondWrite!:()=>void,thirdWrite!:()=>void,writes=0;
  const blocked=new Promise<void>(resolve=>releaseWrites=resolve),entered=new Promise<void>(resolve=>secondWrite=resolve),allEntered=new Promise<void>(resolve=>thirdWrite=resolve);
  const update=f.repo.updateLive;
  f.repo.updateLive=async(...args)=>{writes++;if(writes===2)secondWrite();if(writes===3)thirdWrite();if(writes>=2)await blocked;return update(...args);};
  const first=f.service.resolve(s.id,s.tokenId,true);await new Promise(resolve=>setImmediate(resolve));
  const second=f.service.resolve(s.id,s.tokenId,true);await new Promise(resolve=>setImmediate(resolve));
  releaseProof({...auth,position:'Member'});assert.equal((await first)?.auth.position,'Member');await entered;
  assert.equal(createCredentialCipher([newKey]).decrypt(f.rows.get(s.id)!.credential!,`${s.id}:123`).key,raw);
  const third=f.service.resolve(s.id,s.tokenId,true);await allEntered;releaseWrites();
  assert.deepEqual((await Promise.all([second,third])).map(result=>result?.auth.position),['Member','Member']);assert.equal(f.calls(),1);
});
