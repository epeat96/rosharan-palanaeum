import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createSessionService } from '../../src/lib/session-service';
import { createCredentialCipher } from '../../src/lib/session-credentials';
import { postgresSessionRepository } from '../../src/lib/session-repository';
// Explicit opt-in disposable fixture only; never read DATABASE_URL for this test.
const url = process.env.SESSION_TEST_DATABASE_URL;
test('disposable PostgreSQL enforces hash lookup, revocation race, expiry purge and encrypted key rotation', { skip: !url }, async () => {
  assert.match(url!, /^postgresql:\/\/postgres:sessions_fixture_password_2026@127\.0\.0\.1:5461\/sessions_fixture$/);
  const pool = new pg.Pool({connectionString:url});
  try {
    await pool.query('DROP TABLE IF EXISTS sessions');
    await pool.query(await readFile(new URL('../../drizzle/pending/sessions.sql',import.meta.url),'utf8'));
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
    await rotated.revoke(s.id,s.tokenId);
    assert.equal(await service.resolve(s.id,s.tokenId),null);
    assert.equal(await repo.updateLive(s.id,{lastSeenAt:at,credential:'resurrection'},at),null);
    assert.equal((await repo.get(s.id))?.credential,null);
    const expired=await service.create(auth,'synthetic-raw-key'); at+=43200000;
    assert.equal(await service.resolve(expired.id,expired.tokenId),null);
    assert.equal((await repo.get(expired.id))?.credential,null);
  } finally { await pool.end(); }
});
