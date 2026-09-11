import { verifyJwt } from './jwt';

// Backwards-compatible empty Map exports to prevent breaking existing imports
export const keyToFactionCache = new Map<string, { factionId: number; expires: number }>();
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
  if (!payload) return null;

  return payload.factionId as number;
}

export async function getUserAuth(request: Request): Promise<{ id: number, name: string, factionId: number, position: string } | null> {
  const jwt = extractJwtFromCookie(request);
  if (!jwt) return null;

  const payload = await verifyJwt(jwt);
  if (!payload) return null;

  return {
    id: payload.id as number,
    name: payload.name as string,
    factionId: payload.factionId as number,
    position: payload.position as string,
  };
}
