import type { APIRoute } from 'astro';
import { and, sql } from 'drizzle-orm';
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
    const deleted = await db.delete(reports).where(and(
      scopedReport(params.name, auth.factionId),
      // Postgres rechecks this predicate on the locked row after concurrent payouts commit.
      sql`(${reports.data}->'payout' IS NULL OR ${reports.data}->'payout' = 'null'::jsonb)`,
    )).returning({ name: reports.name });
    if (deleted.length === 0) {
      // This read only classifies a rejected deletion; it never authorizes a later write.
      const existing = await db.select({ name: reports.name }).from(reports)
        .where(scopedReport(params.name, auth.factionId)).limit(1);
      if (existing.length) return apiError('Reports with accepted payout history cannot be deleted', 409);
    }
    return jsonResponse({ ok: true });
  } catch {
    return serverError('Delete report');
  }
};
