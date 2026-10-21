-- Consolidate into the coordinator-owned migration; do not run against user data.
-- Legacy publication author/date remain authoritative. No historical editor is invented.
ALTER TABLE guides ADD COLUMN revision integer NOT NULL DEFAULT 1;
ALTER TABLE guides ADD COLUMN updated_at bigint;
ALTER TABLE guides ADD COLUMN updated_by bigint;
ALTER TABLE guides ADD COLUMN updated_by_name text;
