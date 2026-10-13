import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { disposableDatabaseUrl } from '../helpers/dependencies-database';

test('committed Postgres migrations apply on an empty disposable database and are idempotent', {
  skip: !process.env.CI_TEST_DATABASE_URL,
  timeout: 30_000,
}, async () => {
  const pool = new pg.Pool({ connectionString: disposableDatabaseUrl(process.env.CI_TEST_DATABASE_URL), connectionTimeoutMillis: 5000 });
  try {
    const db = drizzle(pool);
    const migrationsFolder = process.env.CI_MIGRATIONS_FOLDER || './drizzle';
    await migrate(db, { migrationsFolder });
    const journal = JSON.parse(await readFile(resolve(migrationsFolder, 'meta/_journal.json'), 'utf8'));
    const applied = await pool.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations');
    assert.equal(applied.rows[0].count, journal.entries.length);
    await migrate(db, { migrationsFolder });
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')).rows[0].count, journal.entries.length);
    const tables = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'");
    const names = new Set(tables.rows.map(row => row.table_name));
    for (const name of ['attacks', 'revives', 'reports', 'guides', 'users']) assert.ok(names.has(name), `Missing migrated table ${name}`);
    const columns = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'reports'");
    for (const name of ['name', 'faction_id', 'war_result']) assert.ok(columns.rows.some(row => row.column_name === name), `Missing reports.${name}`);
  } finally { await pool.end(); }
});
