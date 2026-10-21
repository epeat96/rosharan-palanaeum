import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import * as permissions from '../../src/lib/permissions';

// Real production middleware and redirect/CSP helpers. Only identity resolution is a synthetic seam.
function middleware(base = '/', signed = false, failAuth = false) {
  let authCalls = 0;
  const source = readFileSync(new URL('../../src/middleware.ts', import.meta.url), 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base)).replaceAll('import.meta.env.DEV', 'false');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} as any };
  const require = createRequire(new URL('../../src/middleware.ts', import.meta.url));
  vm.runInNewContext(compiled, { module, exports: module.exports, Response, console, require(id: string) {
    if (id === 'astro:middleware') return require('astro/middleware');
    if (id === './lib/auth') return { authRequestId: () => '12345678-1234-4234-8234-123456789abc', getUserAuth: async () => { authCalls++; if (failAuth) throw new Error('SQL password private authentication internals'); return signed ? { id: 714, factionId: 55523 } : null; } };
    if (id === './lib/permissions') return permissions;
    return require(id);
  } });
  return { authCalls: () => authCalls, run: async (path: string, next = async () => new Response('should not render')) => {
    const url = new URL(`https://fixture.test${path}`);
    return module.exports.onRequest({ url, request: new Request(url),
      redirect: (location: string, status: number) => new Response(null, { status, headers: { Location: location } }),
    }, next) as Promise<Response>;
  } };
}

for (const base of ['/', '/palanaeum', '/palanaeum/']) {
  const prefix = base.replace(/\/+$/, '');
  test(`preserves deep path/query on anonymous reauth and private no-store under ${base}`, async () => {
    const response = await middleware(base).run(`${prefix}/guides/stormlight?tab=training&sort=newest`, async () => assert.fail('No private load before auth'));
    const location = new URL(response.headers.get('Location')!, 'https://fixture.test');
    assert.equal(location.pathname, `${prefix}/login`);
    assert.equal(location.searchParams.get('returnTo'), `${prefix}/guides/stormlight?tab=training&sort=newest`);
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.match(response.headers.get('Vary')!, /Cookie/);
  });
  test(`hostile return paths and base prefix lookalikes do not escape ${base}`, async () => {
    for (const suffix of ['/guides/%252f%252fevil.test', '/guides/%5cevil', '/guides/%00', '/guides/%ZZ']) {
      const response = await middleware(base).run(prefix + suffix);
      const location = new URL(response.headers.get('Location')!, 'https://fixture.test');
      assert.equal(location.searchParams.get('returnTo'), `${prefix}/`);
      assert.equal(location.origin, 'https://fixture.test');
    }
    if (prefix) {
      const app = middleware(base); const response = await app.run(`${prefix}X/guides`);
      assert.equal(response.status, 404); assert.equal(app.authCalls(), 0);
    }
  });
  test(`anonymous login/report routing precedes auth and gets CSP under ${base}`, async () => {
    for (const path of ['/login', '/api/csp-report']) {
      const app = middleware(base); let loaded = false;
      const response = await app.run(prefix + path, async () => { loaded = true; return new Response(null, { status: 204 }); });
      assert.equal(loaded, true); assert.equal(app.authCalls(), 0); assert.equal(response.status, 204);
      assert.match(response.headers.get('Content-Security-Policy')!, /object-src 'none'/);
    }
  });
}

test('private API redaction, correlation, retry and confirmed import recovery survive CSP changes', async () => {
  for (const status of [400, 429, 499, 500, 502, 504]) {
    const response = await middleware('/', true).run('/api/war/fetch-attacks', async () => {
      const result = permissions.jsonResponse({ ok: false, error: 'Safe failure', partial: true, inserted: 2,
        pages: 1, duplicates: 1, failedRows: 0, range: { from: 1, to: 100 }, resume: { from: 10, to: 100 },
        source: { userId: 714, factionId: 55523 }, apiKey: 'must-not-escape' }, status, 'fixture-correlation');
      result.headers.set('Retry-After', '17'); return result;
    });
    const data = await response.json();
    assert.equal(response.status, status); assert.equal(data.requestId, 'fixture-correlation');
    assert.equal(data.inserted, 2); assert.equal(data.resume.from, 10); assert.equal(data.source.userId, 714);
    assert.equal(data.apiKey, undefined); assert.equal(response.headers.get('Retry-After'), '17');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  const unmarked = await middleware('/', true).run('/api/private', async () => Response.json({ error: 'SQL password secret' }, { status: 500 }));
  assert.equal((await unmarked.json()).error, 'Unable to complete request');
});

for (const base of ['/', '/palanaeum', '/palanaeum/']) {
  test(`authentication repository failures remain correlated, private and fail closed under ${base}`, async () => {
    const prefix = base.replace(/\/+$/, '');
    for (const path of ['/api/users/me', '/war']) {
      const response = await middleware(base, false, true).run(prefix + path, async () => assert.fail('No private load after auth failure'));
      assert.equal(response.status, 500);
      const body = await response.text();
      assert.doesNotMatch(body, /SQL|password|internals/);
      const requestId = response.headers.get('X-Request-Id'); assert.ok(requestId);
      if (path.startsWith('/api/')) assert.equal(JSON.parse(body).requestId, requestId);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.match(response.headers.get('Vary')!, /Cookie/);
      assert.match(response.headers.get('Content-Security-Policy')!, /object-src 'none'/);
    }
  });
}
