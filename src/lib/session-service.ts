import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { RequestLimitError } from './request-limits';
import { UpstreamError } from './upstream-fetch';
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
  // Share a proof only while its request wave still has unfinished durable checks.
  // Each caller checks its own token and commits through the durable version fence.
  // The last caller removes the wave; the next fresh request proves membership again.
  const refreshes = new Map<string, { keyHash: string; tokenHash: string; users: number;
    pending: Promise<{ auth: UserAuth; refreshVersion: number; verifiedAt: number } | null> }>();
  function refresh(row: SessionRecord, key: string, requestId?: string) {
    const existing = refreshes.get(row.id);
    if (existing && existing.keyHash === hash(key) && existing.tokenHash === row.tokenHash) {
      existing.users++; return existing;
    }
    const pending = (async () => {
      let reserved: SessionRecord | null;
      try { reserved = await repository.beginRefresh(row.id, now()); }
      catch (error) { await event(row, 'refresh', 'failure', requestId); throw error; }
      if (!reserved) return null;
      const verifiedAt = now();
      let auth: UserAuth | null;
      try { auth = await deps.validate(key); }
      catch (error) {
        await event(reserved, 'refresh', 'failure', requestId);
        if (error instanceof RequestLimitError || error instanceof UpstreamError) throw error;
        return null;
      }
      if (!isFamilyMember(auth) || auth.id !== reserved.auth.id || auth.factionId !== reserved.auth.factionId) {
        await event(reserved, 'refresh', 'denied', requestId); await revokeRow(reserved, requestId); return null;
      }
      return { auth, refreshVersion: reserved.refreshVersion, verifiedAt };
    })();
    const entry = { keyHash: hash(key), tokenHash: row.tokenHash, users: 1, pending };
    refreshes.set(row.id, entry);
    return entry;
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
    const refreshing = fresh || refreshes.has(id) || row.verifiedAt + AUTHORITY_REFRESH_MS <= at;
    let wave: ReturnType<typeof refresh> | undefined;
    try {
      let refreshVersion: number | undefined;
      if (refreshing) {
        wave = refresh(row, decrypted.key, requestId);
        const proof = await wave.pending;
        if (!proof) return null;
        refreshVersion = proof.refreshVersion;
        patch.auth = proof.auth; patch.verifiedAt = proof.verifiedAt;
      }
      if (decrypted.needsRotation) patch.credential = cipher.encrypt(decrypted.key, binding(row));
      // Every caller rechecks revocation/expiry and the durable refresh fence.
      const before = row;
      try { row = await repository.updateLive(id, patch, now(), refreshVersion); }
      catch (error) { if (refreshing) await event(before, 'refresh', 'failure', requestId); throw error; }
      if (refreshing) await event(before, 'refresh', row ? 'success' : 'denied', requestId);
      return row ? { id: row.id, auth: row.auth, key: decrypted.key } : null;
    } finally {
      if (wave && --wave.users === 0 && refreshes.get(id) === wave) refreshes.delete(id);
    }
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
