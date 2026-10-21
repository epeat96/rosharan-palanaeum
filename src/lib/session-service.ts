import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { isFamilyMember, type UserAuth } from './permissions';
import type { SecurityEvent } from './security-events';
import type { CredentialCipher } from './session-credentials';
export const SESSION_ABSOLUTE_MS = 7 * 86400000;
export const SESSION_IDLE_MS = 12 * 3600000;
export const AUTHORITY_REFRESH_MS = 5 * 60000;
export interface SessionRecord {
  id: string; tokenHash: string; auth: UserAuth; credential: string | null;
  refreshVersion: number; createdAt: number; expiresAt: number; lastSeenAt: number; verifiedAt: number; revokedAt: number | null;
}
export interface SessionRepository {
  insert(row: SessionRecord): Promise<void>;
  get(id: string): Promise<SessionRecord | null>;
  beginRefresh(id: string, now: number): Promise<SessionRecord | null>;
  updateLive(id: string, patch: Partial<Pick<SessionRecord, 'auth'|'credential'|'lastSeenAt'|'verifiedAt'>>, now: number, refreshVersion?: number): Promise<SessionRecord | null>;
  revoke(id: string, now: number): Promise<void>;
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function matches(value: string, stored: string) {
  const expected = Buffer.from(stored, 'hex'), actual = Buffer.from(hash(value), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export function createSessionService(deps: { repository: SessionRepository; cipher: CredentialCipher;
  validate(key: string): Promise<UserAuth | null>; now?: () => number; record?: (event: SecurityEvent) => Promise<void> }) {
  const { repository, cipher } = deps, now = deps.now ?? Date.now;
  const binding = (row: SessionRecord) => `${row.id}:${row.auth.id}`;
  async function event(row: SessionRecord, action: 'refresh'|'revoke', outcome: 'success'|'denied'|'failure', requestId?: string) {
    await deps.record?.({ event: 'auth', action, outcome, actorId: row.auth.id, factionId: row.auth.factionId, requestId, scope: { type: 'session' } });
  }
  async function revokeRow(row: SessionRecord, requestId?: string) {
    try { await repository.revoke(row.id, now()); }
    catch (error) { await event(row, 'revoke', 'failure', requestId); throw error; }
    await event(row, 'revoke', 'success', requestId);
  }
  async function live(id: string, tokenId: string | null, fresh: boolean, touch: boolean, requestId?: string) {
    let row = await repository.get(id); const at = now();
    if (!row || (tokenId !== null && !matches(tokenId, row.tokenHash))) return null;
    if (row.revokedAt !== null || row.expiresAt <= at || row.lastSeenAt + SESSION_IDLE_MS <= at || !row.credential || !isFamilyMember(row.auth)) {
      if (row.revokedAt === null) await revokeRow(row, requestId);
      return null;
    }
    let decrypted;
    try { decrypted = cipher.decrypt(row.credential, binding(row)); }
    catch { await revokeRow(row, requestId); return null; }
    const patch: Partial<SessionRecord> = touch ? { lastSeenAt: at } : {};
    const refreshing = fresh || row.verifiedAt + AUTHORITY_REFRESH_MS <= at;
    let refreshVersion: number | undefined;
    if (refreshing) {
      const reservedIdentity = row;
      try { row = await repository.beginRefresh(id, now()); }
      catch (error) { await event(reservedIdentity, 'refresh', 'failure', requestId); throw error; }
      if (!row) return null;
      refreshVersion = row.refreshVersion;
      let auth: UserAuth | null;
      try { auth = await deps.validate(decrypted.key); } catch { await event(row, 'refresh', 'failure', requestId); return null; }
      if (!isFamilyMember(auth) || auth.id !== row.auth.id || auth.factionId !== row.auth.factionId) {
        await event(row, 'refresh', 'denied', requestId); await revokeRow(row, requestId); return null;
      }
      patch.auth = auth; patch.verifiedAt = at;
    }
    if (decrypted.needsRotation) patch.credential = cipher.encrypt(decrypted.key, binding(row));
    // Conditional update rechecks revocation/expiry after network validation and prevents resurrection.
    const before = row;
    try { row = await repository.updateLive(id, patch, now(), refreshVersion); }
    catch (error) { if (refreshing) await event(before, 'refresh', 'failure', requestId); throw error; }
    if (refreshing) await event(before, 'refresh', row ? 'success' : 'denied', requestId);
    return row ? { id: row.id, auth: row.auth, key: decrypted.key } : null;
  }
  return {
    async create(auth: UserAuth, key: string) {
      if (!isFamilyMember(auth)) throw new Error('Invalid session authority');
      const at = now(), id = randomUUID(), tokenId = randomBytes(32).toString('base64url');
      const row: SessionRecord = { id, tokenHash: hash(tokenId), auth, credential: null,
        refreshVersion: 0, createdAt: at, expiresAt: at + SESSION_ABSOLUTE_MS, lastSeenAt: at, verifiedAt: at, revokedAt: null };
      row.credential = cipher.encrypt(key, binding(row)); await repository.insert(row);
      return { id, tokenId, expiresAt: row.expiresAt };
    },
    resolve: (id: string, tokenId: string, fresh = false, requestId?: string) => live(id, tokenId, fresh, true, requestId),
    async revoke(id: string, tokenId: string, requestId?: string) {
      const row = await repository.get(id);
      if (row && row.revokedAt === null && matches(tokenId, row.tokenHash)) await revokeRow(row, requestId);
    },
    /** Jobs never extend browser idle lifetime, and membership is bounded by the same refresh policy. */
    async credential(id: string, userId: number, factionId: number) {
      const record = await repository.get(id);
      if (!record || record.auth.id !== userId || record.auth.factionId !== factionId) return null;
      const session = await live(id, null, false, false);
      return session?.key ?? null;
    },
  };
}
