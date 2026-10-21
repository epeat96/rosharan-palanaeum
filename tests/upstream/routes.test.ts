import assert from 'node:assert/strict';
import test from 'node:test';
process.env.NODE_ENV = 'development';
process.env.DATABASE_URL='postgres://synthetic:synthetic@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'upstream-disposable-signing-fixture-2026';
process.env.TORN_LIMIT_MODE = 'single-instance';
const { GET } = await import('../../src/pages/api/torn/[...path].ts');
const { POST } = await import('../../src/pages/api/auth/login.ts');
const { registerTornKeyOwner } = await import('../../src/lib/torn-api.ts');
const {unitSessionToken:signJwt,installUnitSessionFixture}=await import('../helpers/session-fixture');
await installUnitSessionFixture();

const payload = { id: 12345, name: 'Kaladin', factionId: 55523, factionName: 'Rosharan Alliance', position: 'Member' };
let sequence = 0;
// Fixture owner proofs are declared for mocked upstream keys; production registration requires Torn profile proof.
registerTornKeyOwner('dummy-roster', 44556);
async function proxy(path: string, query = '', member = true) {
  const token = member ? await signJwt(payload,'dummy-roster') : '';
  return GET({ params: { path }, clientAddress: `127.1.0.${++sequence}`,
    request: new Request(`http://localhost/api/torn/${path}${query}`, { headers: {
      'X-Torn-ApiKey': 'dummy-roster', ...(token ? { cookie: `rosharan_jwt=${token}` } : {})
    } }) } as any) as Promise<Response>;
}

test('proxy denies unsupported paths/options and unauthenticated reads before traffic', async () => {
  const saved = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return new Response('{}'); };
  try {
    for (const path of ['user', 'faction/1/members', 'faction/55523/attacks', 'faction/55523/members/extra']) {
      assert.equal((await proxy(path)).status, 400);
    }
    for (const query of ['?selections=attacks', '?key=override', '?limit=100', '?foo=bar&foo=baz']) {
      assert.equal((await proxy('faction/55523/members', query)).status, 400);
    }
    assert.equal((await proxy('faction/55523/members', '', false)).status, 401);
    assert.equal(sent, 0);
  } finally { globalThis.fetch = saved; }
});

test('family rosters retain successful JSON shape; non-member signed sessions are forbidden', async () => {
  const saved = globalThis.fetch;
  const members = { members: [{ id: 7, name: 'Shallan' }] };
  globalThis.fetch = async url => { assert.match(String(url), /^https:\/\/api\.torn\.com\/v2\/faction\/(55523|53765|56416)\/members\?key=dummy-roster$/); return Response.json(members); };
  try {
    for (const id of [55523, 53765, 56416]) {
      const response = await proxy(`faction/${id}/members`);
      assert.equal(response.status, 200); assert.deepEqual(await response.json(), members);
    }
    const token = await signJwt({ ...payload, factionId: 1 });
    const response = await GET({ params: { path: 'faction/55523/members' }, clientAddress: '127.2.0.1',
      request: new Request('http://localhost/api/torn/faction/55523/members', { headers: { 'X-Torn-ApiKey': 'dummy-roster', cookie: `rosharan_jwt=${token}` } }) } as any);
    // getUserAuth rejects signed non-family claims before the proxy policy.
    assert.equal(response.status, 401);
  } finally { globalThis.fetch = saved; }
});

test('login preserves successful payload and secure cookie contract', async () => {
  const saved = globalThis.fetch;
  let cookie: any;
  globalThis.fetch = async () => Response.json({ profile: { id: payload.id, name: payload.name }, faction: { id: payload.factionId, name: payload.factionName, position: payload.position } });
  try {
    const response = await POST({ clientAddress: '127.3.0.1', request: new Request('http://localhost/api/auth/login', { method: 'POST', body: JSON.stringify({ apiKey: ' dummy-login ' }) }),
      cookies: { set: (...args: any[]) => { cookie = args; } } } as any);
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { success: true, ...payload });
    assert.equal(cookie[0], 'rosharan_jwt'); assert.equal(typeof cookie[1], 'string');
    assert.deepEqual(cookie[2], { path: '/', httpOnly: true, secure: false, maxAge: 7 * 24 * 60 * 60, sameSite: 'lax' });
  } finally { globalThis.fetch = saved; }
});

