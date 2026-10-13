import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'imports-transaction-fixture-secret-for-tests-only';
const { getPool } = await import('../../src/lib/db');
const { signJwt } = await import('../../src/lib/jwt');
const { POST: attacksPost } = await import('../../src/pages/api/war/fetch-attacks');
const { POST: revivesPost } = await import('../../src/pages/api/war/fetch-revives');
const token = await signJwt({ id: 7, name: 'Fixture', factionId: 55523, position: 'Member' });

for (const [endpoint, post] of [['attacks', attacksPost], ['revives', revivesPost]] as const) {
  for (const cancel of [false, true]) {
    test(`${endpoint} ${cancel ? 'statement cancellation rolls back before reporting failure' : 'batch configures a transaction-local timeout and commits RETURNING IDs'}`, async () => {
      const pool = getPool(); const originalConnect = pool.connect, originalQuery = pool.query, originalFetch = globalThis.fetch;
      const statements: { text: string; values: unknown[] }[] = []; let released = false;
      const query = async (config: string | { text: string; values?: unknown[] }, values?: unknown[]) => {
        const text = typeof config === 'string' ? config : config.text;
        statements.push({ text, values: values ?? (typeof config === 'string' ? [] : config.values ?? []) });
        if (text.startsWith('insert')) {
          if (cancel) throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
          return { rows: [[101]], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      };
      pool.connect = (async () => ({ query, release: () => { released = true; } })) as unknown as typeof pool.connect;
      pool.query = query as unknown as typeof pool.query;
      globalThis.fetch = async url => new Response(JSON.stringify(new URL(String(url)).pathname === '/v2/user'
        ? { profile: { id: 7 }, faction: { id: 55523 } }
        : { [endpoint]: [{ id: 101 }], _metadata: { links: { next: null } } }));
      try {
        const request = new Request('https://app.test/import', { method: 'POST', headers: { 'X-Torn-ApiKey': 'dummy-key', cookie: `rosharan_jwt=${token}` }, body: JSON.stringify({ from: 1, to: 100 }) });
        const res = await post({ request } as Parameters<typeof post>[0]); const data = await res.json();
        assert.equal(statements[0].text, 'begin');
        assert.match(statements[1].text, /set_config\('statement_timeout', \$1, true\)/);
        assert.ok(Number(statements[1].values[0]) > 0 && Number(statements[1].values[0]) <= 120000);
        assert.match(statements[2].text, /on conflict do nothing returning "id"/);
        assert.equal(statements[3].text, cancel ? 'rollback' : 'commit');
        assert.equal(released, true);
        assert.equal(res.status, cancel ? 500 : 200); assert.equal(data.ok, !cancel); assert.equal(data.inserted, cancel ? 0 : 1);
        if (cancel) { assert.equal(data.failedRows, 1); assert.deepEqual(data.resume, { from: 1, to: 100 }); }
      } finally { pool.connect = originalConnect; pool.query = originalQuery; globalThis.fetch = originalFetch; }
    });
  }
}
