import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createSessionService, type SessionRecord, type SessionRepository } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
const auth = { id: 123, name: 'Archivist', factionId: 55523, position: 'Leader' };
const raw = '1234567890abcdef';
function fixture() {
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
  const cipher = createCredentialCipher([randomBytes(32)]);
  const service = createSessionService({ repository: repo, cipher, now: () => now,
    async validate(key) { assert.equal(key, raw); calls++; if (upstream instanceof Error) throw upstream; return upstream; } });
  return { service, rows, repo, setNow: (value: number) => now = value,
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

test('ordinary members retain session-bound import access under the existing member import policy', async () => {
  const f = fixture(); const s = await f.service.create({ ...auth, position: 'Member' }, raw);
  assert.equal(await f.service.credential(s.id, 123, 55523), raw);
});


test('older Leader validation cannot overwrite a newer Member reply, including requests started in the same millisecond', async () => {
  const f=fixture();const s=await f.service.create(auth,raw);
  let release!:(value:typeof auth)=>void;
  f.upstream(new Promise(resolve=>{release=resolve;}));
  const older=f.service.resolve(s.id,s.tokenId,true);
  await new Promise(resolve=>setImmediate(resolve));
  f.upstream({...auth,position:'Member'});
  assert.equal((await f.service.resolve(s.id,s.tokenId,true))?.auth.position,'Member');
  release(auth);
  assert.equal(await older,null);
  assert.equal((await f.service.resolve(s.id,s.tokenId))?.auth.position,'Member');
});
