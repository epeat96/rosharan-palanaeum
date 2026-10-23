import { createHash } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getRequestSession, extractJwtFromCookie, authRequestId } from '../../../lib/auth';
import { getDevRoleState } from '../../../lib/dev-role';
import { apiError, canManageReports, canManagePayouts, canManagePermissions, getCanEditGuides, jsonResponse, serverError } from '../../../lib/permissions';

// Shell and war islands can discover permissions concurrently. Share only the
// in-flight proof for the exact request authority context; never cache its result.
const discovery = new Map<string, ReturnType<typeof getRequestSession>>();
async function permissionSession(request: Request) {
  if (!extractJwtFromCookie(request)) return null;
  const key = createHash('sha256').update(JSON.stringify([
    new URL(request.url).origin, request.headers.get('Cookie'),
    request.headers.get('Forwarded'), request.headers.get('X-Forwarded-Host'),
  ])).digest('hex');
  const existing = discovery.get(key);
  if (existing) return existing;
  if (discovery.size >= 1024) return null;
  const pending = getRequestSession(request, true);
  discovery.set(key, pending);
  try { return await pending; }
  finally { if (discovery.get(key) === pending) discovery.delete(key); }
}

export const GET: APIRoute = async ({ request }) => {
  try {
    const session = await permissionSession(request);
    if (!session) return apiError('Session expired or unavailable. Sign in again.', 401, authRequestId(request));
    const auth = session.auth;
    const devRole = getDevRoleState(request, session.actualAuth);
    return jsonResponse({
      ...auth,
      hasCredential: true,
      can_edit_guides: await getCanEditGuides(auth),
      can_manage_reports: canManageReports(auth),
      can_manage_payouts: canManagePayouts(auth),
      can_manage_permissions: canManagePermissions(auth),
      ...(devRole ? { devRole } : {}),
    }, 200, authRequestId(request));
  } catch {
    return serverError('Load user permissions');
  }
};
