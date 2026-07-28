import type { APIRoute } from 'astro';
import { getPool, initSchema } from '../../../../lib/db';

export const GET: APIRoute = async () => {
  try {
    await initSchema();
    const pool = getPool();
    const result = await pool.query('SELECT name, created_at FROM reports ORDER BY created_at DESC');
    return new Response(JSON.stringify(result.rows), {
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

    await initSchema();
    const pool = getPool();
    const createdAt = Math.floor(Date.now() / 1000);
    
    await pool.query(
      'INSERT INTO reports (name, created_at, data) VALUES ($1, $2, $3) ON CONFLICT (name) DO UPDATE SET data = $3, created_at = $2',
      [name, createdAt, JSON.stringify(data)]
    );

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
