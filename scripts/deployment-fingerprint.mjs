import pg from 'pg';
import { createHash } from 'node:crypto';
import { databaseUrl } from './deployment-config.mjs';

// Read-only review aid for a legacy push-created schema; never adopts/stamps it.
const client = new pg.Client({ connectionString: databaseUrl(process.env.MIGRATION_DATABASE_URL, 'MIGRATION_DATABASE_URL'), connectionTimeoutMillis: 5000 });
try {
  await client.connect();
  const columns = (await client.query(`SELECT c.relname AS table_name, a.attname AS column_name,
    format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,
    pg_get_expr(d.adbin, d.adrelid) AS default_value
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid
    LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attname`)).rows;
  const constraints = (await client.query(`SELECT c.relname AS table_name, con.conname AS name, pg_get_constraintdef(con.oid) AS definition
    FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' ORDER BY c.relname, con.conname`)).rows;
  const indexes = (await client.query("SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename, indexname")).rows;
  const catalog = { columns, constraints, indexes };
  console.log(JSON.stringify({ sha256: createHash('sha256').update(JSON.stringify(catalog)).digest('hex'), catalog }, null, 2));
} catch (error) {
  console.error(`Fingerprint failed (${error.code || 'configuration error'})`);
  process.exitCode = 1;
} finally { await client.end(); }
