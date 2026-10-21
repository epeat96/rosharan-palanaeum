import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'authorization-test-only-secret-never-use-in-production';
const { unitSessionToken: signJwt } = await import('../helpers/session-fixture');
const { getUserAuth, getFactionId } = await import('../../src/lib/auth');
const identity = { id: 123, name: 'Test Archivist', factionId: 55523, position: 'Member' };
async function requestFor(overrides = {}) {
  const token = await signJwt({ ...identity, ...overrides });
  return new Request('https://example.test/api/war/report', {
    headers: { Cookie: `rosharan_jwt=${encodeURIComponent(token)}` },
  });
}

test('anonymous and invalid cookies do not establish identity', async () => {
  assert.equal(await getUserAuth(new Request('https://example.test')), null);
  assert.equal(await getUserAuth(new Request('https://example.test', { headers: { Cookie: 'rosharan_jwt=invalid' } })), null);
});

test('valid family sessions retain the existing auth APIs', async () => {
  for (const factionId of [55523, 53765, 56416]) {
    const request = await requestFor({ factionId });
    assert.deepEqual(await getUserAuth(request), { ...identity, factionId });
    assert.equal(await getFactionId(request), factionId);
  }
});

test('signed non-family claims never establish membership or faction context', async () => {
  const request = await requestFor({ factionId: 99999, position: 'Leader' });
  assert.equal(await getUserAuth(request), null);
  assert.equal(await getFactionId(request), null);
});

test('invalid user IDs cannot establish identity or faction context', async () => {
  for (const id of [0, -1, 1.5, '123']) {
    const request = await requestFor({ id });
    assert.equal(await getUserAuth(request), null);
    assert.equal(await getFactionId(request), null);
  }
});
