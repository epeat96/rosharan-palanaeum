import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

test('API base normalization sends cookie-only calls without persisted credentials', async () => {
  for (const base of ['/', '', '/rosharan-palanaeum', '/rosharan-palanaeum/', '/rosharan-palanaeum//']) {
    const requests: any[] = [];
    const source = readFileSync(new URL('../../src/lib/api-client.ts', import.meta.url), 'utf8')
      .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base));
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const module = { exports: {} as any };
    const localRequire = createRequire(new URL('../../src/lib/api-client.ts', import.meta.url));
    const response = { ok: true };
    vm.runInNewContext(compiled, { module, exports: module.exports, require: localRequire, Headers,
      window: {}, localStorage: { getItem: (key: string) => key === 'rosharan_torn_api_key' ? 'dummy-key' : '123' },
      fetch: async (...args: any[]) => { requests.push(args); return response; },
    });
    const actual = await module.exports.apiFetch('/api/war/report?from=1&to=2', { method: 'POST', body: '{}', headers: new Headers({'X-Torn-ApiKey':'injected-key','X-Faction-Id':'999','X-Trace':'fixture'}) });
    assert.equal(actual, response);
    assert.equal(requests[0][0], `${base.includes('rosharan') ? '/rosharan-palanaeum' : ''}/api/war/report?from=1&to=2`);
    assert.equal(requests[0][1].credentials, 'same-origin');
    assert.equal(requests[0][1].headers.get('X-Torn-ApiKey'), null);
    assert.equal(requests[0][1].headers.get('X-Faction-Id'), null);
    assert.equal(requests[0][1].headers.get('Content-Type'), 'application/json');
    assert.equal(requests[0][1].headers.get('X-Trace'), 'fixture');
  }
});
