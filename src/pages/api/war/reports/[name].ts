import type { APIRoute } from 'astro';
import { getPool } from '../../../../lib/db';

export const GET: APIRoute = async ({ params }) => {
  try {
    const name = params.name;
    const pool = getPool();
    const result = await pool.query('SELECT data FROM reports WHERE name = $1', [name]);
    
    if (result.rows.length === 0) {
      return new Response(JSON.stringify({ error: 'Report not found' }), { status: 404 });
    }
    
    return new Response(JSON.stringify(result.rows[0].data), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const name = params.name;
    const pool = getPool();
    await pool.query('DELETE FROM reports WHERE name = $1', [name]);
    
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
};
