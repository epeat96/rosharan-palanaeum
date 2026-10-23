import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'development';
process.env.DATABASE_URL = 'postgresql://dummy:dummy@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'local-role-route-test-secret-not-for-production';
const { unitSessionToken } = await import('../helpers/session-fixture');
const { getUserAuth, requireFreshUserAuth } = await import('../../src/lib/auth');
const { db } = await import('../../src/lib/db');
const { GET: me } = await import('../../src/pages/api/users/me');
const { POST: guides } = await import('../../src/pages/api/guides');
const { GET, POST } = await import('../../src/pages/api/dev/role');
const token = await unitSessionToken({ id: 456, name: 'Tester', factionId: 53765, position: 'Recruit' });
function request(options: { host?: string; role?: string; origin?: string | null; cookie?: boolean; body?: string; method?: string } = {}) {
  const host = options.host ?? 'localhost:4321';
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (options.cookie !== false) headers.set('Cookie', `rosharan_jwt=${token}${options.role ? `; rosharan_dev_role=${options.role}` : ''}`);
  if (options.origin !== null) headers.set('Origin', options.origin ?? `http://${host}`);
  return new Request(`http://${host}/api/dev/role`, { method: options.method ?? 'POST', headers, body: options.body ?? '{"role":"Member"}' });
}

test('selection persists in a host-only strict HttpOnly cookie and changes capabilities and fresh protected APIs', async t => {
  t.mock.method(db, 'select', () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) as any);
  for (const [role, position, manages] of [['Leader', 'Leader', true], ['Co-leader', 'Co-leader', true], ['Member', 'Member', false], ['actual', 'Recruit', false]] as const) {
    const result = await POST({ request: request({ body: JSON.stringify({ role }) }) } as any);
    assert.equal(result.status, 200);
    const cookie = result.headers.get('Set-Cookie')!;
    assert.match(cookie, /; HttpOnly; SameSite=Strict; Max-Age=2592000/);
    assert.doesNotMatch(cookie, /Domain=/);
    assert.match(cookie, /; Path=\//);
    const req = request({ role: cookie.split(';')[0].split('=')[1] });
    assert.equal((await getUserAuth(req))?.position, position);
    assert.equal((await requireFreshUserAuth(req))?.position, position);
    const capabilities = await (await me({ request: req } as any)).json();
    assert.equal(capabilities.can_manage_reports, manages);
    assert.equal(capabilities.can_manage_permissions, manages);
    assert.equal(capabilities.can_edit_guides, manages);
    assert.deepEqual(capabilities.devRole, { selection: role, actualPosition: 'Recruit', effectivePosition: position });
    // A real mutation authorizes using fresh auth before validating the guide body.
    assert.equal((await guides({ request: request({ role, body: '{}' }) } as any)).status, manages ? 400 : 403);
  }
});

test('untrusted origins cannot mutate the preference, including absent and sibling origins', async () => {
  for (const origin of [null, 'null', 'http://evil.test', 'http://localhost:9999', 'https://localhost:4321']) {
    const response = await POST({ request: request({ origin }) } as any);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
  const req = request(); req.headers.set('Sec-Fetch-Site', 'cross-site');
  assert.equal((await POST({ request: req } as any)).status, 403);
});

test('anonymous callers cannot read or write dev roles', async () => {
  for (const handler of [GET, POST]) {
    const response = await handler({ request: request({ cookie: false }) } as any);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
});

test('remote and production dev endpoints are unavailable and do not set cookies', async () => {
  for (const host of ['example.test', 'localhost.evil.test']) {
    for (const handler of [GET, POST]) assert.equal((await handler({ request: request({ host }) } as any)).status, 404);
  }
  process.env.NODE_ENV = 'production';
  try {
    for (const handler of [GET, POST]) {
      const response = await handler({ request: request() } as any);
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('Set-Cookie'), null);
    }
    {
      // Production capability payloads do not advertise development controls.
      // Use actual Leader to avoid unrelated delegated-guide database reads.
      const jwt = await unitSessionToken({ id: 789, name: 'Real Leader', factionId: 53765, position: 'Leader' });
      const req = request(); req.headers.set('Cookie', `rosharan_jwt=${jwt}; rosharan_dev_role=Member`);
      const body = await (await me({ request: req } as any)).json();
      assert.equal(body.position, 'Leader');
      assert.equal('devRole' in body, false);
    }
  } finally { process.env.NODE_ENV = 'development'; }
});

test('invalid JSON, oversized bodies and unrecognized role choices never write cookies', async () => {
  for (const [body, status] of [['{', 400], ['{"role":"Admin"}', 400], ['{"role":"Leader","id":1}', 400], ['null', 400], ['[]', 400], ['x'.repeat(1025), 413]] as const) {
    const response = await POST({ request: request({ body }) } as any);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
});

test('native forms save roles and redirect within the configured installation', async () => {
  const req = request({ body: 'role=actual' });
  req.headers.set('Content-Type', 'application/x-www-form-urlencoded');
  const response = await POST({ request: req } as any);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('Location'), '/dev/roles');
  assert.match(response.headers.get('Set-Cookie')!, /rosharan_dev_role=actual/);
});

test('native forms reject duplicate choices, malformed encoding, oversized and stalled streams', { timeout: 6000 }, async () => {
  for (const [body, status] of [['role=Member&role=Leader', 400], ['role=Admin', 400], ['role=Member&id=1', 400], ['role=' + 'x'.repeat(1024), 413]] as const) {
    const req = request({ body }); req.headers.set('Content-Type', 'application/x-www-form-urlencoded');
    const response = await POST({ request: req } as any);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
  const template = request();
  template.headers.set('Content-Type', 'application/x-www-form-urlencoded');
  const invalid = new Request(template.url, { method: 'POST', headers: template.headers, body: new Uint8Array([255]) });
  assert.equal((await POST({ request: invalid } as any)).status, 400);
  const stalled = new Request(template.url, { method: 'POST', headers: template.headers,
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('role=')); } }), duplex: 'half' } as any);
  assert.equal((await POST({ request: stalled } as any)).status, 408);
});

test('Member role retains only the actual account and faction guide-edit delegation', async t => {
  t.mock.method(db, 'select', () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 456, faction_id: 53765, can_edit_guides: true }] }) }) }) as any);
  const body = await (await me({ request: request({ role: 'Member' }) } as any)).json();
  assert.equal(body.can_edit_guides, true);
  assert.equal(body.can_manage_reports, false);
  assert.equal(body.can_manage_permissions, false);
});
