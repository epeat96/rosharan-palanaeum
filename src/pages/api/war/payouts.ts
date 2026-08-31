import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { reports } from '../../../lib/schema';
import { eq, and } from 'drizzle-orm';
import { getFactionId } from '../../../lib/auth';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const { name, budget, distribution } = body;
    if (!name || budget === undefined || !distribution) {
      return new Response(JSON.stringify({ error: 'Missing name, budget, or distribution' }), { status: 400 });
    }

    const factionId = await getFactionId(request);
    if (!factionId) {
      return new Response(JSON.stringify({ error: 'Faction ID could not be determined' }), { status: 401 });
    }

    // Fetch existing report
    const existing = await db.select().from(reports).where(and(eq(reports.name, name), eq(reports.faction_id, factionId))).limit(1);
    if (!existing.length) {
      return new Response(JSON.stringify({ error: 'Report not found. You must save the report before saving payouts.' }), { status: 404 });
    }
    const reportData = existing[0].data as any;
    reportData.payout = { budget, distribution };

    await db.update(reports)
      .set({ data: reportData })
      .where(and(eq(reports.name, name), eq(reports.faction_id, factionId)));

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
