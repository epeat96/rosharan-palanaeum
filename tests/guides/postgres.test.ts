import test from 'node:test';
import assert from 'node:assert/strict';
import { disposablePostgres } from '../db-transactions/disposable-postgres';
import { drizzle } from 'drizzle-orm/node-postgres';
import { readFile } from 'node:fs/promises';
import * as schema from '../../src/lib/schema';
import { createGuide, updateGuide, deleteGuide } from '../../src/lib/guide-store';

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
      updateGuide(db, 'stable', 1, { ...original, title: 'Title A' }, editor, created!.id, 3000),
      updateGuide(db, 'stable', 1, { ...original, title: 'Title B' }, { id: 789, name: 'Concurrent editor' }, created!.id, 4000),
    ]);
    assert.equal(outcomes.filter(o => o.kind === 'saved').length, 1);
    assert.equal(outcomes.filter(o => o.kind === 'conflict').length, 1);
    const [row] = await db.select().from(schema.guides);
    assert.equal(row.author, 'Original author');
    assert.equal(row.pubDate, 1000);
    assert.equal(row.revision, 2);
    assert.equal(row.id, created!.id, 'editing preserves the guide incarnation');
    assert.equal(row.updatedBy, row.title === 'Title A' ? 456 : 789);
    assert.equal(row.updatedByName, row.title === 'Title A' ? 'Later editor' : 'Concurrent editor');
    assert.equal(row.updatedAt, row.title === 'Title A' ? 3000 : 4000);
    const fields = { ...original, title: row.title };
    assert.equal((await updateGuide(db, 'stable', 2, fields, editor, created!.id, 5000)).kind, 'unchanged');
    assert.deepEqual((await db.select().from(schema.guides))[0], row, 'no-op saves preserve revision and update time');
    assert.equal((await updateGuide(db, 'stable', 2, { ...fields, slug: 'copy' }, editor, created!.id, 6000)).kind, 'invalid-identity');
    assert.equal((await updateGuide(db, 'stable', 1, fields, editor, created!.id, 6000)).kind, 'conflict');
    assert.equal((await db.select().from(schema.guides)).length, 1, 'rename cannot copy or upsert');
  } finally { await fixture.close(); }
});

test('real PostgreSQL: incarnation migration preserves existing guides and stale deletion cannot remove a recreated slug', { skip: enabled ? false : 'Set RUN_GUIDES_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres();
  const pool = fixture.admin;
  try {
    // This fresh, unshared fixture has no guide rows. Reconstruct the exact
    // pre-0006 guide schema, then apply the committed upgrade to legacy rows.
    await pool.query('ALTER TABLE guides DROP COLUMN id');
    await pool.query(`INSERT INTO guides (slug,title,description,author,"pubDate",content,revision,updated_at,updated_by,updated_by_name)
      VALUES ('legacy-a','Kept A','Summary','Historical author',1000,'Original A',7,2000,123,'Later editor'),
        ('legacy-b','Kept B','Summary','Historical author',1000,'Original B',1,NULL,NULL,NULL)`);
    const before = (await pool.query('SELECT * FROM guides ORDER BY slug')).rows;
    await pool.query(await readFile(new URL('../../drizzle/0006_guide_incarnation.sql', import.meta.url), 'utf8'));
    const upgraded = (await pool.query('SELECT * FROM guides ORDER BY slug')).rows;
    assert.deepEqual(upgraded.map(({ id, ...row }) => row), before, 'upgrade only adds identity; all published data and revisions stay intact');
    for (const row of upgraded) assert.match(row.id, /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
    assert.notEqual(upgraded[0].id, upgraded[1].id, 'existing rows receive independent identities');
    await assert.rejects(pool.query('UPDATE guides SET id=$1 WHERE slug=$2', [upgraded[0].id, 'legacy-b']), { code: '23505' });
    const db = drizzle(pool, { schema });
    const fields = { slug: 'shared-guide', title: 'Original', description: 'Summary', content: 'Original', tags: [], featured: false };
    const actor = { id: 123, name: 'Editor' };
    const original = (await createGuide(db, fields, actor))!;
    assert.ok(original.id);
    assert.equal((await deleteGuide(db, fields.slug, original.revision, original.id)).kind, 'deleted');
    assert.equal((await deleteGuide(db, fields.slug, original.revision, original.id)).kind, 'missing');
    const replacement = (await createGuide(db, { ...fields, title: 'Replacement' }, actor))!;
    assert.notEqual(replacement.id, original.id);
    assert.equal(replacement.revision, original.revision);
    assert.equal((await deleteGuide(db, fields.slug, original.revision, original.id)).kind, 'conflict');
    assert.equal((await pool.query('SELECT title FROM guides WHERE slug=$1', [fields.slug])).rows[0].title, 'Replacement');
    assert.equal((await deleteGuide(db, fields.slug, replacement.revision, replacement.id)).kind, 'deleted');
  } finally { await fixture.close(); }
});

test('real PostgreSQL: stale PATCH cannot edit or no-op a replacement, including recreation between read and write', { skip: enabled ? false : 'Set RUN_GUIDES_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000 }, async () => {
  const fixture = await disposablePostgres();
  try {
    const db = drizzle(fixture.admin, { schema });
    const fields = { slug: 'reused', title: 'Original', description: 'Summary', content: 'Original', tags: [], featured: false };
    const actor = { id: 123, name: 'Editor' };
    const original = (await createGuide(db, fields, actor))!;
    await deleteGuide(db, fields.slug, 1, original.id);
    const replacement = (await createGuide(db, { ...fields, title: 'Replacement' }, actor))!;
    assert.equal(replacement.revision, 1);
    assert.notEqual(replacement.id, original.id);
    assert.equal((await updateGuide(db, fields.slug, 1, { ...fields, title: 'Stale overwrite' }, actor, original.id)).kind, 'conflict');
    assert.equal((await updateGuide(db, fields.slug, 1, { ...fields, title: 'Replacement' }, actor, original.id)).kind, 'conflict');
    assert.deepEqual((await db.select().from(schema.guides))[0], replacement);
    let racedReplacement: typeof replacement | undefined;
    // Intercept only the write boundary: both reads and writes use real PG.
    const racingDb = new Proxy(db, { get(target, property, receiver) {
      if (property !== 'update') return Reflect.get(target, property, receiver);
      return (table: typeof schema.guides) => ({ set: (changes: any) => ({ where: (condition: any) => ({ returning: async () => {
        await deleteGuide(db, fields.slug, 1, replacement.id);
        racedReplacement = (await createGuide(db, { ...fields, title: 'Raced replacement' }, actor))!;
        return target.update(table).set(changes).where(condition).returning();
      } }) }) });
    } }) as typeof db;
    assert.equal((await updateGuide(racingDb, fields.slug, 1, { ...fields, title: 'Stale race overwrite' }, actor, replacement.id)).kind, 'conflict');
    assert.ok(racedReplacement);
    assert.deepEqual((await db.select().from(schema.guides))[0], racedReplacement);
  } finally { await fixture.close(); }
});
