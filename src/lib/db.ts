import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import { databaseUrl } from '../../scripts/deployment-config.mjs';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const production = process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true
      || !(process.env.NODE_ENV === 'development' || import.meta.env?.DEV === true);
    const connectionString = databaseUrl(process.env.DATABASE_URL, 'DATABASE_URL', production);
    pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, query_timeout: 5000 });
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


