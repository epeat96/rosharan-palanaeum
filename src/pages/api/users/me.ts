import type { APIRoute } from 'astro';
import { getUserAuth, authRequestId } from '../../../lib/auth';
import { apiError, canManageReports, canManagePayouts, canManagePermissions, getCanEditGuides, jsonResponse, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Session expired or unavailable. Sign in again.', 401, authRequestId(request));
    return jsonResponse({
      ...auth,
      hasCredential: true,
      can_edit_guides: await getCanEditGuides(auth),
      can_manage_reports: canManageReports(auth),
      can_manage_payouts: canManagePayouts(auth),
      can_manage_permissions: canManagePermissions(auth),
    }, 200, authRequestId(request));
  } catch {
    return serverError('Load user permissions');
  }
};
