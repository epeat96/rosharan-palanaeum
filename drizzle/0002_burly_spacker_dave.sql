CREATE TABLE "guides" (
	"slug" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"author" text NOT NULL,
	"pubDate" bigint NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb,
	"featured" boolean DEFAULT false,
	"content" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" bigint PRIMARY KEY NOT NULL,
	"faction_id" bigint,
	"name" text,
	"can_edit_guides" boolean DEFAULT false
);
--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "faction_id" SET NOT NULL;