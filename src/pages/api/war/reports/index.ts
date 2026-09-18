import type { APIRoute } from 'astro';
import { db } from '../../../../lib/db';
import { reports } from '../../../../lib/schema';
import { desc, eq, and } from 'drizzle-orm';
import { getFactionId } from '../../../../lib/auth';

export const GET: APIRoute = async ({ request }) => {
  try {
    const factionId = await getFactionId(request);
    if (!factionId) {
      return new Response(JSON.stringify({ error: 'Faction ID could not be determined' }), { status: 401 });
    }

    const result = await db.select({ name: reports.name, created_at: reports.created_at })
      .from(reports)
      .where(eq(reports.faction_id, factionId))
      .orderBy(desc(reports.created_at));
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
    const { name, data, warResult } = body;
    if (!name || !data) {
      return new Response(JSON.stringify({ error: 'Missing name or data' }), { status: 400 });
    }

    const factionId = await getFactionId(request);
    if (!factionId) {
      return new Response(JSON.stringify({ error: 'Faction ID could not be determined' }), { status: 401 });
    }

    const createdAt = Math.floor(Date.now() / 1000);
    const wr = warResult || 'unknown';
    await db.insert(reports).values({ name, faction_id: factionId, created_at: createdAt, data, war_result: wr }).onConflictDoUpdate({
      target: [reports.name, reports.faction_id],
      set: { data, created_at: createdAt, war_result: wr }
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