test('login key budget returns 429 with Retry-After even with spoofed IP headers', async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: { code: 16, error: 'Insufficient permissions' } });
  try {
  for (let i = 0; i < 11; i++) {
    const response = await POST({ clientAddress: '127.4.0.1', request: new Request('http://localhost/api/auth/login', {
      method: 'POST', headers: { 'X-Forwarded-For': `10.0.0.${i}` }, body: JSON.stringify({ apiKey: 'dummy-abuse' }) }) } as any);
    assert.equal(response.status, i < 10 ? 401 : 429);
    if (i === 10) assert.ok(Number(response.headers.get('Retry-After')) >= 1);
  }
  } finally { globalThis.fetch = saved; }
});

test('oversized login body rejected before fetch and malformed keys do not reach Torn', async () => {
  const saved = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return Response.json({}); };
  try {
    for (const [body, status] of [[JSON.stringify({ apiKey: 'x'.repeat(5000) }), 413], [JSON.stringify({ apiKey: 'bad&key' }), 400]] as const) {
      const response = await POST({ clientAddress: `127.5.0.${++sequence}`, request: new Request('http://localhost/api/auth/login', { method: 'POST', body }) } as any);
      assert.equal(response.status, status);
    }
    assert.equal(sent, 0);
  } finally { globalThis.fetch = saved; }
});

test('shared proxy login fallback permits distinct keys beyond ten logins', async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: { code: 16, error: 'Insufficient permissions' } });
  try {
    for (let i = 0; i < 11; i++) {
      registerTornKeyOwner(`dummy-distinct-${i}`, 100000 + i);
      const response = await POST({ clientAddress: '127.4.0.1', request: new Request('http://localhost/api/auth/login', {
        method: 'POST', body: JSON.stringify({ apiKey: `dummy-distinct-${i}` }) }) } as any);
      assert.equal(response.status, 401);
    }
  } finally { globalThis.fetch = saved; }
});

test('proxy user budget survives new JWTs, changed keys, and client addresses', async () => {
  const saved = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return Response.json({ members: [] }); };
  try {
    for (let i = 0; i < 61; i++) {
      registerTornKeyOwner(`dummy-session-${i}`, 200000 + i);
      const token = await signJwt({ ...payload, id: 67890 },`dummy-session-${i}`);
      const response = await GET({ params: { path: 'faction/55523/members' }, clientAddress: `127.6.0.${i}`,
        request: new Request('http://localhost/api/torn/faction/55523/members', { headers: { 'X-Torn-ApiKey': `dummy-session-${i}`, cookie: `rosharan_jwt=${token}` } }) } as any);
      assert.equal(response.status, i < 60 ? 200 : 429);
      if (i === 60) assert.ok(Number(response.headers.get('Retry-After')) > 0);
    }
    assert.equal(sent, 60);
  } finally { globalThis.fetch = saved; }
});

test('upstream throttles retain retry semantics in login and proxy JSON error responses', async () => {
  const saved = globalThis.fetch;
  try {
    for (const code of [5, 8, 9, 15, 17]) {
      globalThis.fetch = async () => Response.json({ error: { code, error: 'Temporary upstream failure' } });
      const response = await POST({ clientAddress: '127.7.0.1', request: new Request('http://localhost/api/auth/login', {
        method: 'POST', body: JSON.stringify({ apiKey: `dummy-transient-${code}` }) }) } as any);
      assert.equal(response.status, code === 5 ? 429 : 502);
      if (code === 5) assert.equal(response.headers.get('Retry-After'), '60');
    }
    globalThis.fetch = async () => Response.json({ error: { code: 5, error: 'Too many requests' } });
    const proxyResponse = await proxy('faction/55523/members');
    assert.equal(proxyResponse.status, 429);
    assert.equal(proxyResponse.headers.get('Retry-After'), '60');
    assert.deepEqual(await proxyResponse.json(), { error: { code: 5, error: 'Too many requests' } });
    globalThis.fetch = async () => Response.json({ error: 'Busy' }, { status: 429, headers: { 'Retry-After': '3' } });
    const response = await POST({ clientAddress: '127.7.0.1', request: new Request('http://localhost/api/auth/login', {
      method: 'POST', body: JSON.stringify({ apiKey: 'dummy-http-throttle' }) }) } as any);
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '3');
  } finally { globalThis.fetch = saved; }
});
