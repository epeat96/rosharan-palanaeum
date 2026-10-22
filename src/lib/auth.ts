import { securityRequestId } from './security-events';
import { verifyJwt } from './jwt';
import { sessionService } from './sessions';
import { effectiveUserAuth } from './dev-role';
import type { UserAuth } from './permissions';
export type { UserAuth } from './permissions';
/** @deprecated Credentials and authority are never cached in these compatibility maps. */
export const keyToFactionCache = new Map<string, { factionId: number; expires: number }>();
/** @deprecated Server sessions replace bearer-claim caching. */
export const userAuthCache = new Map<string, { data: UserAuth; expires: number }>();
export function extractJwtFromCookie(request: Request): string | null {
  const match = request.headers.get('cookie')?.match(/(?:^|;\s*)rosharan_jwt=([^;]+)/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}
const requestIds = new WeakMap<Request, string>();
export function authRequestId(request: Request): string {
  let id = requestIds.get(request); if (!id) { id = securityRequestId(); requestIds.set(request, id); } return id;
}
export async function getRequestSession(request: Request, fresh = false) {
  const token = extractJwtFromCookie(request); if (!token) return null;
  const claims = await verifyJwt(token); if (!claims) return null;
  const session = await sessionService.resolve(claims.sid, claims.jti, fresh, authRequestId(request));
  // Token identity claims are never an authority source; DB session scope is immutable.
  if (!session || session.auth.id !== claims.id || session.auth.factionId !== claims.factionId) return null;
  // Apply only after live authority validation, including fresh credential proof.
  // Keep actual authority separate and never mutate the session service's object.
  return { ...session, actualAuth: session.auth, auth: effectiveUserAuth(request, session.auth) };
}
export async function getUserAuth(request: Request): Promise<UserAuth | null> { return (await getRequestSession(request))?.auth ?? null; }
export async function getFactionId(request: Request): Promise<number | null> { return (await getUserAuth(request))?.factionId ?? null; }
export async function requireFreshUserAuth(request: Request): Promise<UserAuth | null> { return (await getRequestSession(request, true))?.auth ?? null; }
/** Explicit legacy headers are ignored: only the live session's proven credential is used. */
export async function getRequestTornKey(request: Request): Promise<string | null> { return (await getRequestSession(request))?.key ?? null; }
export async function getRequestSessionId(request: Request): Promise<string | null> { return (await getRequestSession(request))?.id ?? null; }
