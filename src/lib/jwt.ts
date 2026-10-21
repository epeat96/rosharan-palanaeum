import { SignJWT, jwtVerify } from 'jose';
import { jwtSecret } from '../../scripts/deployment-config.mjs';
import { isFamilyMember } from './permissions';
const production = process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true
  || !(process.env.NODE_ENV === 'development' || import.meta.env?.DEV === true);
const secret = new TextEncoder().encode(jwtSecret(process.env, production));
const issuer = 'rosharan-palanaeum', audience = 'rosharan-web';
export interface AuthPayload {
  id: number; name: string; factionId: number; factionName?: string; position: string;
  sid?: string; jti?: string; [key: string]: unknown;
}
export interface SessionPayload extends AuthPayload { sid: string; jti: string }
/** Compatibility signer; only tokens with server-issued sid/jti authenticate. Unknown fields never enter cookies. */
export async function signJwt(payload: AuthPayload): Promise<string> {
  const { id, name, factionId, position, sid, jti } = payload;
  return new SignJWT({ id, name, factionId, position, ...(sid ? { sid } : {}), ...(jti ? { jti } : {}) })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setIssuer(issuer).setAudience(audience)
    .setIssuedAt().setExpirationTime('7d').sign(secret);
}
export async function verifyJwt(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'], issuer, audience, requiredClaims: ['exp','iat','sid','jti'] });
    if (!isFamilyMember(payload) || typeof payload.sid !== 'string' || !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(payload.sid)
      || typeof payload.jti !== 'string' || !/^[\w-]{43}$/.test(payload.jti)
      || typeof payload.iat !== 'number' || typeof payload.exp !== 'number' || !Number.isSafeInteger(payload.iat)
      || !Number.isSafeInteger(payload.exp) || payload.iat > Math.floor(Date.now()/1000) || payload.exp - payload.iat > 604800) return null;
    return payload as SessionPayload;
  } catch { return null; }
}
