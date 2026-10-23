import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'local-role-test-secret-not-for-production-use';
const { unitSessionToken } = await import('../helpers/session-fixture');
const { getUserAuth, requireFreshUserAuth, getRequestSessionId, getRequestTornKey } = await import('../../src/lib/auth');
const { sessionService } = await import('../../src/lib/sessions');
const { GET: me } = await import('../../src/pages/api/users/me');
const identity = { id: 123, name: 'Local Archivist', factionId: 55523, position: 'Recruit' };
const key = 'synthetic-local-role-credential';
const token = await unitSessionToken(identity, key);
function request(host = 'localhost:4321', role?: string, jwt: string | null = token) {
  return new Request(`http://${host}/archive/api/users/me`, { headers: {
    Cookie: [jwt && `rosharan_jwt=${jwt}`, role !== undefined && `rosharan_dev_role=${role}`].filter(Boolean).join('; '),
  } });
}

test('authenticated loopback development defaults to Leader across ordinary and fresh auth', async () => {
  for (const host of ['localhost:4321', '127.0.0.1:4321', '[::1]:4321']) {
    assert.deepEqual(await getUserAuth(request(host)), { ...identity, position: 'Leader' });
    assert.deepEqual(await requireFreshUserAuth(request(host)), { ...identity, position: 'Leader' });
  }
});

test('role selection and actual reset retain credential, identity and session scope', async () => {
  const id = await getRequestSessionId(request());
  for (const [cookie, position] of [['Leader', 'Leader'], ['Co-leader', 'Co-leader'], ['Member', 'Member'], ['actual', 'Recruit'], ...['Recruit','Squire','Knight','Bondsmith','Commander','Lord Commander'].map(role => [role, role])]) {
    const req = request('localhost:4321', cookie);
    assert.deepEqual(await getUserAuth(req), { ...identity, position });
    assert.deepEqual(await requireFreshUserAuth(req), { ...identity, position });
    assert.equal(await getRequestTornKey(req), key);
    assert.equal(await getRequestSessionId(req), id);
  }
  assert.deepEqual(await getUserAuth(request('example.test')), identity);
});

test('invalid or duplicate override cookies fall back to the local default', async () => {
  for (const role of ['Admin', '%ZZ', '%4de mber', 'Member; rosharan_dev_role=Leader', '', '"Member"']) {
    assert.equal((await getUserAuth(request('localhost', role)))?.position, 'Leader');
  }
});

test('anonymous and invalid sessions cannot be promoted by a role cookie', async () => {
  for (const jwt of [null, 'invalid']) {
    assert.equal(await getUserAuth(request('localhost', 'Leader', jwt)), null);
    assert.equal(await requireFreshUserAuth(request('localhost', 'Leader', jwt)), null);
  }
});

test('non-loopback hosts and production ignore overrides and proxy host headers', async () => {
  for (const host of ['example.test', 'localhost.example.test', '192.168.1.2', '127.0.0.1.example.test']) {
    const req = request(host, 'Leader');
    req.headers.set('X-Forwarded-Host', 'localhost');
    assert.deepEqual(await getUserAuth(req), identity);
    assert.deepEqual(await requireFreshUserAuth(req), identity);
  }
  const forwarded = request('localhost', 'Leader');
  forwarded.headers.set('X-Forwarded-Host', 'localhost');
  assert.deepEqual(await getUserAuth(forwarded), identity);
  process.env.NODE_ENV = 'production';
  try { assert.deepEqual(await getUserAuth(request('localhost', 'Leader')), identity); }
  finally { process.env.NODE_ENV = 'development'; }
});

test('capability response uses effective authority without exposing credential or session handle', async () => {
  const response = await me({ request: request() } as any);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.position, 'Leader');
  assert.equal(body.can_manage_reports, true);
  assert.equal(body.can_manage_payouts, true);
  assert.equal(body.can_manage_permissions, true);
  assert.equal(body.can_edit_guides, true);
  assert.doesNotMatch(JSON.stringify(body), new RegExp(`${key}|${token}`));
});

test('fresh validation still rejects a revoked session despite the override', async () => {
  const { verifyJwt } = await import('../../src/lib/jwt');
  const claims = (await verifyJwt(token))!;
  await sessionService.revoke(claims.sid, claims.jti);
  assert.equal(await requireFreshUserAuth(request('localhost', 'Leader')), null);
});
