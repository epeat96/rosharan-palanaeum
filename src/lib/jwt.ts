import { SignJWT, jwtVerify } from 'jose';
import { jwtSecret } from '../../scripts/deployment-config.mjs';

// Validate when the module loads, before any handler can serve authentication.
const production = process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true
  || !(process.env.NODE_ENV === 'development' || import.meta.env?.DEV === true);
const cachedSecret = new TextEncoder().encode(jwtSecret(process.env, production));
function getSecret(): Uint8Array {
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
