import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'local-role-middleware-test-signing-secret';
const auth = await import('../../src/lib/auth');
const devRole = await import('../../src/lib/dev-role');
const { unitSessionToken } = await import('../helpers/session-fixture');
function middleware(base: string) {
  let authCalls = 0;
  const source = readFileSync(new URL('../../src/middleware.ts', import.meta.url), 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base)).replaceAll('import.meta.env.DEV', 'false');
  const module = { exports: {} as any };
  const require = createRequire(new URL('../../src/middleware.ts', import.meta.url));
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    module, exports: module.exports, Response, console, require(id: string) {
      if (id === 'astro:middleware') return require('astro/middleware');
      if (id === './lib/auth') return { ...auth, getUserAuth: async (request: Request) => { authCalls++; return auth.getUserAuth(request); } };
      if (id === './lib/dev-role') return devRole;
      return require(id);
    },
  });
  return { authCalls: () => authCalls, run: async (request: Request) => {
    return module.exports.onRequest({ request, url: new URL(request.url),
      redirect: (location: string, status: number) => new Response(null, { status, headers: { Location: location } }),
    }, async () => new Response('local dev route')) as Promise<Response>;
  } };
}

test('middleware hides dev routes before authentication or database resolution outside local development', async () => {
  for (const base of ['/', '/archive/']) {
    for (const [mode, host] of [['development', 'example.test'], ['production', 'localhost:4321']] as const) {
      process.env.NODE_ENV = mode;
      try {
        for (const path of ['/dev/roles', '/api/dev/role', '/dev/roles/', '/api/dev/role/']) {
          const app = middleware(base);
          const response = await app.run(new Request(`http://${host}${base.replace(/\/$/, '')}${path}`));
          assert.equal(response.status, 404);
          assert.equal(app.authCalls(), 0);
          assert.equal(response.headers.get('Location'), null);
          assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
        }
      } finally { process.env.NODE_ENV = 'development'; }
    }
  }
});

test('local dev tools still require real auth and remain accessible as Member under root and subpath', async () => {
  const jwt = await unitSessionToken({ id: 321, name: 'Member', factionId: 55523, position: 'Recruit' });
  for (const base of ['/', '/archive/']) {
    for (const path of ['/dev/roles', '/api/dev/role']) {
      const url = `http://localhost:4321${base.replace(/\/$/, '')}${path}`;
      assert.equal((await middleware(base).run(new Request(url))).status, path.startsWith('/api/') ? 401 : 302);
      const response = await middleware(base).run(new Request(url, { headers: { Cookie: `rosharan_jwt=${jwt}; rosharan_dev_role=Member` } }));
      assert.equal(response.status, 200);
      assert.equal(await response.text(), 'local dev route');
    }
  }
});
