import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { databaseUrl, requireSecret } from './deployment-config.mjs';
import { readMigrationFiles } from 'drizzle-orm/migrator';

export async function migrateDatabase(env = process.env, migrationsFolder = './drizzle') {
  const migrationUrl = databaseUrl(env.MIGRATION_DATABASE_URL, 'MIGRATION_DATABASE_URL', true);
  const runtimeUrl = databaseUrl(env.DATABASE_URL, 'DATABASE_URL', true);
  const migration = new URL(migrationUrl);
  const runtime = new URL(runtimeUrl);
  const ownerPassword = requireSecret(env.POSTGRES_PASSWORD, 'POSTGRES_PASSWORD', 16);
  const runtimePassword = requireSecret(env.POSTGRES_RUNTIME_PASSWORD, 'POSTGRES_RUNTIME_PASSWORD', 16);
  if (ownerPassword === runtimePassword || ownerPassword !== decodeURIComponent(migration.password) || runtimePassword !== decodeURIComponent(runtime.password)) {
    throw new Error('Distinct raw Postgres passwords must match their separately URI-encoded database URLs');
  }
  const role = env.POSTGRES_RUNTIME_USER;
  if (!role || !/^[a-z_][a-z0-9_]{0,62}$/.test(role)
    || role !== decodeURIComponent(runtime.username) || role === decodeURIComponent(migration.username)
    || runtime.hostname !== migration.hostname || (runtime.port || '5432') !== (migration.port || '5432')
    || runtime.pathname !== migration.pathname) {
    throw new Error('Migration and runtime URLs must target the same database with distinct roles; POSTGRES_RUNTIME_USER must match the runtime URL');
  }
  const client = new pg.Client({ connectionString: migrationUrl, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    // Serialize deployment steps. This connection owns both the lock and transaction.
    await client.query("SELECT pg_advisory_lock(hashtext('rosharan-deployment-migrations'))");
    const ledgerExists = (await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS ledger")).rows[0].ledger;
    const history = ledgerExists ? (await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at')).rows : [];
    const existing = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).rows;
    if (!history.length && existing.length) {
      throw new Error('Untracked existing schema: do not stamp migration history automatically; take a backup, fingerprint and review the schema against a disposable migrated database before manual adoption');
    }
    const committed = readMigrationFiles({ migrationsFolder });
    for (const applied of history) {
      if (!committed.some((entry) => entry.folderMillis === Number(applied.created_at) && entry.hash === applied.hash)) {
        throw new Error('Applied migration history differs from committed files; review checksums and recovery before deployment');
      }
    }
    if (existing.some((table) => table.tablename === 'reports')) {
      const column = (await client.query("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'faction_id'")).rows.length;
      const unsafeRows = await client.query(column ? 'SELECT 1 FROM reports WHERE faction_id IS NULL LIMIT 1' : 'SELECT 1 FROM reports LIMIT 1');
      if (unsafeRows.rows.length) throw new Error('Legacy reports need an operator-reviewed faction_id backfill before migration; never invent a faction or discard reports');
    }
    const { rows } = await client.query('SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = $1', [role]);
    if (!rows[0] || Object.values(rows[0]).some(Boolean)) throw new Error('Runtime database role must exist without administrative privileges');
    await migrate(drizzle(client), { migrationsFolder });
    // Runtime receives DML only, never DDL or access to the migration ledger.
    await client.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC, "${role}"`);
    await client.query(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "${role}"`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO "${role}"`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "${role}"`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO "${role}"`);
    console.log('Committed migrations applied and runtime DML grants refreshed.');
  } finally {
    await client.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await migrateDatabase(); }
  catch (error) {
    // SQL may contain imported data or credentials; emit a code, not query text.
    const safeReason = error.code ? `PostgreSQL ${error.code}` : error.cause ? 'SQL migration error' : error.message;
    console.error(`Deployment migration failed (${safeReason}); application must remain stopped. Consult deployment recovery instructions.`);
    process.exitCode = 1;
  }
}
