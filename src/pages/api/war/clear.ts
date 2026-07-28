import type { APIRoute } from 'astro';
import { db } from '../../../lib/db';
import { attacks, revives } from '../../../lib/schema';

export const POST: APIRoute = async () => {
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
