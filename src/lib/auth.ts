import { verifyJwt } from './jwt';

// Backwards-compatible empty Map exports to prevent breaking external imports
/** @deprecated In-memory caching is replaced by stateless JWT verification */
export const keyToFactionCache = new Map<string, { factionId: number; expires: number }>();
/** @deprecated In-memory caching is replaced by stateless JWT verification */
export const userAuthCache = new Map<string, { data: { id: number, name: string, factionId: number, position: string }, expires: number }>();

function extractJwtFromCookie(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const match = cookieHeader.match(/(?:^|;\s*)rosharan_jwt=([^;]+)/);
  if (!match) return null;

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function getFactionId(request: Request): Promise<number | null> {
  const jwt = extractJwtFromCookie(request);
  if (!jwt) return null;

  const payload = await verifyJwt(jwt);
  if (!payload || typeof payload.factionId !== 'number') return null;

  return payload.factionId;
}

export async function getUserAuth(request: Request): Promise<{ id: number, name: string, factionId: number, position: string } | null> {
  const jwt = extractJwtFromCookie(request);
  if (!jwt) return null;

  const payload = await verifyJwt(jwt);
  if (
    !payload ||
    typeof payload.id !== 'number' ||
    typeof payload.factionId !== 'number' ||
    !payload.name ||
    !payload.position
  ) {
    return null;
  }

  return {
    id: payload.id,
    name: payload.name,
    factionId: payload.factionId,
    position: payload.position,
  };
}

