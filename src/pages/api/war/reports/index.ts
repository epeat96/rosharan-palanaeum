import type { APIRoute } from 'astro';
import { db } from '../../../../lib/db';
import { reports } from '../../../../lib/schema';
import { desc } from 'drizzle-orm';

export const GET: APIRoute = async () => {
  try {
    const result = await db.select({ name: reports.name, created_at: reports.created_at }).from(reports).orderBy(desc(reports.created_at));
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const { name, data } = body;
    if (!name || !data) {
      return new Response(JSON.stringify({ error: 'Missing name or data' }), { status: 400 });
    }

    const createdAt = Math.floor(Date.now() / 1000);
    await db.insert(reports).values({ name, created_at: createdAt, data }).onConflictDoUpdate({
      target: reports.name,
      set: { data, created_at: createdAt }
    });

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
