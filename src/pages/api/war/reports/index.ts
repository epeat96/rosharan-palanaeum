import type { APIRoute } from 'astro';
import { db } from '../../../../lib/db';
import { reports } from '../../../../lib/schema';
import { desc, eq, sql } from 'drizzle-orm';
import { getUserAuth } from '../../../../lib/auth';
import { apiError, canManageReports, jsonResponse, serverError } from '../../../../lib/permissions';

export const GET: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    const result = await db.select({ name: reports.name, created_at: reports.created_at })
      .from(reports).where(eq(reports.faction_id, auth.factionId)).orderBy(desc(reports.created_at));
    return jsonResponse(result);
  } catch {
    return serverError('List reports');
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const auth = await getUserAuth(request);
    if (!auth) return apiError('Unauthorized', 401);
    if (!canManageReports(auth)) return apiError('Forbidden', 403);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return apiError('Invalid JSON body', 400);
    const { name, data, warResult = 'unknown', overwrite = false } = body;
    if (typeof name !== 'string' || !name.trim() || name.length > 200
      || !data || typeof data !== 'object' || Array.isArray(data)
      || !['unknown', 'victory', 'defeat'].includes(warResult) || typeof overwrite !== 'boolean'
      || Object.prototype.hasOwnProperty.call(data, 'payout')) {
      return apiError('Invalid report fields', 400);
    }
    const createdAt = Math.floor(Date.now() / 1000);
    const insert = db.insert(reports).values({ name, faction_id: auth.factionId, created_at: createdAt, data, war_result: warResult });
    const result = overwrite
      ? await insert.onConflictDoUpdate({
        target: [reports.name, reports.faction_id], set: { data, created_at: createdAt, war_result: warResult },
        // The conflict row is locked by Postgres. Concurrent payouts cannot be erased.
        setWhere: sql`${reports.data}->'payout' IS NULL OR ${reports.data}->'payout' = 'null'::jsonb`,
      }).returning({ name: reports.name })
      : await insert.onConflictDoNothing({ target: [reports.name, reports.faction_id] }).returning({ name: reports.name });
    if (result.length === 0) return apiError(overwrite
      ? 'Reports with payout state cannot be overwritten'
      : 'Report already exists; explicit overwrite is required', 409);
    return jsonResponse({ ok: true });
  } catch {
    return serverError('Save report');
  }
};
