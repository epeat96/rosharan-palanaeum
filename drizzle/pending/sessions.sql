-- Coordinator consolidates this proposal into the final migration; never apply to a user DB.
CREATE TABLE sessions (
 id uuid PRIMARY KEY,
 refresh_version bigint NOT NULL DEFAULT 0,
 token_hash text NOT NULL UNIQUE,
 authority jsonb NOT NULL,
 credential text,
 created_at bigint NOT NULL,
 expires_at bigint NOT NULL,
 last_seen_at bigint NOT NULL,
 verified_at bigint NOT NULL,
 revoked_at bigint
);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);
