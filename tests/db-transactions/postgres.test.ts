import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { updatePayoutLocked } from '../../src/lib/payout-store';
import { runDbTransaction } from '../../src/lib/db-transaction';
import { disposablePostgres, eventually } from './disposable-postgres';

const enabled = process.env.DB_TRANSACTION_POSTGRES === '1';
// pg exposes the server PID at runtime; installed @types/pg omits it.
const backendPid = (client: pg.PoolClient) => (client as pg.PoolClient & { processID: number }).processID;

test('disposable Postgres transaction cleanup', { skip: !enabled, timeout: 90000 }, async t => {
  const fixture = await disposablePostgres();
  const pool = new pg.Pool({ connectionString: fixture.url, max: 1, query_timeout: 5000, connectionTimeoutMillis: 2000 });
  // Baseline failures require terminating contaminated idle clients during
  // test cleanup; pg reports that termination through the pool error event.
  pool.on('error', () => {});
  process.env.NODE_ENV = 'development';
  process.env.DATABASE_URL = fixture.url;
  process.env.JWT_SECRET = 'db-transaction-fixture-only-secret-at-least-32-characters';
  const { getPool } = await import('../../src/lib/db');
  const importPool = getPool();
  // Exercise transaction-backed import persistence directly: HTTP compatibility
  // URLs now enqueue jobs, so these lock/cancellation tests must not depend on
  // synchronous request lifetime or session signing.
  const { createImportHandler } = await import('../../src/lib/import-handler');
  const { withDbTransaction } = await import('../../src/lib/db');
  const schema = await import('../../src/lib/schema');
  const importPost = (endpoint: 'attacks'|'revives') => {
    const table = schema[endpoint];
    const handler=createImportHandler({endpoint,mapRow:(row:{id:number})=>row,
      getAuth:async()=>({id:7,factionId:55523}),
      // Upstream admission has its own real cross-process suite. Inject only
      // transport here so pool COMMIT faults target import writes exclusively.
      fetchApi:async url=>globalThis.fetch(url),
      insertBatch:(values,remaining)=>withDbTransaction(remaining,async tx=>tx.insert(table).values(values).onConflictDoNothing().returning({id:table.id})),
    });
    return ({request}:{request:Request})=>handler(request);
  };
  const attacksPost=importPost('attacks'), revivesPost=importPost('revives');
  const payout = { version: 1 } as any;
  const oldFetch = globalThis.fetch;
  try {
    // This mutable fixture exercises transaction faults; legacy rows remain read-only.
    await fixture.admin.query("INSERT INTO reports(name,faction_id,data,snapshot_trust) VALUES ($1,$2,$3,'server-generated')", ['locked', 55523, { keep: true }]);
    await t.test('payout held row lock cannot leave a busy/open transaction in the pool', async () => {
      const holder = await fixture.admin.connect();
      let victimPid = 0;
      const observe = (client: pg.PoolClient) => { victimPid = backendPid(client); };
      pool.on('acquire', observe);
      try {
        await holder.query('BEGIN');
        await holder.query("SELECT * FROM reports WHERE name='locked' FOR UPDATE");
        await assert.rejects(updatePayoutLocked(pool, 'locked', 55523, () => payout));
        // The holder remains locked beyond the old 5s query + 5s rollback
        // timeouts. A reusable victim here is still executing SELECT FOR UPDATE.
        await eventually(async () => (await fixture.admin.query(
          'SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND xact_start IS NOT NULL', [victimPid],
        )).rowCount === 0, 'payout client still owns an open transaction after failure');
        await holder.query('ROLLBACK');
        assert.deepEqual(await updatePayoutLocked(pool, 'locked', 55523, () => payout), payout);
        const next = await pool.connect();
        try {
          assert.equal((await next.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE pid=pg_backend_pid() AND xact_start IS NOT NULL AND state <> 'active'")).rows[0].count, 0);
          await next.query('BEGIN');
          await next.query("SELECT * FROM reports WHERE name='locked' FOR UPDATE NOWAIT");
          await next.query('ROLLBACK');
        } finally { next.release(); }
      } finally {
        pool.off('acquire', observe);
        await holder.query('ROLLBACK'); holder.release();
        await fixture.admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid=$1 AND xact_start IS NOT NULL', [victimPid]);
        await eventually(async () => (await fixture.admin.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND xact_start IS NOT NULL', [victimPid])).rowCount === 0,
          'baseline payout backend cleanup did not finish');
      }
    });

    await t.test('acknowledged payout COMMIT reuses an idle client with transaction-local limits reset', async () => {
      const before = await pool.connect();
      const pid = backendPid(before); before.release();
      await updatePayoutLocked(pool, 'locked', 55523, () => payout);
      const after = await pool.connect();
      try {
        assert.equal(backendPid(after), pid);
        const status = (await fixture.admin.query('SELECT state,xact_start FROM pg_stat_activity WHERE pid=$1', [pid])).rows[0];
        assert.equal(status.state, 'idle'); assert.equal(status.xact_start, null);
        assert.equal((await after.query('SHOW statement_timeout')).rows[0].statement_timeout, '0');
        await after.query('BEGIN');
        await after.query("SELECT * FROM reports WHERE name='locked' FOR UPDATE NOWAIT");
        await after.query('ROLLBACK');
      } finally { after.release(); }
    });

    await t.test('client read timeout plus unacknowledged rollback destroys a still lock-waiting backend', async () => {
      const faultPool = new pg.Pool({ connectionString: fixture.url, max: 1, query_timeout: 5000 });
      const holder = await fixture.admin.connect();
      const checkout = faultPool.connect.bind(faultPool) as () => Promise<pg.PoolClient>;
      let victimPid = 0;
      faultPool.connect = (async () => {
        const client = await checkout(); victimPid = backendPid(client);
        const originalQuery = client.query.bind(client);
        client.query = (async (config: any, values?: any) => {
          const text = typeof config === 'string' ? config : config.text;
          // Force pg's actual client cancellation while server lock remains held,
          // and let queued rollback expire before server timeout can acknowledge it.
          const forced = text.includes('FOR UPDATE') || text.toUpperCase() === 'ROLLBACK';
          return originalQuery(forced ? { ...(typeof config === 'string' ? { text } : config), query_timeout: 25 } : config, values);
        }) as typeof client.query;
        return client;
      }) as typeof faultPool.connect;
      try {
        await holder.query('BEGIN');
        await holder.query("SELECT * FROM reports WHERE name='locked' FOR UPDATE");
        await assert.rejects(updatePayoutLocked(faultPool, 'locked', 55523, () => payout), /Query read timeout/);
        assert.equal(faultPool.totalCount, 0); assert.equal(faultPool.idleCount, 0);
        // A disconnected backend may notice socket closure only when its server
        // lock/statement bound fires. It must disappear within that bound; it
        // must never be available for pool reuse while cleanup is pending.
        await eventually(async () => (await fixture.admin.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1', [victimPid])).rowCount === 0,
          'client read cancellation leaked its still-busy backend past the server limit', 6000);
        assert.equal((await fixture.admin.query('SELECT count(*)::int AS count FROM pg_locks WHERE pid=$1', [victimPid])).rows[0].count, 0);
        await holder.query('ROLLBACK');
        faultPool.connect = checkout as typeof faultPool.connect;
        await updatePayoutLocked(faultPool, 'locked', 55523, () => payout);
      } finally {
        await holder.query('ROLLBACK'); holder.release();
        await faultPool.end();
      }
    });

    await t.test('failed rollback discards the client and retains the original mutation error', async () => {
      const pool = new pg.Pool({ connectionString: fixture.url, max: 1, query_timeout: 5000 });
      pool.on('error', () => {});
      const originalConnect = pool.connect;
      let victimPid = 0;
      const originalError = new Error('mutation failed before commit');
      pool.connect = (async () => {
        const client = await (originalConnect as () => Promise<pg.PoolClient>).call(pool);
        victimPid = backendPid(client);
        const previousQuery = client.query;
        const release = client.release;
        client.release = error => { client.query = previousQuery; release(error); };
        const originalQuery = client.query.bind(client);
        client.query = (async (config: any, values?: any) => {
          const text = typeof config === 'string' ? config : config.text;
          if (text.toUpperCase() === 'ROLLBACK') throw new Error('rollback acknowledgement unavailable');
          return originalQuery(config, values);
        }) as typeof client.query;
        return client;
      }) as typeof pool.connect;
      try {
        await assert.rejects(updatePayoutLocked(pool, 'locked', 55523, () => { throw originalError; }), error => error === originalError);
        await eventually(async () => (await fixture.admin.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1', [victimPid])).rowCount === 0,
          'rollback failure client remained in the pool');
      } finally {
        pool.connect = originalConnect;
        await pool.end();
      }
    });

    await t.test('unacknowledged COMMIT rejects and discards even when the write committed', async () => {
      const pool = new pg.Pool({ connectionString: fixture.url, max: 1, query_timeout: 5000 });
      pool.on('error', () => {});
      const originalConnect = pool.connect;
      let victimPid = 0;
      const lostAck = new Error('commit response lost');
      pool.connect = (async () => {
        const client = await (originalConnect as () => Promise<pg.PoolClient>).call(pool);
        victimPid = backendPid(client);
        const previousQuery = client.query;
        const release = client.release;
        client.release = error => { client.query = previousQuery; release(error); };
        const originalQuery = client.query.bind(client);
        client.query = (async (config: any, values?: any) => {
          const result = await originalQuery(config, values);
          if ((typeof config === 'string' ? config : config.text).toUpperCase() === 'COMMIT') throw lostAck;
          return result;
        }) as typeof client.query;
        return client;
      }) as typeof pool.connect;
      try {
        await assert.rejects(updatePayoutLocked(pool, 'locked', 55523, () => ({ version: 2 } as any)), error => error === lostAck);
        assert.deepEqual((await fixture.admin.query("SELECT data->'payout' AS payout FROM reports WHERE name='locked'")).rows[0].payout, { version: 2 });
        await eventually(async () => (await fixture.admin.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1', [victimPid])).rowCount === 0,
          'unacknowledged commit client was reused');
      } finally {
        pool.connect = originalConnect;
        await pool.end();
      }
    });

    await t.test('remaining import deadline bounds statements above a shorter ambient client timeout', async () => {
      const shortPool = new pg.Pool({ connectionString: fixture.url, max: 1, query_timeout: 25 });
      let victimPid = 0;
      shortPool.on('acquire', client => { victimPid = backendPid(client); });
      const deadline = Date.now() + 500;
      try {
        await assert.rejects(runDbTransaction(shortPool, async client => {
          await client.query('SELECT pg_sleep(0.1)');
          const timeout = Number((await client.query("SELECT current_setting('statement_timeout') AS timeout")).rows[0].timeout.replace('ms', ''));
          assert.ok(timeout > 0 && timeout <= 400, `remaining deadline was not refreshed: ${timeout}`);
          await client.query('SELECT pg_sleep(0.6)');
        }, () => deadline - Date.now()), (error: any) => error.code === '57014');
        await eventually(async () => (await fixture.admin.query('SELECT 1 FROM pg_stat_activity WHERE pid=$1', [victimPid])).rowCount === 0,
          'statement cancellation left a surviving aborted transaction');
        assert.equal(await runDbTransaction(shortPool, async client => (await client.query('SELECT 42 AS value')).rows[0].value), 42);
      } finally { await shortPool.end(); }
    });

    for (const [endpoint, post] of [['attacks', attacksPost], ['revives', revivesPost]] as const) {
      globalThis.fetch = async url => new Response(JSON.stringify(new URL(String(url)).pathname === '/v2/user'
        ? { profile: { id: 7 }, faction: { id: 55523 } }
        : { [endpoint]: [{ id: 101 }, { id: 102 }], _metadata: { links: { next: null } } }));
      const request = () => new Request('https://app.test/import', { method: 'POST',
        headers: { 'X-Torn-ApiKey': 'a'.repeat(32) }, body: JSON.stringify({ from: 1, to: 100 }) });
      await t.test(`${endpoint} conflicting insert cannot return a busy/open transaction to the pool`, async () => {
        const holder = await fixture.admin.connect();
        let victimPid = 0;
        const observe = (client: pg.PoolClient) => { victimPid = backendPid(client); };
        importPool.on('acquire', observe);
        try {
          await holder.query('BEGIN');
          await holder.query(`INSERT INTO ${endpoint}(id) VALUES (101)`);
          const response = await post({ request: request() } as Parameters<typeof post>[0]);
          const body = await response.json();
          assert.equal(response.status, 500); assert.equal(body.inserted, 0); assert.equal(body.failedRows, 2);
          await eventually(async () => (await fixture.admin.query(
            'SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND xact_start IS NOT NULL', [victimPid],
          )).rowCount === 0, `${endpoint} client still owns an open transaction after failure`);
        } finally {
          importPool.off('acquire', observe);
          await holder.query('ROLLBACK'); holder.release();
          // End any legacy contaminated backend so subsequent subtests remain independent.
          await fixture.admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid=$1 AND xact_start IS NOT NULL', [victimPid]);
        }
      });
      await t.test(`${endpoint} counts only committed RETURNING IDs and reuses a clean connection`, async () => {
        await fixture.admin.query(`DELETE FROM ${endpoint}`);
        await fixture.admin.query(`INSERT INTO ${endpoint}(id) VALUES (101)`);
        const response = await post({ request: request() } as Parameters<typeof post>[0]);
        const body = await response.json();
        assert.equal(response.status, 200); assert.equal(body.inserted, 1); assert.equal(body.duplicates, 1);
        assert.deepEqual((await fixture.admin.query(`SELECT id::int AS id FROM ${endpoint} ORDER BY id`)).rows, [{ id: 101 }, { id: 102 }]);
        const repeat = await post({ request: request() } as Parameters<typeof post>[0]);
        const repeated = await repeat.json();
        assert.equal(repeat.status, 200); assert.equal(repeated.inserted, 0); assert.equal(repeated.duplicates, 2);
      });
      await t.test(`${endpoint} lost COMMIT acknowledgement reports no confirmed IDs but replay sees committed duplicates`, async () => {
        await fixture.admin.query(`DELETE FROM ${endpoint}`);
        const originalConnect = importPool.connect;
        const connect = originalConnect.bind(importPool) as () => Promise<pg.PoolClient>;
        importPool.connect = (async () => {
          const client = await connect();
          const previousQuery = client.query;
          const originalQuery = client.query.bind(client);
          const release = client.release;
          client.release = error => { client.query = previousQuery; release(error); };
          client.query = (async (config: any, values?: any) => {
            const result = await originalQuery(config, values);
            if ((typeof config === 'string' ? config : config.text).toUpperCase() === 'COMMIT') throw new Error('commit acknowledgement lost');
            return result;
          }) as typeof client.query;
          return client;
        }) as typeof importPool.connect;
        try {
          const response = await post({ request: request() } as Parameters<typeof post>[0]);
          const body = await response.json();
          assert.equal(response.status, 500); assert.equal(body.inserted, 0); assert.equal(body.failedRows, 2);
          // Failure means unknown commit outcome, not absence of writes.
          assert.equal((await fixture.admin.query(`SELECT count(*)::int AS count FROM ${endpoint}`)).rows[0].count, 2);
        } finally { importPool.connect = originalConnect; }
        const replay = await post({ request: request() } as Parameters<typeof post>[0]);
        const replayBody = await replay.json();
        assert.equal(replay.status, 200); assert.equal(replayBody.inserted, 0); assert.equal(replayBody.duplicates, 2);
      });
    }
  } finally {
    globalThis.fetch = oldFetch;
    try { await Promise.all([pool.end(), importPool.end()]); } finally { await fixture.close(); }
  }
});
