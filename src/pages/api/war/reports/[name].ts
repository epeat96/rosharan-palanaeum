import type { APIRoute } from 'astro';
import { db } from '../../../../lib/db';
import { reports } from '../../../../lib/schema';
import { getUserAuth } from '../../../../lib/auth';
import { apiError, canManageReports, jsonResponse, scopedReport, serverError } from '../../../../lib/permissions';

export const GET: APIRoute = async ({ params, request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!params.name || params.name.length > 200) return apiError('Invalid report name', 400);
    const result = await db.select({ data: reports.data }).from(reports).where(scopedReport(params.name, auth.factionId));
    if (result.length === 0) return apiError('Report not found', 404);
    return jsonResponse(result[0].data);
  } catch {
    return serverError('Load saved report');
  }
};

export const DELETE: APIRoute = async ({ params, request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!canManageReports(auth)) return apiError('Forbidden', 403);
    if (!params.name || params.name.length > 200) return apiError('Invalid report name', 400);
    await db.delete(reports).where(scopedReport(params.name, auth.factionId));
    return jsonResponse({ ok: true });
  } catch {
    return serverError('Delete report');
  }
};
