import type { APIRoute } from 'astro';
import { getPool, initSchema } from '../../../lib/db';

export const POST: APIRoute = async () => {
  try {
    await initSchema();
    const pool = getPool();
    await pool.query('TRUNCATE TABLE attacks, revives');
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
