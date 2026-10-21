import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'middleware-disposable-signing-fixture-2026';
const auth = await import('../../src/lib/auth');
const permissions = await import('../../src/lib/permissions');
const { unitSessionToken: signJwt } = await import('../helpers/session-fixture');
const jwt = await signJwt({ id: 714, name: 'Fixture', factionId: 55523, position: 'Member' }, 'middleware-dummy');

// Execute the actual middleware with Astro's real defineMiddleware; replace only Vite's compile-time env.
function middleware(base = '/') {
  const source = readFileSync(new URL('../../src/middleware.ts', import.meta.url), 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base)).replaceAll('import.meta.env.DEV', 'false');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} as any };
  const require = createRequire(new URL('../../src/middleware.ts', import.meta.url));
  vm.runInNewContext(compiled, { module, exports: module.exports, Response, console, require(id: string) {
    if (id === 'astro:middleware') return require('astro/middleware');
    if (id === './lib/auth') return auth;
    if (id === './lib/permissions') return permissions;
    return require(id);
  } });
  return async (path: string, next: () => Promise<Response>, signed = true) => {
    const url = new URL(`https://fixture.test${path}`);
    return module.exports.onRequest({ url, request: new Request(url, { headers: signed ? { Cookie: `rosharan_jwt=${jwt}` } : {} }),
      redirect: (location: string, status: number) => new Response(null, { status, headers: { Location: location } }),
    }, next) as Promise<Response>;
  };
}

for (const status of [400, 429, 499, 500, 502, 504]) {
  test(`actual private middleware preserves safe import ${status} confirmed counters and retry headers`, async () => {
    const body = { ok: false, error: status === 500 ? 'Database write failed' : 'Torn request failed', partial: true,
      pages: 1, pagesFetched: 2, inserted: 2, duplicates: 1, failedRows: status === 500 ? 1 : 0,
      source: { userId: 714, factionId: 55523 }, range: { from: 1, to: 100 }, resume: { from: 10, to: 100 } };
    const response = await middleware()('/api/war/fetch-attacks', async () => {
      const safe = permissions.jsonResponse(body, status, `fixture-${status}`);
      if (status === 429) safe.headers.set('Retry-After', '17');
      return safe;
    });
    assert.equal(response.status, status); const data = await response.json();
    assert.deepEqual(data, { ...body, requestId: `fixture-${status}` });
    assert.equal(response.headers.get('Retry-After'), status === 429 ? '17' : null);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(data.requestId, response.headers.get('X-Request-Id'));
  });
}

test('actual middleware sanitizes unmarked server failures while retaining typed gateway status', async () => {
  for (const status of [500, 502, 504]) {
    const response = await middleware()('/api/war/get-war-times', async () => new Response(JSON.stringify({ error: 'SQL postgres password secret' }), { status }));
    assert.equal(response.status, status); const data = await response.json();
    assert.equal(data.error, 'Unable to complete request'); assert.doesNotMatch(JSON.stringify(data), /SQL|postgres|password|secret/);
    assert.equal(data.requestId, response.headers.get('X-Request-Id')); assert.ok(data.requestId);
  }
});

test('actual middleware rejects prefix lookalikes before private routing, for anonymous and signed sessions', async () => {
  for (const base of ['/palanaeum', '/palanaeum/']) {
    for (const signed of [false, true]) {
      const response = await middleware(base)('/palanaeumX/api/users/me', async () => { assert.fail('Outside-base request must not route'); }, signed);
      assert.equal(response.status, 404); assert.equal(response.headers.get('Location'), null);
    }
  }
});


test('actual import handler failure survives actual middleware with confirmed writes and quota retry scope', async () => {
  const { createImportHandler } = await import('../../src/lib/import-handler');
  const { RequestLimitError } = await import('../../src/lib/request-limits');
  let page = 0;
  const handler = createImportHandler({ endpoint: 'attacks', mapRow: (row: { id: number }) => row,
    insertBatch: async rows => rows, delay: async () => {},
    fetchApi: async url => {
      if (new URL(url).pathname === '/v2/user') return Response.json({ profile: { id: 714 }, faction: { id: 55523 } });
      if (page++) throw new RequestLimitError(17);
      return Response.json({ attacks: [{ id: 1 }, { id: 2 }], _metadata: { links: { next: '?from=10' } } });
    },
  });
  const response = await middleware()('/api/war/fetch-attacks', () => handler(new Request('https://fixture.test/api/war/fetch-attacks', {
    method: 'POST', headers: { Cookie: `rosharan_jwt=${jwt}`, 'X-Torn-ApiKey': 'middleware-dummy' }, body: JSON.stringify({ from: 1, to: 100 }),
  })));
  const data = await response.json(); assert.equal(response.status, 429); assert.equal(response.headers.get('Retry-After'), '17');
  assert.equal(data.ok, false); assert.equal(data.partial, true); assert.equal(data.inserted, 2); assert.equal(data.pages, 1);
  assert.equal(data.failedRows, 0); assert.deepEqual(data.resume, { from: 10, to: 100 });
  assert.deepEqual(data.source, { userId: 714, factionId: 55523 });
});

test('middleware strips unsafe recovery fields, wrong source association and invalid retry values', async () => {
  for (const retry of ['-1', '0', 'NaN', '999999999999999999999', '17\r\nInjected']) {
    const response = await middleware()('/api/war/fetch-attacks', async () => {
      const safe = permissions.jsonResponse({ ok: false, error: 'Import failed', partial: true, inserted: -1, duplicates: 1.5,
        resume: { from: 1, to: 40 * 86400 }, source: { userId: 999, factionId: 55523 }, apiKey: 'secret-key', stack: 'SQL secret' }, 429);
      // Header constructors themselves reject CRLF; the boundary still rejects other invalid protocol values.
      if (!retry.includes('\r')) safe.headers.set('Retry-After', retry);
      return safe;
    });
    const data = await response.json(); assert.equal(response.headers.get('Retry-After'), null);
    for (const key of ['inserted', 'duplicates', 'resume', 'source', 'apiKey', 'stack']) assert.equal(data[key], undefined);
    assert.equal(data.partial, true); assert.equal(data.ok, false);
  }
});
