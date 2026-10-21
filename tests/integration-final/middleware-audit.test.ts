import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'synthetic-integration-audit-signing-key-2026';
process.env.SESSION_ENCRYPTION_KEY = randomBytes(32).toString('base64');
const auth = await import('../../src/lib/auth');
const security = await import('../../src/lib/security-events');
const permissions = await import('../../src/lib/permissions');
const { sessionService } = await import('../../src/lib/sessions');
const { signJwt } = await import('../../src/lib/jwt');
const actor = { id: 123, factionId: 55523, name: 'private-name', position: 'Leader' };
const token = await signJwt({ ...actor, sid: '12345678-1234-4234-8234-123456789abc', jti: randomBytes(32).toString('base64url') });
function middleware(base: string, record: typeof security.recordSecurityEvent) {
  const source = readFileSync(new URL('../../src/middleware.ts', import.meta.url), 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base)).replaceAll('import.meta.env.DEV', 'false');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} as any }; const require = createRequire(new URL('../../src/middleware.ts', import.meta.url));
  vm.runInNewContext(compiled, { module, exports: module.exports, Response, console, require(id: string) {
    if (id === 'astro:middleware') return require('astro/middleware');
    if (id === './lib/auth') return auth;
    if (id === './lib/security-events') return { ...security, recordSecurityEvent: record };
    if (id === './lib/permissions') return permissions;
    return require(id);
  } });
  return module.exports.onRequest;
}
for (const base of ['/', '/palanaeum/']) {
  test(`composed middleware, JWT, auth UUID and real recorder cover all denied boundaries under ${base}`, async () => {
    const prefix = base.replace(/\/$/, ''); const lines: string[] = []; let alerts = 0;
    const record = security.createConfiguredSecurityRecorder({ SECURITY_ALERT_WEBHOOK_URL: 'https://fixture.test/receiver', SECURITY_ALERT_DENIAL_THRESHOLD: '3', SECURITY_ALERT_COOLDOWN_MS: '60000' },
      { stderr: line => lines.push(line), fetch: async () => { alerts++; return new Response(null, { status: 204 }); } });
    const run = middleware(base, record);
    for (const mode of ['anonymous', 'invalid', 'revoked', 'refresh-denied', 'lookup-error']) {
      for (const path of ['/api/admin/users', '/api/war/clear', '/private-page']) {
        const start = lines.length; let nextCalls = 0;
        const resolved = mock.method(sessionService, 'resolve', async (_sid: string, _jti: string, _fresh?: boolean, requestId?: string) => {
          if (mode === 'lookup-error') throw new Error('private SQL credential');
          if (mode === 'refresh-denied') await record({ event: 'auth', action: 'refresh', outcome: 'denied', actorId: actor.id, factionId: actor.factionId, requestId });
          return null;
        });
        const url = new URL(`https://fixture.test${prefix}${path}?private-query=private-key`);
        const request = new Request(url, { method: 'POST', headers: { Cookie: mode === 'anonymous' ? '' : `rosharan_jwt=${mode === 'invalid' ? 'bad-token' : token}` }, body: 'private-body' });
        const response = await run({ url, request, redirect: (location: string, status: number) => new Response(null, { status, headers: { Location: location } }) }, async () => { nextCalls++; return new Response('bad'); });
        resolved.mock.restore();
        assert.equal(nextCalls, 0); assert.equal(request.bodyUsed, false);
        assert.equal(response.status, mode === 'lookup-error' ? 500 : path.startsWith('/api/') ? 401 : 302);
        const events = lines.slice(start).map(line => JSON.parse(line)).filter(event => event.event !== 'security_diagnostic');
        const access = events.find(event => event.action === 'access'); assert.ok(access, `${mode} access event`);
        assert.equal(access.outcome, mode === 'lookup-error' ? 'failure' : 'denied');
        for (const event of events) assert.equal(event.requestId, response.headers.get('X-Request-Id'));
        assert.equal(response.headers.get('X-Request-Id'), auth.authRequestId(request));
        assert.equal(events.filter(event => event.event === 'permission').length, path === '/api/admin/users' ? 1 : 0);
        assert.equal(events.filter(event => event.event === 'purge').length, path === '/api/war/clear' ? 1 : 0);
        assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
        assert.doesNotMatch(JSON.stringify(events), /private-|credential|bad-token|rosharan_jwt/);
      }
    }
    assert.equal(alerts, 1, 'denied middleware attempts reach bounded actual alert adapter');
    const start = lines.length; const resolved = mock.method(sessionService, 'resolve', async () => ({ id: 'session', auth: actor, key: 'private-key' }));
    const url = new URL(`https://fixture.test${prefix}/api/admin/users`); const request = new Request(url, { headers: { Cookie: `rosharan_jwt=${token}` } });
    const response = await run({ url, request }, async () => permissions.jsonResponse({ ok: true })); resolved.mock.restore();
    assert.equal(response.status, 200); assert.equal(lines.length, start, 'handled successes are not double logged');
  });
}
