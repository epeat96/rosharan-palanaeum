import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../../src/lib/schema';
import { createGuide, updateGuide } from '../../src/lib/guide-store';

const enabled = process.env.RUN_GUIDES_POSTGRES === '1';
test('real PostgreSQL: duplicate creates, immutable identity, stale edits and meaningful attribution', { skip: !enabled, timeout: 60000 }, async () => {
  const name = `rosharan-guide-fixture-${process.pid}`;
  const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
  let pool: pg.Pool | undefined;
  try {
    docker('run', '--detach', '--name', name, '--publish', '127.0.0.1:5465:5432', '--env', 'POSTGRES_PASSWORD=guide_fixture_dummy', '--env', 'POSTGRES_DB=guide_fixture', 'postgres:16-alpine');
    pool = new pg.Pool({ connectionString: 'postgresql://postgres:guide_fixture_dummy@127.0.0.1:5465/guide_fixture', connectionTimeoutMillis: 500, query_timeout: 3000 });
    for (let i = 0; ; i++) { try { await pool.query('SELECT 1'); break; } catch (error) { if (i > 300) throw error; await new Promise(r => setTimeout(r, 100)); } }
    await pool.query('CREATE TABLE guides (slug text PRIMARY KEY, title text NOT NULL, description text NOT NULL, author text NOT NULL, "pubDate" bigint NOT NULL, tags jsonb DEFAULT \'[]\', featured boolean DEFAULT false, content text NOT NULL)');
    await pool.query(await readFile(new URL('../../drizzle/pending/guides.sql', import.meta.url), 'utf8'));
    const db = drizzle(pool, { schema });
    const original = { slug: 'stable', title: 'Original title', description: 'Summary', tags: ['war'], featured: false, content: 'Original content' };
    const author = { id: 123, name: 'Original author' };
    const editor = { id: 456, name: 'Later editor' };
    const created = await createGuide(db, original, author, 1000);
    assert.equal(created?.revision, 1);
    assert.equal(await createGuide(db, { ...original, title: 'Accidental overwrite' }, editor, 2000), null);
    const outcomes = await Promise.all([
      updateGuide(db, 'stable', 1, { ...original, title: 'Title A' }, editor, 3000),
      updateGuide(db, 'stable', 1, { ...original, title: 'Title B' }, { id: 789, name: 'Concurrent editor' }, 4000),
    ]);
    assert.equal(outcomes.filter(o => o.kind === 'saved').length, 1);
    assert.equal(outcomes.filter(o => o.kind === 'conflict').length, 1);
    const [row] = await db.select().from(schema.guides);
    assert.equal(row.author, 'Original author');
    assert.equal(row.pubDate, 1000);
    assert.equal(row.revision, 2);
    assert.equal(row.updatedBy, row.title === 'Title A' ? 456 : 789);
    assert.equal(row.updatedByName, row.title === 'Title A' ? 'Later editor' : 'Concurrent editor');
    assert.equal(row.updatedAt, row.title === 'Title A' ? 3000 : 4000);
    const fields = { ...original, title: row.title };
    assert.equal((await updateGuide(db, 'stable', 2, fields, editor, 5000)).kind, 'unchanged');
    assert.deepEqual((await db.select().from(schema.guides))[0], row, 'no-op saves preserve revision and update time');
    assert.equal((await updateGuide(db, 'stable', 2, { ...fields, slug: 'copy' }, editor, 6000)).kind, 'invalid-identity');
    assert.equal((await updateGuide(db, 'stable', 1, fields, editor, 6000)).kind, 'conflict');
    assert.equal((await db.select().from(schema.guides)).length, 1, 'rename cannot copy or upsert');
  } finally { await pool?.end(); docker('rm', '--force', name); }
});
