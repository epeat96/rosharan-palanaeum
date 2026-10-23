// Focused handler/middleware integration. Actual listening production HTTP is
// owned by tests/integration-final/product-browser.test.ts; no second server harness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { legacyRouteFixture } from '../helpers/legacy-route-fixture';

const enabled = process.env.RUN_HTTP_CONTRACTS_POSTGRES === '1';
test('current middleware and HTTP handlers preserve private gates, roles, faction scope and invalid bodies with DB sessions', {
  skip: enabled ? false : 'Set RUN_HTTP_CONTRACTS_POSTGRES=1 for a fresh Docker/Postgres fixture; actual browser HTTP: npm run test:smoke', timeout: 60000,
}, async t => {
  const fixture = await legacyRouteFixture(t);
  try {
    const baselineReports=Number((await fixture.admin.query('SELECT count(*) FROM reports')).rows[0].count);
    const auth = await import('../../src/lib/auth');
    const permissions = await import('../../src/lib/permissions');
    const report = await import('../../src/pages/api/war/report');
    const times = await import('../../src/pages/api/war/get-war-times');
    const reports = await import('../../src/pages/api/war/reports/index');
    const payouts = await import('../../src/pages/api/war/payouts');
    const me = await import('../../src/pages/api/users/me');
    const retired = await import('../../src/pages/api/war/init-db');
    const imports = await import('../../src/pages/api/war/fetch-attacks');
    const actor = { id: 714, name: 'Fixture', factionId: 55523, position: 'Leader' };
    const leader = await fixture.session(actor);
    const member = await fixture.session({ ...actor, position: 'Member' });
    const outsider = await fixture.session({ ...actor, id: 715 });
    // Corrupt/out-of-family authority must invalidate a correctly signed token,
    // rather than teaching production to accept an actor-only JWT.
    await fixture.admin.query("UPDATE sessions SET authority=jsonb_set(authority,'{factionId}','999') WHERE id=$1", [outsider.id]);
    const require = createRequire(new URL('../../src/middleware.ts', import.meta.url));
    const privateResponse = (response: Response) => {
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.match(response.headers.get('Vary') ?? '', /Cookie/);
    };
    for (const base of ['', '/palanaeum']) {
      // Same compile-time BASE_URL substitution used by current middleware CI tests.
      const source = readFileSync(new URL('../../src/middleware.ts', import.meta.url), 'utf8')
        .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base || '/')).replaceAll('import.meta.env.DEV', 'false');
      const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
      const module = { exports: {} as any };
      vm.runInNewContext(compiled, { module, exports: module.exports, Response, console, require(id: string) {
        if (id === 'astro:middleware') return require('astro/middleware');
        if (id === './lib/auth') return auth;
        if (id === './lib/permissions') return permissions;
        return require(id);
      } });
      const request = async (path: string, handler: any, token?: string, body?: unknown) => {
        const url = new URL(`https://fixture.test${base}${path}`);
        const request = new Request(url, { method: body === undefined ? 'GET' : 'POST', headers: {
          'Content-Type': 'application/json', ...(token ? { Cookie: `rosharan_jwt=${token}` } : {}),
        }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        return module.exports.onRequest({ url, request,
          redirect: (location: string, status: number) => new Response(null, { status, headers: { Location: location } }),
        }, () => handler({ request })) as Promise<Response>;
      };
      // Exercise the actual public middleware boundary; rendering/static
      // transport is covered by the existing production browser harness.
      for (const path of ['/login', '/favicon.svg']) {
        const response = await request(path, () => new Response('public route reached'));
        assert.equal(response.status, 200); assert.equal(await response.text(), 'public route reached');
        if (path === '/login') privateResponse(response);
      }
      for (const path of ['/', '/war', '/admin', '/guides/new']) {
        const response = await request(path, () => assert.fail('Anonymous page must not render'));
        privateResponse(response); assert.equal(response.status, 302);
        const location = new URL(response.headers.get('Location')!, 'https://fixture.test');
        assert.equal(location.pathname, `${base}/login`);
        assert.equal(location.searchParams.get('returnTo'), `${base}${path}`);
      }
      for (const token of [undefined, outsider.token]) {
        for (const [path, handler] of [
          ['/api/war/report?from=1&to=2', report.GET], ['/api/war/get-war-times?warId=42', times.GET],
          ['/api/war/reports', reports.GET], ['/api/users/me', me.GET],
        ] as const) {
          const response = await request(path, handler, token); privateResponse(response); assert.equal(response.status, 401);
          assert.equal((await response.json()).requestId, response.headers.get('X-Request-Id'));
        }
      }
      for (const [path, handler] of [['/api/war/reports', reports.POST], ['/api/war/payouts', payouts.POST]] as const) {
        const response = await request(path, handler, member.token, { name: 'must-not-write', data: {} });
        privateResponse(response); assert.equal(response.status, 403);
      }
      for (const token of [member.token, leader.token]) {
        const response = await request('/api/war/init-db', retired.ALL, token, {});
        privateResponse(response); assert.equal(response.status, 410);
        const profile = await request('/api/users/me', me.GET, token);
        privateResponse(profile); assert.equal(profile.status, 200);
        assert.equal((await profile.json()).position, token === member.token ? 'Member' : 'Leader');
      }
      const invalid = await request('/api/war/report?from=3&to=2', report.GET, member.token);
      privateResponse(invalid); assert.equal(invalid.status, 400);
      assert.equal((await invalid.json()).requestId, invalid.headers.get('X-Request-Id'));
      // The compatibility import URL now enqueues durable jobs. Old raw-key
      // headers/counters are obsolete; typed invalid input must still fail closed.
      const rejected = await request('/api/war/fetch-attacks', imports.POST, member.token, { from: 3, to: 2 });
      privateResponse(rejected); assert.equal(rejected.status, 400);
      const error = await rejected.json(); assert.equal(error.ok, false);
      assert.equal(error.requestId, rejected.headers.get('X-Request-Id'));
    }
    assert.equal(Number((await fixture.admin.query('SELECT count(*) FROM reports')).rows[0].count), baselineReports);
    assert.equal(Number((await fixture.admin.query('SELECT count(*) FROM import_jobs')).rows[0].count), 0);
    assert.ok((await fixture.admin.query('SELECT revoked_at FROM sessions WHERE id=$1', [outsider.id])).rows[0].revoked_at);
  } finally { await fixture.close(); }
});
