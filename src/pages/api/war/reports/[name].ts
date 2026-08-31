import type { APIRoute } from 'astro';
import { db } from '../../../../lib/db';
import { reports } from '../../../../lib/schema';
import { eq, and } from 'drizzle-orm';
import { getFactionId } from '../../../../lib/auth';

export const GET: APIRoute = async ({ params, request }) => {
  try {
    const name = params.name;
    const factionId = await getFactionId(request);
    if (!factionId) {
      return new Response(JSON.stringify({ error: 'Faction ID could not be determined' }), { status: 401 });
    }

    const result = await db.select({ data: reports.data })
      .from(reports)
      .where(and(eq(reports.name, name || ''), eq(reports.faction_id, factionId)));
    if (result.length === 0) {
      return new Response(JSON.stringify({ error: 'Report not found' }), { status: 404 });
    }
    return new Response(JSON.stringify(result[0].data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    const name = params.name;
    const factionId = await getFactionId(request);
    if (!factionId) {
      return new Response(JSON.stringify({ error: 'Faction ID could not be determined' }), { status: 401 });
    }

    await db.delete(reports).where(and(eq(reports.name, name || ''), eq(reports.faction_id, factionId)));
    
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
