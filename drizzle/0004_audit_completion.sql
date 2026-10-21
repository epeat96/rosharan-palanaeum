CREATE TABLE "import_clear_previews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"user_id" bigint NOT NULL,
	"faction_id" bigint NOT NULL,
	"range_from" bigint NOT NULL,
	"range_to" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"counts" jsonb NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_faction_state" (
	"faction_id" bigint PRIMARY KEY NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" text NOT NULL,
	"user_id" bigint NOT NULL,
	"faction_id" bigint NOT NULL,
	"range_from" bigint NOT NULL,
	"range_to" bigint NOT NULL,
	"status" text NOT NULL,
	"stages" jsonb NOT NULL,
	"cancel_requested" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"lease_token" uuid,
	"lease_until" bigint,
	"worker_id" text,
	CONSTRAINT "import_jobs_range" CHECK ("import_jobs"."range_from">0 and "import_jobs"."range_to">"import_jobs"."range_from" and "import_jobs"."range_to"-"import_jobs"."range_from"<=2678400),
	CONSTRAINT "import_jobs_status" CHECK ("import_jobs"."status" in ('queued','running','completed','failed','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "import_legacy_retention" (
	"kind" text NOT NULL,
	"event_id" bigint NOT NULL,
	CONSTRAINT "import_legacy_retention_kind_event_id_pk" PRIMARY KEY("kind","event_id"),
	CONSTRAINT "import_legacy_kind" CHECK ("import_legacy_retention"."kind" in ('attacks','revives'))
);
--> statement-breakpoint
CREATE TABLE "import_ownership" (
	"kind" text NOT NULL,
	"event_id" bigint NOT NULL,
	"faction_id" bigint NOT NULL,
	"event_time" bigint NOT NULL,
	CONSTRAINT "import_ownership_kind_event_id_faction_id_pk" PRIMARY KEY("kind","event_id","faction_id"),
	CONSTRAINT "import_ownership_kind" CHECK ("import_ownership"."kind" in ('attacks','revives'))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"refresh_version" bigint DEFAULT 0 NOT NULL,
	"token_hash" text NOT NULL,
	"authority" jsonb NOT NULL,
	"credential" text,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"last_seen_at" bigint NOT NULL,
	"verified_at" bigint NOT NULL,
	"revoked_at" bigint,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "torn_shared_aliases" (
	"key_hash" text PRIMARY KEY NOT NULL,
	"owner_id" bigint NOT NULL,
	"touched_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "torn_shared_cooldowns" (
	"identity" text PRIMARY KEY NOT NULL,
	"until_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "torn_shared_reservations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key_hash" text NOT NULL,
	"owner_id" bigint,
	"was_bootstrap" boolean NOT NULL,
	"requested_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guides" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "guides" ADD COLUMN "updated_at" bigint;--> statement-breakpoint
ALTER TABLE "guides" ADD COLUMN "updated_by" bigint;--> statement-breakpoint
ALTER TABLE "guides" ADD COLUMN "updated_by_name" text;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "updated_at" bigint;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "created_by" bigint;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "updated_by" bigint;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "archived_at" bigint;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "snapshot_trust" text DEFAULT 'legacy-unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "versions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "import_jobs_active_session" ON "import_jobs" USING btree ("session_id","faction_id") WHERE "import_jobs"."status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "import_jobs_claim" ON "import_jobs" USING btree ("status","lease_until","created_at");--> statement-breakpoint
CREATE INDEX "import_jobs_owner" ON "import_jobs" USING btree ("session_id","user_id","faction_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "import_ownership_scope" ON "import_ownership" USING btree ("faction_id","kind","event_time");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "torn_shared_reservations_time" ON "torn_shared_reservations" USING btree ("requested_at");--> statement-breakpoint
CREATE INDEX "torn_shared_reservations_owner" ON "torn_shared_reservations" USING btree ("owner_id","requested_at");--> statement-breakpoint
CREATE INDEX "torn_shared_reservations_key" ON "torn_shared_reservations" USING btree ("key_hash","requested_at");--> statement-breakpoint
CREATE INDEX "attacks_attacker_time_id_idx" ON "attacks" USING btree ("attacker_faction_id","started","id");--> statement-breakpoint
CREATE INDEX "attacks_defender_time_id_idx" ON "attacks" USING btree ("defender_faction_id","started","id");--> statement-breakpoint
CREATE INDEX "reports_faction_history" ON "reports" USING btree ("faction_id","updated_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "reports_faction_name" ON "reports" USING btree ("faction_id",lower("name"));--> statement-breakpoint
CREATE INDEX "revives_faction_time_id_idx" ON "revives" USING btree ("reviver_faction_id","timestamp","id");--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_id_unique" UNIQUE("id");--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_revision_positive" CHECK ("reports"."revision" > 0);--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_trust_allowed" CHECK ("reports"."snapshot_trust" IN ('legacy-unverified', 'server-generated'));--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_versions_array" CHECK (jsonb_typeof("reports"."versions") = 'array');--> statement-breakpoint
-- Owner DML proposals: conservatively retain every pre-ledger raw event. Participant
-- faction is not ingestion provenance, so no faction ownership is invented.
INSERT INTO "import_legacy_retention" (kind, event_id) SELECT 'attacks', id FROM attacks ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "import_legacy_retention" (kind, event_id) SELECT 'revives', id FROM revives ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Existing publication time remains authoritative; historical editors stay unknown.
UPDATE reports SET updated_at = created_at;
--> statement-breakpoint
-- Preserve every snapshot/payout field except an untrusted client provenance claim.
UPDATE reports SET data = jsonb_set(data, '{provenance}', '{"version":1,"trust":"legacy-unverified"}'::jsonb, true) WHERE jsonb_typeof(data) = 'object';
