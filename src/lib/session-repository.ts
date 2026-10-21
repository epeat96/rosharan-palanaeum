import type { Pool } from 'pg';
import type { SessionRecord, SessionRepository } from './session-service';
import { SESSION_IDLE_MS } from './session-service';
const columns = `id, refresh_version::float8 AS "refreshVersion", token_hash AS "tokenHash", authority AS auth, credential,
 created_at::float8 AS "createdAt", expires_at::float8 AS "expiresAt", last_seen_at::float8 AS "lastSeenAt",
 verified_at::float8 AS "verifiedAt", revoked_at::float8 AS "revokedAt"`;
export function postgresSessionRepository(pool: Pick<Pool, 'query'>): SessionRepository {
  return {
    async insert(row) {
      await pool.query(`INSERT INTO sessions (id,token_hash,authority,credential,created_at,expires_at,last_seen_at,verified_at,revoked_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [row.id,row.tokenHash,row.auth,row.credential,row.createdAt,row.expiresAt,row.lastSeenAt,row.verifiedAt,row.revokedAt]);
    },
    async get(id) { return (await pool.query<SessionRecord>(`SELECT ${columns} FROM sessions WHERE id=$1`, [id])).rows[0] ?? null; },
    async beginRefresh(id, now) {
      return (await pool.query<SessionRecord>(`UPDATE sessions SET refresh_version=refresh_version+1
        WHERE id=$1 AND revoked_at IS NULL AND expires_at>$2 AND last_seen_at>$2-$3 RETURNING ${columns}`,
        [id,now,SESSION_IDLE_MS])).rows[0] ?? null;
    },
    async updateLive(id, patch, now, refreshVersion) {
      // Monotonic authority timestamps stop slower upstream responses overwriting newer validation.
      const result = await pool.query<SessionRecord>(`UPDATE sessions SET
        last_seen_at=GREATEST(last_seen_at,COALESCE($2,last_seen_at)),
        authority=CASE WHEN $3::bigint IS NOT NULL AND verified_at <= $3 THEN $4::jsonb ELSE authority END,
        verified_at=GREATEST(verified_at,COALESCE($3,verified_at)), credential=COALESCE($5,credential)
        WHERE id=$1 AND revoked_at IS NULL AND expires_at>$6 AND last_seen_at>$6-$7 AND ($8::bigint IS NULL OR refresh_version=$8) RETURNING ${columns}`,
        [id,patch.lastSeenAt ?? null,patch.verifiedAt ?? null,patch.auth ? JSON.stringify(patch.auth) : null,patch.credential ?? null,now,SESSION_IDLE_MS,refreshVersion ?? null]);
      return result.rows[0] ?? null;
    },
    async revoke(id, now) { await pool.query('UPDATE sessions SET revoked_at=COALESCE(revoked_at,$2),credential=NULL WHERE id=$1', [id,now]); },
  };
}
