import { and, eq, or, gte, lte } from 'drizzle-orm';
import { attacks, revives, reports, users } from './schema';
import { randomUUID } from 'node:crypto';

export const FAMILY_FACTION_IDS = [55523, 53765, 56416] as const;
export interface UserAuth { id: number; name: string; factionId: number; position: string }

export function isFamilyFaction(id: unknown): id is number {
  return typeof id === 'number' && FAMILY_FACTION_IDS.some(factionId => factionId === id);
}

export function isFamilyMember(auth: unknown): auth is UserAuth {
  if (!auth || typeof auth !== 'object') return false;
  const user = auth as UserAuth;
  return Number.isSafeInteger(user.id) && user.id > 0 && isFamilyFaction(user.factionId)
    && typeof user.name === 'string' && user.name.trim().length > 0
    && typeof user.position === 'string' && user.position.trim().length > 0;
}

// Exact labels only: custom/unknown ranks never inherit authority by prefix.
export function normalizeFactionRole(position: string): string {
  const role = position.trim().toLowerCase();
  return role === 'coleader' ? 'co-leader' : role;
}
export function canManageReports(auth: UserAuth | null): boolean {
  return isFamilyMember(auth) && ['commander', 'lord commander', 'leader', 'co-leader'].includes(normalizeFactionRole(auth.position));
}
export const canManagePayouts = canManageReports;
// War command does not confer family-wide permission delegation or guide rights.
export function canManagePermissions(auth: UserAuth | null): boolean {
  return isFamilyMember(auth) && ['leader', 'co-leader'].includes(normalizeFactionRole(auth.position));
}

export function canEditGuides(auth: UserAuth | null, record?: {
  id: number; faction_id: number | null; can_edit_guides: boolean | null;
}): boolean {
  return isFamilyMember(auth) && (canManagePermissions(auth)
    || (record?.id === auth.id && record.faction_id === auth.factionId && record.can_edit_guides === true));
}

export async function getCanEditGuides(auth: UserAuth | null): Promise<boolean> {
  if (!isFamilyMember(auth)) return false;
  if (canEditGuides(auth)) return true;
  const { db } = await import('./db');
  const [record] = await db.select().from(users)
    .where(and(eq(users.id, auth.id), eq(users.faction_id, auth.factionId))).limit(1);
  return canEditGuides(auth, record);
}

export function scopedReport(name: string, factionId: number) {
  return and(eq(reports.name, name), eq(reports.faction_id, factionId));
}
export function scopedAttacks(factionId: number, from: number, to: number) {
  return and(gte(attacks.started, from), lte(attacks.started, to),
    or(eq(attacks.attacker_faction_id, factionId), eq(attacks.defender_faction_id, factionId)));
}
export function scopedRevives(factionId: number, from: number, to: number) {
  return and(gte(revives.timestamp, from), lte(revives.timestamp, to), eq(revives.reviver_faction_id, factionId));
}

export function parseReportRange(from: string | null, to: string | null) {
  if (from === null || to === null || !/^\d+$/.test(from) || !/^\d+$/.test(to)) return null;
  const start = Number(from);
  const end = Number(to);
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start && end - start <= 31 * 86400
    ? { from: start, to: end } : null;
}

export function jsonResponse(data: unknown, status = 200, requestId: string = randomUUID()): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store', 'Vary': 'Cookie', 'X-Request-Id': requestId,
  } });
}

export function apiError(message: string, status: number, requestId: string = randomUUID()): Response {
  return jsonResponse({ error: message, requestId }, status, requestId);
}

export function serverError(operation: string, requestId: string = randomUUID()): Response {
  // Never log arbitrary exception objects: upstream URLs and SQL may include credentials.
  console.error(`[${requestId}] ${operation} failed`);
  return apiError('Unable to complete request', 500, requestId);
}

export function routePath(pathname: string, base = '/'): string {
  const prefix = base.replace(/\/$/, '');
  const path = prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`))
    ? pathname.slice(prefix.length) || '/' : pathname;
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}

export function isPublicRoute(path: string, dev = false): boolean {
  return ['/login', '/api/auth/login', '/api/auth/logout', '/api/health', '/health', '/favicon.svg', '/favicon.ico', '/robots.txt'].includes(path)
    || path.startsWith('/_astro/')
    || (dev && ['/src/', '/node_modules/', '/@vite/', '/@id/', '/@fs/'].some(prefix => path.startsWith(prefix)));
}
