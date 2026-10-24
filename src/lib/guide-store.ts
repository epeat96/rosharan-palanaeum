import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';
import { guides } from './schema';
import type { GuideFields } from './guide-drafts';
type Database = NodePgDatabase<typeof schema>;
type Actor = { id: number; name: string };
type Guide = typeof guides.$inferSelect;
export async function createGuide(db: Database, fields: GuideFields, actor: Actor, now = Date.now()): Promise<Guide | null> {
  const [created] = await db.insert(guides).values({ ...fields, author: actor.name, pubDate: now, revision: 1 })
    .onConflictDoNothing({ target: guides.slug }).returning();
  return created ?? null;
}
export async function updateGuide(db: Database, originalSlug: string, expectedRevision: number,
  fields: GuideFields, actor: Actor, guideId: string, now = Date.now()): Promise<
  { kind: 'saved' | 'unchanged'; guide: Guide } | { kind: 'invalid-identity' } | { kind: 'conflict' } | { kind: 'missing' }
> {
  if (fields.slug !== originalSlug) return { kind: 'invalid-identity' };
  // The read classifies meaningful edits; the write still compares the original
  // incarnation and revision atomically, so simultaneous editors cannot both win.
  const [current] = await db.select().from(guides).where(eq(guides.slug, originalSlug)).limit(1);
  if (!current) return { kind: 'missing' };
  if (current.id !== guideId || current.revision !== expectedRevision) return { kind: 'conflict' };
  const changed = current.title !== fields.title || current.description !== fields.description || current.content !== fields.content
    || (current.featured ?? false) !== fields.featured || JSON.stringify(current.tags ?? []) !== JSON.stringify(fields.tags);
  if (!changed) return { kind: 'unchanged', guide: current };
  const [updated] = await db.update(guides).set({
    title: fields.title, description: fields.description, content: fields.content, tags: fields.tags, featured: fields.featured,
    revision: sql`${guides.revision} + 1`, updatedAt: now, updatedBy: actor.id, updatedByName: actor.name,
  }).where(and(eq(guides.slug, originalSlug), eq(guides.revision, expectedRevision), eq(guides.id, guideId))).returning();
  return updated ? { kind: 'saved', guide: updated } : { kind: 'conflict' };
}

/** Compare incarnation and revision atomically: slugs can be reused after deletion. */
export async function deleteGuide(db: Database, originalSlug: string, expectedRevision: number, guideId: string): Promise<
  { kind: 'deleted' | 'conflict' | 'missing' }
> {
  const [deleted] = await db.delete(guides)
    .where(and(eq(guides.slug, originalSlug), eq(guides.revision, expectedRevision), eq(guides.id, guideId))).returning({ slug: guides.slug });
  if (deleted) return { kind: 'deleted' };
  const [current] = await db.select({ revision: guides.revision }).from(guides).where(eq(guides.slug, originalSlug)).limit(1);
  return { kind: current ? 'conflict' : 'missing' };
}
