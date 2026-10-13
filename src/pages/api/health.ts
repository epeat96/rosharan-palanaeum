import type { APIRoute } from 'astro';
import { getPool } from '../../lib/db';

export const GET: APIRoute = async () => {
  try {
    await getPool().query('SELECT 1');
    return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
};
