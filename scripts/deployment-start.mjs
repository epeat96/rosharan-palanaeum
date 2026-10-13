import { runtimeConfig } from './deployment-config.mjs';
import pg from 'pg';
import { assertRuntimeRole } from './deployment-db-role.mjs';

try {
  const { connectionString } = runtimeConfig();
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000, query_timeout: 5000 });
  try { await client.connect(); await assertRuntimeRole(client); }
  finally { await client.end(); }
} catch (error) {
  console.error(`Deployment startup rejected: ${error.code ? `database ${error.code}` : error.message}`);
  process.exit(1);
}
// Import only after validation; the adapter starts listening during module loading.
await import('../dist/server/entry.mjs');
