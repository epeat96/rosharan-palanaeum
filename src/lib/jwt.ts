import { SignJWT, jwtVerify } from 'jose';

// In production this should come from process.env.JWT_SECRET
let cachedSecret: Uint8Array | null = null;
function getSecret(): Uint8Array {
  if (!cachedSecret) {
    const secret = process.env.JWT_SECRET || 'rosharan-palanaeum-fallback-dev-secret-42';
    if (import.meta.env?.PROD && !process.env.JWT_SECRET) {
      console.warn('WARNING: JWT_SECRET environment variable is not set in production! Using fallback secret.');
    }
    cachedSecret = new TextEncoder().encode(secret);
  }
  return cachedSecret;
}

export interface AuthPayload {
  id: number;
  name: string;
  factionId: number;
  factionName?: string;
  position: string;
  [key: string]: any;
}

export async function signJwt(payload: AuthPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(getSecret());
}

export async function verifyJwt(token: string): Promise<AuthPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ['HS256'] });
    return payload as unknown as AuthPayload;
  } catch {
    return null;
  }
}
