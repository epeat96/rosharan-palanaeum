import type { APIRoute } from 'astro';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from '../../../lib/db';

export const POST: APIRoute = async () => {
  try {
    // Run Drizzle migrations programmatically
    await migrate(db, { migrationsFolder: './drizzle' });
    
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
