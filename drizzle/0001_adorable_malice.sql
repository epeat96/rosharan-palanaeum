-- Existing reports require an operator-reviewed faction_id backfill before this
-- migration. There is no safe faction default; the deployment command fails
-- early with recovery instructions when legacy reports lack this mapping.
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "faction_id" bigint;
--> statement-breakpoint
ALTER TABLE "reports" DROP CONSTRAINT "reports_pkey";
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_name_faction_id_pk" PRIMARY KEY("name","faction_id");
