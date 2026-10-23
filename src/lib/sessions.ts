import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
import { recordSecurityEvent } from './security-events';
import { runSessionExpiryCleanup } from './session-cleanup';
import { sessionEncryptionKeys } from '../../scripts/deployment-config.mjs';
import { createCredentialCipher } from './session-credentials';
import { createSessionService } from './session-service';
import { postgresSessionRepository } from './session-repository';
import { fetchTornApi, registerTornKeyOwner, forgetTornKeyOwner } from './torn-api';
import { isFamilyMember, type UserAuth } from './permissions';
const production = process.env.NODE_ENV === 'production' || import.meta.env?.PROD === true
  || !(process.env.NODE_ENV === 'development' || import.meta.env?.DEV === true);
const cipher = createCredentialCipher(sessionEncryptionKeys(process.env, production));
/** Bounded upstream client; transient failures must not authorize from cached claims. */
async function validate(key: string): Promise<UserAuth | null> {
  const response = await fetchTornApi(`https://api.torn.com/v2/user?selections=basic,faction&key=${encodeURIComponent(key)}`, key);
  const data = await response.json().catch(() => null);
  if (response.status === 429 || data?.error?.code === 5) {
    const retry = response.headers.get('Retry-After');
    throw new RequestLimitError(retry && /^\d+$/.test(retry) ? Math.min(3600, Math.max(1, Number(retry))) : 60);
  }
  if (!response.ok || !data || (data.error && ![1,2,10,13,16].includes(data.error.code))) throw new UpstreamError('Session authority unavailable', 503);
  if (data.error) { forgetTornKeyOwner(key); return null; }
  const auth = { id: data.profile?.id, name: data.profile?.name, factionId: data.faction?.id, position: data.faction?.position };
  if (!isFamilyMember(auth)) return null;
  registerTornKeyOwner(key, auth.id); return auth;
}
// Lazy DB import avoids touching the database for anonymous or invalid-cookie requests.
const repository = {
  async insert(...args: Parameters<ReturnType<typeof postgresSessionRepository>['insert']>) { return (await repo()).insert(...args); },
  async get(...args: Parameters<ReturnType<typeof postgresSessionRepository>['get']>) { return (await repo()).get(...args); },
  async beginRefresh(...args: Parameters<ReturnType<typeof postgresSessionRepository>['beginRefresh']>) { return (await repo()).beginRefresh(...args); },
  async updateLive(...args: Parameters<ReturnType<typeof postgresSessionRepository>['updateLive']>) { return (await repo()).updateLive(...args); },
  async revoke(...args: Parameters<ReturnType<typeof postgresSessionRepository>['revoke']>) { return (await repo()).revoke(...args); },
};
let maintenance: ReturnType<typeof setInterval> | undefined;
async function repo() {
  const { getPool } = await import('./db');
  const store = postgresSessionRepository(getPool());
  if (!maintenance) {
    const cleanup = async () => {
      try { await runSessionExpiryCleanup(store, Date.now()); }
      catch { console.error('Expired session credential cleanup unavailable'); }
    };
    maintenance = setInterval(() => { void cleanup(); }, 60000);
    maintenance.unref();
    void cleanup();
  }
  return store;
}
export const sessionService = createSessionService({ repository, cipher, validate, record: recordSecurityEvent });
/** Internal worker accessor: handle is not a bearer token; exact trusted actor/faction required. */
export async function getSessionTornKey(sessionId: string, userId: number, factionId: number): Promise<string | null> {
  if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(sessionId) || !Number.isSafeInteger(userId) || !Number.isSafeInteger(factionId)) return null;
  return sessionService.credential(sessionId, userId, factionId);
}
