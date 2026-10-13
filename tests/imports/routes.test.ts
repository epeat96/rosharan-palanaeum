import { test } from 'node:test';
import assert from 'node:assert/strict';

// Pool creation is lazy with respect to connections; inserts are replaced below before handlers run.
process.env.NODE_ENV = 'development';
process.env.DATABASE_URL = 'postgres://fixture:fixture@127.0.0.1:1/disposable';
process.env.JWT_SECRET = 'imports-route-fixture-secret-for-tests-only';
const { getPool, db } = await import('../../src/lib/db');
const { signJwt } = await import('../../src/lib/jwt');
const { POST: attacksPost } = await import('../../src/pages/api/war/fetch-attacks');
const { POST: revivesPost } = await import('../../src/pages/api/war/fetch-revives');
const auth = { id: 7, name: 'Fixture', factionId: 55523, position: 'Member' };
const token = await signJwt(auth);
let fixtureKey = 'dummy-mismatch-key';
const request = (cookie = `rosharan_jwt=${token}`) => new Request('https://app.test/import', { method: 'POST', headers: { 'X-Torn-ApiKey': fixtureKey, cookie }, body: JSON.stringify({ from: 1, to: 100 }) });
const result = (data: unknown) => new Response(JSON.stringify(data));

for (const [endpoint, post] of [['attacks', attacksPost], ['revives', revivesPost]] as const) {
  test(`${endpoint} route binds real verified JWT to supplied key before inserting`, async () => {
    fixtureKey = `dummy-${endpoint}-mismatch-key`;
    const pool = getPool(); const originalConnect = pool.connect;
    const originalFetch = globalThis.fetch, originalInsert = db.insert, originalTransaction = db.transaction;
    let writes = 0;
    db.insert = (() => { writes++; throw new Error('must not write'); }) as typeof db.insert;
    pool.connect = (async () => { assert.fail('Mismatched credential must not acquire a write connection'); }) as typeof pool.connect;
    db.transaction = (async (callback: (tx: unknown) => Promise<unknown>) => callback({ execute: async () => {}, insert: db.insert })) as typeof db.transaction;
    globalThis.fetch = async () => result({ profile: { id: 8 }, faction: { id: 55523 } });
    try {
      const res = await post({ request: request() } as Parameters<typeof post>[0]);
      assert.equal(res.status, 403); assert.equal(writes, 0);
      const unauth = await post({ request: request('rosharan_jwt=forged') } as Parameters<typeof post>[0]);
      assert.equal(unauth.status, 403); assert.equal(writes, 0);
    } finally { pool.connect = originalConnect; globalThis.fetch = originalFetch; db.insert = originalInsert; db.transaction = originalTransaction; }
  });

  test(`${endpoint} route reports RETURNING IDs and duplicates from persisted rows`, async () => {
    const pool = getPool(); const originalConnect = pool.connect;
    const originalFetch = globalThis.fetch, originalInsert = db.insert, originalTransaction = db.transaction;
    fixtureKey = `dummy-${endpoint}-owner-seven`;
    const stored = new Set<number>();
    pool.connect = (async () => ({ on() {}, off() {}, release() {},
      query: async (config: string | { text: string; values?: unknown[] }, supplied?: unknown[]) => {
        const text = typeof config === 'string' ? config : config.text;
        const values = supplied ?? (typeof config === 'string' ? [] : config.values ?? []);
        if (text.startsWith('insert')) {
          // The first column of each actual Drizzle VALUES tuple is its event ID.
          const ids = [...text.matchAll(/\(\$(\d+),/g)].map(match => Number(values[Number(match[1]) - 1]));
          assert.deepEqual(ids, [101, 102]);
          const fresh = ids.filter(id => !stored.has(id)); fresh.forEach(id => stored.add(id));
          return { rows: fresh.map(id => [id]), rowCount: fresh.length, command: 'INSERT' };
        }
        return { rows: [], rowCount: 0, command: text.toUpperCase() };
      },
    })) as unknown as typeof pool.connect;
    db.insert = (() => ({ values: (values: { id: number }[]) => ({ onConflictDoNothing: () => ({ returning: () => {
      const inserted = values.filter(row => !stored.has(row.id));
      for (const row of inserted) stored.add(row.id);
      return Promise.resolve(inserted.map(row => ({ id: row.id })));
    } }) }) })) as unknown as typeof db.insert;
    db.transaction = (async (callback: (tx: unknown) => Promise<unknown>) => callback({ execute: async () => {}, insert: db.insert })) as typeof db.transaction;
    globalThis.fetch = async input => {
      const url = new URL(String(input));
      if (url.pathname === '/v2/user') return result({ profile: { id: 7 }, faction: { id: 55523 } });
      assert.equal(url.pathname, `/v2/faction/${endpoint}`);
      return result({ [endpoint]: [{ id: 101 }, { id: 102 }], _metadata: { links: { next: null } } });
    };
    try {
      const first = await (await post({ request: request() } as Parameters<typeof post>[0])).json();
      const second = await (await post({ request: request() } as Parameters<typeof post>[0])).json();
      assert.equal(first.inserted, 2); assert.equal(first.duplicates, 0);
      assert.equal(second.inserted, 0); assert.equal(second.duplicates, 2); assert.equal(stored.size, 2);
    } finally { pool.connect = originalConnect; globalThis.fetch = originalFetch; db.insert = originalInsert; db.transaction = originalTransaction; }
  });
}
