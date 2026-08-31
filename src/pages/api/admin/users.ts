import type { APIRoute } from 'astro';
import { getUserAuth } from '../../../lib/auth';
import { fetchTornApi } from '../../../lib/torn-api';
import { db } from '../../../lib/db';
import { users } from '../../../lib/schema';
import { eq } from 'drizzle-orm';

const FACTIONS = [
  { id: 55523, name: 'Rosharan Alliance' },
  { id: 53765, name: 'Rosharan Vanguard' },
  { id: 56416, name: 'Rosharan Citadel'  },
];

export const GET: APIRoute = async ({ request }) => {
  const auth = await getUserAuth(request);
  if (!auth || !['Leader', 'Co-leader'].includes(auth.position)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  // Just fetch permissions from database for all factions
  const dbUsers = await db.select().from(users);
  
  const result = dbUsers.map(u => ({
    id: u.id,
    can_edit_guides: u.can_edit_guides
  }));

  return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

export const POST: APIRoute = async ({ request }) => {
  const auth = await getUserAuth(request);
  if (!auth || !['Leader', 'Co-leader'].includes(auth.position)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  try {
    const body = await request.json();
    const { userId, can_edit_guides, name, faction_id } = body;

    // Upsert user permissions
    await db.insert(users)
      .values({
        id: userId,
        faction_id: faction_id,
        name: name,
        can_edit_guides: can_edit_guides
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          can_edit_guides: can_edit_guides,
          faction_id: faction_id,
          name: name
        }
      });

    return new Response(JSON.stringify({ success: true }), { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: 'Failed to update user' }), { status: 500 });
  }
};
