import type { APIRoute } from 'astro';
import { getUserAuth } from '../../../lib/auth';
import { fetchTornApi } from '../../../lib/torn-api';
import { db } from '../../../lib/db';
import { users } from '../../../lib/schema';
import { inArray } from 'drizzle-orm';
import { apiError, canManagePermissions, FAMILY_FACTION_IDS, jsonResponse, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!canManagePermissions(auth)) return apiError('Forbidden', 403);
    const records = await db.select().from(users).where(inArray(users.faction_id, [...FAMILY_FACTION_IDS]));
    return jsonResponse(records.map(user => ({ id: user.id, can_edit_guides: user.can_edit_guides })));
  } catch {
    return serverError('List member permissions');
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!canManagePermissions(auth)) return apiError('Forbidden', 403);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || !Number.isSafeInteger(body.userId) || body.userId <= 0 || typeof body.can_edit_guides !== 'boolean') {
      return apiError('Invalid permission fields', 400);
    }
    const apiKey = request.headers.get('X-Torn-ApiKey')?.trim();
    if (!apiKey) return apiError('API key required to verify target membership', 400);

    // Never trust the caller's name/faction fields, even for existing database users.
    let target: { id: number; faction_id: number; name: string } | null = null;
    let rosterUnavailable = false;
    for (const factionId of FAMILY_FACTION_IDS) {
      const response = await fetchTornApi(`https://api.torn.com/v2/faction/${factionId}/members?key=${encodeURIComponent(apiKey)}`);
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.error || !data?.members || typeof data.members !== 'object') {
        rosterUnavailable = true;
        continue;
      }
      const roster: unknown[] = Array.isArray(data.members) ? data.members
        : Object.entries(data.members).map(([id, member]) => ({ ...(member as object), id: Number(id) }));
      for (const member of roster) {
        if (!member || typeof member !== 'object') continue;
        const verified = member as { id?: unknown; name?: unknown };
        if (verified.id === body.userId && typeof verified.name === 'string' && verified.name.trim()) {
          if (target) return apiError('Target membership could not be verified', 502);
          target = { id: body.userId, faction_id: factionId, name: verified.name };
        }
      }
    }
    if (!target) return apiError(rosterUnavailable ? 'Target membership could not be verified' : 'Target is not a family member', rosterUnavailable ? 502 : 403);
    await db.insert(users).values({ ...target, can_edit_guides: body.can_edit_guides })
      .onConflictDoUpdate({ target: users.id, set: { faction_id: target.faction_id, name: target.name, can_edit_guides: body.can_edit_guides } });
    return jsonResponse({ success: true });
  } catch {
    return serverError('Update member permissions');
  }
};
