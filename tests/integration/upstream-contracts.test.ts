import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'integration-local-fixture-signing-key-2026';
process.env.DATABASE_URL = 'postgres://dummy:dummy@127.0.0.1:1/disposable';
const { createImportHandler } = await import('../../src/lib/import-handler');
const { verifyImportCredential } = await import('../../src/lib/import-credential');
const { RequestLimitError } = await import('../../src/lib/request-limits');
const { UpstreamError } = await import('../../src/lib/upstream-fetch');
const { fetchTornApi } = await import('../../src/lib/torn-api');
const { unitSessionToken: signJwt,installUnitSessionFixture } = await import('../helpers/session-fixture');
await installUnitSessionFixture();
const { db } = await import('../../src/lib/db');
const live = await import('../../src/pages/api/war/report');
const times = await import('../../src/pages/api/war/get-war-times');
const auth = { id: 714, name: 'Fixture', factionId: 55523, position: 'Commander' };
const result = (data: unknown) => new Response(JSON.stringify(data));
const profile = (id = auth.id, factionId = auth.factionId) => ({ profile: { id }, faction: { id: factionId } });
const errors = () => [new RequestLimitError(17), ...[400, 499, 502, 504].map(status => new UpstreamError('Torn request failed', status))];
const request = (key = 'integration-dummy') => new Request('https://fixture.test/api/war/fetch-attacks', {
  method: 'POST', headers: { 'X-Torn-ApiKey': key }, body: JSON.stringify({ from: 1, to: 100 }),
});

for (const error of errors()) {
  test(`credential proof preserves exported error ${error.status}`, async () => {
    await assert.rejects(verifyImportCredential('dummy', auth, async () => { throw error; }), thrown => thrown === error);
  });
  for (const phase of ['proof', 'later-page']) {
    test(`import ${phase} preserves ${error.status} and confirmed counts`, async () => {
      let fetched = 0;
      const stored: number[] = [];
      const handler = createImportHandler({ endpoint: 'attacks', getAuth: async () => auth,
        mapRow: (row: { id: number }) => row, delay: async () => {},
        insertBatch: async rows => { stored.push(...rows.map(row => row.id)); return rows; },
        fetchApi: async url => {
          if (new URL(url).pathname === '/v2/user') { if (phase === 'proof') throw error; return result(profile()); }
          if (fetched++) throw error;
          return result({ attacks: [{ id: 1 }, { id: 2 }], _metadata: { links: { next: '?from=10' } } });
        },
      });
      const response = await handler(request());
      const data = await response.json();
      assert.equal(response.status, error.status);
      assert.equal(response.headers.get('Retry-After'), error.status === 429 ? '17' : null);
      assert.equal(data.ok, false);
      assert.equal(data.partial, phase === 'later-page');
      assert.equal(data.inserted, stored.length);
      assert.equal(data.inserted, phase === 'later-page' ? 2 : 0);
      assert.equal(data.pages, phase === 'later-page' ? 1 : 0);
      assert.equal(data.failedRows, 0);
      assert.deepEqual(data.resume, { from: phase === 'later-page' ? 10 : 1, to: 100 });
    });
  }
}

async function apiRequest(path: string, key: string, identity = auth) {
  return new Request(`https://fixture.test/api/war/${path}`, { headers: {
    Cookie: `rosharan_jwt=${await signJwt(identity,key)}`, 'X-Torn-ApiKey': key,
  } });
}
function privateError(response: Response, data: any) {
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('Vary'), 'Cookie');
  assert.equal(data.requestId, response.headers.get('X-Request-Id'));
  assert.ok(data.requestId);
}
test('typed-error fixture establishes its owner only through a fresh direct Torn proof', async t => {
  t.mock.method(globalThis, 'fetch', async () => result(profile()));
  await fetchTornApi('https://api.torn.com/v2/user?selections=basic,faction', 'typed-error-owner-dummy');
});
for (const status of [400, 499, 502, 504]) {
  for (const [name, handler, path] of [['report', live.GET, 'report?from=1&to=2'], ['war-times', times.GET, 'get-war-times?warId=1']] as const) {
    test(`${name} returns safe private typed ${status} errors`, async t => {
      t.mock.method(globalThis, 'fetch', async () => { throw new UpstreamError('Torn request failed', status); });
      t.mock.method(db, 'select', () => { throw new Error('SQL must not run'); });
      const response = await handler({ request: await apiRequest(path, 'typed-error-owner-dummy') } as any);
      assert.equal(response.status, status);
      const data = await response.json(); privateError(response, data);
      assert.doesNotMatch(JSON.stringify(data), /dummy-|SQL/);
    });
  }
}
for (const [name, handler, path] of [['report', live.GET, 'report?from=1&to=2'], ['war-times', times.GET, 'get-war-times?warId=1']] as const) {
  test(`${name} returns 429 Retry-After for the real shared owner quota`, async t => {
    const id = name === 'report' ? 7714 : 7715;
    const key = `quota-${name}-dummy`;
    t.mock.method(globalThis, 'fetch', async () => result(profile(id)));
    t.mock.method(db, 'select', () => { throw new Error('SQL must not run'); });
    for (let i = 0; i < 60; i++) await fetchTornApi('https://api.torn.com/v2/user?selections=basic,faction', key);
    const response = await handler({ request: await apiRequest(path, key, { ...auth, id }) } as any);
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get('Retry-After')) >= 1);
    privateError(response, await response.json());
  });
}

