import type { APIRoute } from 'astro';
import { getUserAuth } from '../../../lib/auth';
import { apiError, canManageReports, canManagePayouts, canManagePermissions, getCanEditGuides, jsonResponse, serverError } from '../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    return jsonResponse({
      id: auth.id,
      can_edit_guides: await getCanEditGuides(auth),
      can_manage_reports: canManageReports(auth),
      can_manage_payouts: canManagePayouts(auth),
      can_manage_permissions: canManagePermissions(auth),
    });
  } catch {
    return serverError('Load user permissions');
  }
};
