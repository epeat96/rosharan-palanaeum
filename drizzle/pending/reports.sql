-- Proposal for coordinator consolidation; no migration metadata generated.
ALTER TABLE reports ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX reports_id_unique ON reports(id);
ALTER TABLE reports ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE reports ADD COLUMN updated_at bigint;
ALTER TABLE reports ADD COLUMN created_by bigint;
ALTER TABLE reports ADD COLUMN updated_by bigint;
ALTER TABLE reports ADD COLUMN archived_at bigint;
ALTER TABLE reports ADD COLUMN parent_id uuid;
ALTER TABLE reports ADD COLUMN snapshot_trust text NOT NULL DEFAULT 'legacy-unverified';
ALTER TABLE reports ADD COLUMN versions jsonb NOT NULL DEFAULT '[]'::jsonb;
UPDATE reports SET updated_at = created_at;
-- Legacy arbitrary JSON must never acquire payout trust through a spoofed field.
UPDATE reports SET data = jsonb_set(data, '{provenance}', '{"version":1,"trust":"legacy-unverified"}'::jsonb, true) WHERE jsonb_typeof(data) = 'object';
CREATE INDEX reports_faction_history ON reports(faction_id, updated_at DESC, id);
CREATE INDEX reports_faction_name ON reports(faction_id, lower(name));
ALTER TABLE reports ADD CONSTRAINT reports_revision_positive CHECK (revision > 0);
ALTER TABLE reports ADD CONSTRAINT reports_trust_allowed CHECK (snapshot_trust IN ('legacy-unverified','server-generated'));
ALTER TABLE reports ADD CONSTRAINT reports_versions_array CHECK (jsonb_typeof(versions) = 'array');