test('live enrichment makes one fresh proof and one session-scoped roster request without bootstrap duplication', async t => {
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname; paths.push(path);
    return result(path === '/v2/user' ? profile() : { members: [{ id: auth.id, name: 'Verified name', position: 'Knight' }] });
  });
  t.mock.method(db, 'select', () => ({ from: () => ({ where: () => ({ orderBy: () => ({limit:async()=>[]}) }) }) }) as any);
  assert.equal((await live.GET({ request: await apiRequest('report?from=1&to=2', 'fresh-enrichment-dummy') } as any)).status, 200);
  assert.deepEqual(paths, ['/v2/user', '/v2/faction/55523/members']);
});

test('war-times requires trusted auth before contacting Torn and keeps unknown errors private', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw new Error('secret URL dummy-key'); });
  const anonymous = await times.GET({ request: new Request('https://fixture.test/api/war/get-war-times?warId=1', { headers: { 'X-Torn-ApiKey': 'dummy' } }) } as any);
  assert.equal(anonymous.status, 401); assert.equal(upstream.mock.calls.length, 0);
  const failed = await times.GET({ request: await apiRequest('get-war-times?warId=1', 'unknown-failure-dummy') } as any);
  assert.equal(failed.status, 502); const data = await failed.json(); privateError(failed, data);
  assert.equal(data.error, 'Could not reach Torn API'); assert.doesNotMatch(JSON.stringify(data), /secret|dummy-key/);
});

for (const [owner, faction] of [[auth.id + 1, auth.factionId], [auth.id, 53765]]) {
  test(`live shared proof rejects mismatched owner/faction ${owner}/${faction} before roster or SQL`, async t => {
    const paths: string[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
      paths.push(new URL(String(input)).pathname); return result(profile(owner, faction));
    });
    t.mock.method(db, 'select', () => { throw new Error('Forbidden SQL'); });
    const response = await live.GET({ request: await apiRequest('report?from=1&to=2', `mismatch-${owner}-${faction}-dummy`) } as any);
    assert.equal(response.status, 403); privateError(response, await response.json());
    assert.deepEqual(paths, ['/v2/user']);
  });
}

test('war-times retains successful start/end/result shape and trusts the session faction', async t => {
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname; paths.push(path);
    return result(path === '/v2/user' ? profile() : { rankedwarreport: { start: 1, end: 100, winner: auth.factionId } });
  });
  const response = await times.GET({ request: await apiRequest('get-war-times?warId=42', 'war-times-success-dummy') } as any);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { start: 1, end: 100, warResult: 'victory' });
  assert.deepEqual(paths, ['/v2/user', '/v2/faction/42/rankedwarreport']);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});

for (const error of errors()) {
  test(`credential JSON reader preserves typed ${error.status} failures`, async () => {
    await assert.rejects(verifyImportCredential('dummy', auth, async () => result(profile()), async () => { throw error; }), thrown => thrown === error);
  });
}

