import type { APIRoute } from 'astro';
import { getRequestSession, authRequestId } from '../../../lib/auth';
import { getDevRoleState } from '../../../lib/dev-role';
import { apiError, canManageReports, canManagePayouts, canManagePermissions, getCanEditGuides, jsonResponse, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const session = await getRequestSession(request);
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
