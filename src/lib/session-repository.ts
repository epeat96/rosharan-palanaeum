import type { Pool } from 'pg';
import type { ExpiredSessionSweep } from './session-cleanup';
import type { SessionRecord, SessionRepository } from './session-service';
import { SESSION_IDLE_MS } from './session-service';
const columns = `id, refresh_version::float8 AS "refreshVersion", token_hash AS "tokenHash", authority AS auth, credential,
 created_at::float8 AS "createdAt", expires_at::float8 AS "expiresAt", last_seen_at::float8 AS "lastSeenAt",
 verified_at::float8 AS "verifiedAt", revoked_at::float8 AS "revokedAt"`;
export function postgresSessionRepository(pool: Pick<Pool, 'query'>): SessionRepository & { purgeExpired(now: number): Promise<ExpiredSessionSweep> } {
  return {
    async purgeExpired(now) {
      // Bounded batches prevent abandoned/expired credentials lingering until a cookie is replayed.
      const result = await pool.query(`WITH candidates AS MATERIALIZED (
          SELECT id, revoked_at IS NULL AS newly_revoked,
            authority->'id' AS actor_id, authority->'factionId' AS faction_id
          FROM sessions WHERE credential IS NOT NULL
            AND (expires_at<=$1 OR last_seen_at<=$1-$2 OR revoked_at IS NOT NULL)
          ORDER BY expires_at LIMIT 1000 FOR UPDATE SKIP LOCKED
        ) UPDATE sessions s SET credential=NULL,revoked_at=COALESCE(s.revoked_at,$1)
        FROM candidates c WHERE s.id=c.id
        RETURNING c.newly_revoked, c.actor_id, c.faction_id`, [now,SESSION_IDLE_MS]);
      const primitiveId = (value: unknown): number | undefined =>
        typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
      return { cleaned: result.rowCount ?? 0, revoked: result.rows.filter(row => row.newly_revoked === true)
        .map(row => ({ actorId: primitiveId(row.actor_id), factionId: primitiveId(row.faction_id) })) };
    },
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
      // Refresh fences are allocated in PostgreSQL before upstream calls; stale responses cannot commit.
      const result = await pool.query<SessionRecord>(`UPDATE sessions SET
        last_seen_at=GREATEST(last_seen_at,COALESCE($2,last_seen_at)),
        authority=COALESCE($4::jsonb,authority),
        verified_at=GREATEST(verified_at,COALESCE($3,verified_at)), credential=COALESCE($5,credential)
        WHERE id=$1 AND revoked_at IS NULL AND expires_at>$6 AND last_seen_at>$6-$7 AND ($8::bigint IS NULL OR refresh_version=$8) RETURNING ${columns}`,
        [id,patch.lastSeenAt ?? null,patch.verifiedAt ?? null,patch.auth ? JSON.stringify(patch.auth) : null,patch.credential ?? null,now,SESSION_IDLE_MS,refreshVersion ?? null]);
      return result.rows[0] ?? null;
    },
    async revoke(id, now) { await pool.query('UPDATE sessions SET revoked_at=COALESCE(revoked_at,$2),credential=NULL WHERE id=$1', [id,now]); },
  };
}
