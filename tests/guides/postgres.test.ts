import test from 'node:test';
import assert from 'node:assert/strict';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../../src/lib/schema';
import { createGuide, updateGuide } from '../../src/lib/guide-store';

const enabled = process.env.RUN_GUIDES_POSTGRES === '1';
test('real PostgreSQL: duplicate creates, immutable identity, stale edits and meaningful attribution', { skip: enabled ? false : 'Set RUN_GUIDES_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  try {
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
  } finally { await fixture.close(); }
});
