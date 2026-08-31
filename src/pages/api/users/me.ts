import type { APIRoute } from 'astro';
import { getUserAuth } from '../../../lib/auth';
import { db } from '../../../lib/db';
import { users } from '../../../lib/schema';
import { eq } from 'drizzle-orm';

export const GET: APIRoute = async ({ request }) => {
  const auth = await getUserAuth(request);
  if (!auth) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  // Check if user has can_edit_guides in DB
  const dbUsers = await db.select().from(users).where(eq(users.id, auth.id));
  const canEdit = dbUsers.length > 0 ? dbUsers[0].can_edit_guides : false;

  // Leaders and Co-leaders automatically have permission implicitly, 
  // or they can grant it to themselves. For simplicity, let's also grant it directly to them.
  const isLeader = ['Leader', 'Co-leader'].includes(auth.position);

  return new Response(JSON.stringify({ 
    id: auth.id,
    can_edit_guides: canEdit || isLeader
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