test('upstream HTTP 429 retains Retry-After during proof and after confirmed import writes', async () => {
  for (const phase of ['proof', 'later-page']) {
    let fetched = 0;
    const handler = createImportHandler({ endpoint: 'attacks', getAuth: async () => auth,
      mapRow: (row: { id: number }) => row, insertBatch: async rows => rows, delay: async () => {},
      fetchApi: async url => {
        if (new URL(url).pathname === '/v2/user' && phase !== 'proof') return result(profile());
        if (phase === 'later-page' && !fetched++) return result({ attacks: [{ id: 1 }], _metadata: { links: { next: '?from=10' } } });
        return new Response('{}', { status: 429, headers: { 'Retry-After': '23' } });
      },
    });
    const response = await handler(request());
    assert.equal(response.status, 429); assert.equal(response.headers.get('Retry-After'), '23');
    const body = await response.json(); assert.equal(body.inserted, phase === 'proof' ? 0 : 1);
    assert.equal(body.partial, phase === 'later-page');
  }
});

test('real owner quota after a confirmed import page returns truthful partial state without resetting its budget', async t => {
  const id = 8814, key = 'quota-import-confirmed-dummy';
  let imports = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path === '/v2/user') return result(profile(id));
    imports++;
    return result({ attacks: [{ id: 1 }, { id: 2 }], _metadata: { links: { next: '?from=10' } } });
  });
  for (let i = 0; i < 58; i++) await fetchTornApi('https://api.torn.com/v2/user?selections=basic,faction', key);
  const stored: number[] = [];
  const handler = createImportHandler({ endpoint: 'attacks', getAuth: async () => ({ ...auth, id }),
    mapRow: (row: { id: number }) => row, delay: async () => {},
    insertBatch: async rows => { stored.push(...rows.map(row => row.id)); return rows; },
  });
  const response = await handler(request(key)); const data = await response.json();
  assert.equal(response.status, 429); assert.ok(Number(response.headers.get('Retry-After')) >= 1);
  assert.equal(imports, 1); assert.deepEqual(stored, [1, 2]);
  assert.equal(data.inserted, 2); assert.equal(data.pages, 1); assert.equal(data.failedRows, 0); assert.equal(data.partial, true);
  assert.deepEqual(data.resume, { from: 10, to: 100 });
  await assert.rejects(fetchTornApi('https://api.torn.com/v2/user?selections=basic,faction', key), RequestLimitError);
});

for (const status of [499, 502, 504, 429]) {
  test(`roster enrichment ${status} stops before private SQL`, async t => {
    const identity = { ...auth, id: 9900 + status };
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
      if (new URL(String(input)).pathname === '/v2/user') return result(profile(identity.id));
      if (status === 429) return new Response('{}', { status, headers: { 'Retry-After': '19' } });
      throw new UpstreamError('Could not load faction roster', status);
    });
    t.mock.method(db, 'select', () => { throw new Error('SQL must not run'); });
    const response = await live.GET({ request: await apiRequest('report?from=1&to=2', `roster-failure-${status}-dummy`, identity) } as any);
    assert.equal(response.status, status); privateError(response, await response.json());
    assert.equal(response.headers.get('Retry-After'), status === 429 ? '19' : null);
  });
}

test('Torn JSON request-limit errors are retryable during proof and after confirmed import pages', async () => {
  for (const phase of ['proof', 'later-page']) {
    let fetched = 0;
    const handler = createImportHandler({ endpoint: 'attacks', getAuth: async () => auth,
      mapRow: (row: { id: number }) => row, insertBatch: async rows => rows, delay: async () => {},
      fetchApi: async url => {
        if (new URL(url).pathname === '/v2/user' && phase !== 'proof') return result(profile());
        if (phase === 'later-page' && !fetched++) return result({ attacks: [{ id: 1 }], _metadata: { links: { next: '?from=10' } } });
        return result({ error: { code: 5, error: 'Too many requests' } });
      },
    });
    const response = await handler(request()); const data = await response.json();
    assert.equal(response.status, 429); assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal(data.inserted, phase === 'proof' ? 0 : 1); assert.equal(data.partial, phase === 'later-page');
  }
});

for (const [code, status] of [[5, 429], [8, 502]]) {
  test(`roster JSON error ${code} fails before SQL with truthful status ${status}`, async t => {
    const identity = { ...auth, id: 9800 + code };
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => result(
      new URL(String(input)).pathname === '/v2/user' ? profile(identity.id) : { error: { code, error: 'Torn failure' } }));
    t.mock.method(db, 'select', () => { throw new Error('SQL must not run'); });
    const response = await live.GET({ request: await apiRequest('report?from=1&to=2', `roster-json-${code}-dummy`, identity) } as any);
    assert.equal(response.status, status); privateError(response, await response.json());
    assert.equal(response.headers.get('Retry-After'), code === 5 ? '60' : null);
  });
}
