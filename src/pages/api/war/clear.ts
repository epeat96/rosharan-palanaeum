import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';
import { getUserAuth } from '../../../lib/auth';

const ALLOWED_FACTION_IDS = [55523, 53765, 56416];

export const POST: APIRoute = async ({ request }) => {
  const auth = await getUserAuth(request);
  if (
    !auth ||
    !['Leader', 'Co-leader'].includes(auth.position) ||
    !ALLOWED_FACTION_IDS.includes(auth.factionId)
  ) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    await db.delete(attacks);
    await db.delete(revives);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
