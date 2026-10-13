import pg from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import { databaseUrl } from '../../scripts/deployment-config.mjs';
import { runDbTransaction, DB_STATEMENT_TIMEOUT_MS, DB_LOCK_TIMEOUT_MS, DB_NETWORK_GRACE_MS, DB_IDLE_TRANSACTION_TIMEOUT_MS } from './db-transaction';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const production = process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true
      || !(process.env.NODE_ENV === 'development' || import.meta.env?.DEV === true);
    const connectionString = databaseUrl(process.env.DATABASE_URL, 'DATABASE_URL', production);
    pool = new Pool({ connectionString, connectionTimeoutMillis: 5000,
      statement_timeout: DB_STATEMENT_TIMEOUT_MS, lock_timeout: DB_LOCK_TIMEOUT_MS,
      idle_in_transaction_session_timeout: DB_IDLE_TRANSACTION_TIMEOUT_MS,
      query_timeout: DB_STATEMENT_TIMEOUT_MS + DB_NETWORK_GRACE_MS });
    // Postgres restarts can emit errors on idle clients. Without a listener the
    // EventEmitter error terminates Node before the readiness route can return 503.
    pool.on('error', (error) => {
      console.error('Database pool connection unavailable', 'code' in error ? error.code : 'connection error');
    });
  }
  return pool;
}

// Export the drizzle instance
export const db = drizzle(getPool(), { schema });

// Drizzle uses only query() on this promise-query adapter. No Drizzle pool
// transaction owns/releases the client; runDbTransaction controls cleanup.
export function withDbTransaction<Value>(
  remainingTime: () => number,
  work: (transaction: NodePgDatabase<typeof schema>) => Promise<Value>,
): Promise<Value> {
  return runDbTransaction(getPool(), client => work(drizzle(client as pg.PoolClient, { schema })), remainingTime);
}


