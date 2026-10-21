import assert from 'node:assert/strict';
import { test } from 'node:test';

// The combined source supplies sessions/audit-events. Persistence/admission is an
// explicit unit fixture; authority, request validation and audit code remain real.
test('actual admin route uses fresh server session, bounded body, trusted target and correlated audit event', async t => {
  process.env.NODE_ENV = 'development';
  process.env.JWT_SECRET = 'api-contracts-composition-synthetic-jwt-key';
  process.env.SESSION_ENCRYPTION_KEY = Buffer.from(Array.from({ length: 32 }, (_, index) => index + 1)).toString('base64');
  process.env.DATABASE_URL = 'postgresql://synthetic:synthetic@127.0.0.1:1/disposable';
  process.env.TORN_LIMIT_MODE = 'single-instance';
  const { installUnitSessionFixture } = await import('../helpers/session-fixture');
  await installUnitSessionFixture();
  const { sessionService } = await import('../../src/lib/sessions');
  const { signJwt } = await import('../../src/lib/jwt');
  const { registerTornKeyOwner } = await import('../../src/lib/torn-api');
  const { db } = await import('../../src/lib/db');
  const { POST } = await import('../../src/pages/api/admin/users');
  const auth = { id: 10, name: 'Fixture leader', factionId: 55523, position: 'Leader' };
  const sid = '4d15de23-0bd4-4a4d-981c-71f2ba45d2f2', jti = 'a'.repeat(43);
  const token = await signJwt({ ...auth, sid, jti });
  const freshness: boolean[] = [];
  const authRequestIds: string[] = [];
  let loggedIn = true;
  t.mock.method(sessionService, 'resolve', async (id: string, tokenId: string, fresh: boolean, requestId: string) => {
    authRequestIds.push(requestId);
    assert.equal(id, sid); assert.equal(tokenId, jti); freshness.push(fresh);
    return loggedIn ? { id: sid, auth, key: 'synthetic-admin-server-key' } : null;
  });
  registerTornKeyOwner('synthetic-admin-server-key', 10);
  const fetched: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('key'), 'synthetic-admin-server-key');
    fetched.push(url.pathname);
    return Response.json({ members: url.pathname.includes('/53765/') ? [{ id: 22, name: 'Verified target' }] : [] });
  });
  const writes: unknown[] = [];
  t.mock.method(db, 'insert', () => ({ values: (value: unknown) => { writes.push(value); return { onConflictDoUpdate: async () => {} }; } }) as any);
  const lines: string[] = [];
  t.mock.method(process.stderr, 'write', ((line: string) => { lines.push(String(line)); return true; }) as any);
  const request = (body: string) => new Request('http://fixture.test/api/admin/users', {
    method: 'POST', headers: { Cookie: `rosharan_jwt=${token}`, 'X-Torn-ApiKey': 'forged-browser-key' }, body,
  });
  const response = await POST({ request: request(JSON.stringify({ userId: 22, can_edit_guides: true, name: 'forged', faction_id: 9999 })) } as any);
  assert.equal(response.status, 200);
  assert.equal(freshness[0], true);
  assert.ok(authRequestIds.every(id => id === response.headers.get('X-Request-Id')));
  assert.deepEqual(writes, [{ id: 22, name: 'Verified target', faction_id: 53765, can_edit_guides: true }]);
  assert.equal(fetched.length, 3);
  const event = lines.map(line => JSON.parse(line)).find(event => event.event === 'permission' && event.outcome === 'success');
  assert.equal(event.requestId, response.headers.get('X-Request-Id'));
  assert.doesNotMatch(lines.join(''), /synthetic-admin-server-key|forged-browser-key|Verified target|Fixture leader/);
  const oversized = await POST({ request: request(JSON.stringify({ userId: 22, can_edit_guides: true, padding: 'x'.repeat(17000) })) } as any);
  assert.equal(oversized.status, 413);
  assert.equal(writes.length, 1);
  loggedIn = false;
  assert.equal((await POST({ request: request('{') } as any)).status, 401);
  assert.equal(writes.length, 1);
});
