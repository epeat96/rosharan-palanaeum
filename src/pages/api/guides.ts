import type { APIRoute } from 'astro';
import { getUserAuth } from '../../lib/auth';
import { db } from '../../lib/db';
import { guides } from '../../lib/schema';
import { apiError, getCanEditGuides, jsonResponse, serverError } from '../../lib/permissions';

export const POST: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!await getCanEditGuides(auth)) return apiError('Forbidden', 403);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return apiError('Invalid JSON body', 400);
    const { slug, title, description, tags = [], featured = false, content } = body;
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 200 || slug === 'new'
      || typeof title !== 'string' || !title.trim() || title.length > 300
      || typeof description !== 'string' || !description.trim() || description.length > 2000
      || typeof content !== 'string' || !content.trim() || content.length > 1000000
      || !Array.isArray(tags) || tags.length > 30 || tags.some(tag => typeof tag !== 'string' || tag.length > 100)
      || typeof featured !== 'boolean') {
      return apiError('Invalid guide fields', 400);
    }
    await db.insert(guides).values({ slug, title, description, author: auth.name, pubDate: Date.now(), tags, featured, content })
      .onConflictDoUpdate({ target: guides.slug, set: { title, description, tags, featured, content } });
    return jsonResponse({ success: true, slug });
  } catch {
    return serverError('Save guide');
  }
};
