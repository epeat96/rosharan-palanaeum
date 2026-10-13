import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.NODE_ENV = 'development';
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
      const statements: { text: string; values: unknown[]; queryTimeout?: number }[] = []; let released = false; let releaseError: unknown;
      const query = async (config: string | { text: string; values?: unknown[]; query_timeout?: number }, values?: unknown[]) => {
        const text = typeof config === 'string' ? config : config.text;
        statements.push({ text, values: values ?? (typeof config === 'string' ? [] : config.values ?? []), queryTimeout: typeof config === 'string' ? undefined : config.query_timeout });
        if (text.startsWith('insert')) {
          if (cancel) throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
          return { rows: [[101]], rowCount: 1 };
        }
        return { rows: [], rowCount: 0, command: text.toUpperCase() };
      };
      pool.connect = (async () => ({ query, on() {}, off() {}, release: (error?: unknown) => { released = true; releaseError = error; } })) as unknown as typeof pool.connect;
      pool.query = query as unknown as typeof pool.query;
      globalThis.fetch = async url => new Response(JSON.stringify(new URL(String(url)).pathname === '/v2/user'
        ? { profile: { id: 7 }, faction: { id: 55523 } }
        : { [endpoint]: [{ id: 101 }], _metadata: { links: { next: null } } }));
      try {
        const request = new Request('https://app.test/import', { method: 'POST', headers: { 'X-Torn-ApiKey': 'dummy-key', cookie: `rosharan_jwt=${token}` }, body: JSON.stringify({ from: 1, to: 100 }) });
        const res = await post({ request } as Parameters<typeof post>[0]); const data = await res.json();
        assert.equal(statements[0].text.toUpperCase(), 'BEGIN');
        const setup = statements.filter(statement => statement.text.includes("set_config('statement_timeout'"));
        assert.ok(setup.length >= 1, 'Every transaction configures a real server statement timeout');
        for (const statement of setup) {
          assert.match(statement.text, /set_config\('statement_timeout', \$1, true\)/);
          assert.ok(Number(statement.values[0]) > 0 && Number(statement.values[0]) <= 120000);
          if (statement.text.includes('lock_timeout')) {
            assert.ok(Number(statement.values[0]) <= 5000);
            assert.ok(Number(statement.queryTimeout) > 0 && Number(statement.queryTimeout) <= 10000);
            assert.ok(Number(statement.values[1]) > 0 && Number(statement.values[1]) <= 4000);
            assert.equal(Number(statement.values[2]), 10000);
          }
        }
        const inserted = statements.find(statement => statement.text.startsWith('insert'));
        assert.ok(inserted); assert.match(inserted.text, /on conflict do nothing returning "id"/);
        assert.equal(statements.at(-1)!.text.toUpperCase(), cancel ? 'ROLLBACK' : 'COMMIT');
        assert.equal(released, true);
        if (statements[0].queryTimeout !== undefined) assert.equal(releaseError, cancel ? true : undefined);
        assert.equal(res.status, cancel ? 500 : 200); assert.equal(data.ok, !cancel); assert.equal(data.inserted, cancel ? 0 : 1);
        if (cancel) { assert.equal(data.failedRows, 1); assert.deepEqual(data.resume, { from: 1, to: 100 }); }
      } finally { pool.connect = originalConnect; pool.query = originalQuery; globalThis.fetch = originalFetch; }
    });
  }
}
