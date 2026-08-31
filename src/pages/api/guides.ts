import type { APIRoute } from 'astro';
import { getUserAuth } from '../../lib/auth';
import { db } from '../../lib/db';
import { users, guides } from '../../lib/schema';
import { eq } from 'drizzle-orm';

export const POST: APIRoute = async ({ request }) => {
  const auth = await getUserAuth(request);
  if (!auth) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  // Check permission
  const dbUsers = await db.select().from(users).where(eq(users.id, auth.id));
  const canEdit = dbUsers.length > 0 ? dbUsers[0].can_edit_guides : false;
  const isLeader = ['Leader', 'Co-leader'].includes(auth.position);

  if (!canEdit && !isLeader) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
  }

  try {
    const body = await request.json();
    const { slug, title, description, tags, featured, content } = body;

    if (!slug || !title || !description || !content) {
      return new Response(JSON.stringify({ error: 'Missing required fields' }), { status: 400 });
    }

    await db.insert(guides).values({
      slug,
      title,
      description,
      author: auth.name,
      pubDate: Date.now(),
      tags: tags || [],
      featured: !!featured,
      content
    }).onConflictDoUpdate({
      target: guides.slug,
      set: {
        title,
        description,
        tags: tags || [],
        featured: !!featured,
        content
      }
    });

    return new Response(JSON.stringify({ success: true, slug }), { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: 'Failed to create guide' }), { status: 500 });
  }
};
