import type { APIRoute } from 'astro';
import { getUserAuth, requireFreshUserAuth, getRequestTornKey, authRequestId } from '../../../lib/auth';
import { fetchTornApiForRequest } from '../../../lib/torn-api';
import { db } from '../../../lib/db';
import { users } from '../../../lib/schema';
import { inArray } from 'drizzle-orm';
import { createPermissionMutationHandler } from '../../../lib/admin-permissions-handler';
import { recordSecurityEvent } from '../../../lib/security-events';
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

const mutatePermission = createPermissionMutationHandler({
  authenticate: requireFreshUserAuth,
  getKey: getRequestTornKey,
  fetchRoster: (factionId, key, signal) => fetchTornApiForRequest(`https://api.torn.com/v2/faction/${factionId}/members?key=${encodeURIComponent(key)}`, key, signal),
  persist: async row => {
    await db.insert(users).values(row).onConflictDoUpdate({ target: users.id, set: {
      faction_id: row.faction_id, name: row.name, can_edit_guides: row.can_edit_guides,
    } });
  },
  recordEvent: recordSecurityEvent,
  requestId: authRequestId,
});
export const POST: APIRoute = ({ request }) => mutatePermission(request);
