-- Integrator: merge with consolidated schema migration; do not apply to a live DB during development.
CREATE TABLE import_jobs (
  id uuid PRIMARY KEY, session_id text NOT NULL, user_id bigint NOT NULL, faction_id bigint NOT NULL,
  range_from bigint NOT NULL, range_to bigint NOT NULL, status text NOT NULL,
  stages jsonb NOT NULL, cancel_requested boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL, updated_at bigint NOT NULL,
  lease_token uuid, lease_until bigint, worker_id text,
  CHECK (range_from > 0 AND range_to > range_from AND range_to-range_from <= 2678400),
  CHECK (status IN ('queued','running','completed','failed','cancelled'))
);
CREATE UNIQUE INDEX import_jobs_active_session ON import_jobs(session_id,faction_id) WHERE status IN ('queued','running');
CREATE INDEX import_jobs_claim ON import_jobs(status,lease_until,created_at);
CREATE INDEX import_jobs_owner ON import_jobs(session_id,user_id,faction_id,created_at DESC);
CREATE TABLE import_faction_state(faction_id bigint PRIMARY KEY, revision bigint NOT NULL DEFAULT 0);
CREATE TABLE import_ownership (
  kind text NOT NULL CHECK (kind IN ('attacks','revives')), event_id bigint NOT NULL,
  faction_id bigint NOT NULL, event_time bigint NOT NULL,
  PRIMARY KEY(kind,event_id,faction_id)
);
CREATE INDEX import_ownership_scope ON import_ownership(faction_id,kind,event_time);
-- Legacy ingestion provenance is unknowable. Protect even when subsequently reimported.
CREATE TABLE import_legacy_retention(kind text NOT NULL CHECK(kind IN ('attacks','revives')),event_id bigint NOT NULL,PRIMARY KEY(kind,event_id));
INSERT INTO import_legacy_retention SELECT 'attacks',id FROM attacks ON CONFLICT DO NOTHING;
INSERT INTO import_legacy_retention SELECT 'revives',id FROM revives ON CONFLICT DO NOTHING;
CREATE TABLE import_clear_previews(
  id uuid PRIMARY KEY,session_id text NOT NULL,user_id bigint NOT NULL,faction_id bigint NOT NULL,
  range_from bigint NOT NULL,range_to bigint NOT NULL,revision bigint NOT NULL,
  counts jsonb NOT NULL,expires_at bigint NOT NULL
);
