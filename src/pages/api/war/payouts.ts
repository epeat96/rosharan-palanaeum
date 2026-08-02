import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { reports } from '../../../lib/schema';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const { name, budget, distribution } = body;
    if (!name || budget === undefined || !distribution) {
      return new Response(JSON.stringify({ error: 'Missing name, budget, or distribution' }), { status: 400 });
    }

    const createdAt = Math.floor(Date.now() / 1000);
    const dbName = `payout:${name}:${createdAt}`;
    const data = { type: 'payout', name, budget, distribution, createdAt };

    await db.insert(reports).values({ name: dbName, created_at: createdAt, data }).onConflictDoUpdate({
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
