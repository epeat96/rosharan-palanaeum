import pg from 'pg';
import { openSync, closeSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databaseUrl } from './deployment-config.mjs';
import { runPgTool } from './deployment-pg-tools.mjs';

export async function restoreDatabase(archive, connectionString, confirmedDatabase) {
  const url = new URL(databaseUrl(connectionString, 'RESTORE_DATABASE_URL', true));
  const database = decodeURIComponent(url.pathname.slice(1));
  if (confirmedDatabase !== database) throw new Error('Explicit --confirm-empty-target=<database> is required; restore only into a new isolated database');
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const { rows } = await client.query("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f') LIMIT 1");
    if (rows.length) throw new Error('Restore target is not empty; refusing to overwrite existing data');
  } finally { await client.end(); }
  const fd = openSync(archive, 'r');
  try {
    await runPgTool('pg_restore', ['--dbname', database, '--no-owner', '--no-acl', '--no-password', '--exit-on-error', '--single-transaction'], connectionString, [fd, 'ignore', 'ignore']);
  } finally { closeSync(fd); }
  console.log('Archive restored into the confirmed empty target; reapply runtime grants and verify application data before switching traffic.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const confirmation = process.argv.find((arg) => arg.startsWith('--confirm-empty-target='))?.split('=').slice(1).join('=');
    await restoreDatabase(process.argv[2], process.env.RESTORE_DATABASE_URL, confirmation);
  } catch (error) {
    console.error(error.code ? `Restore failed (PostgreSQL ${error.code})` : error.message);
    process.exitCode = 1;
  }
}
