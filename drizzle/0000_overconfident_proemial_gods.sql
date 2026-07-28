CREATE TABLE "attacks" (
	"id" bigint PRIMARY KEY NOT NULL,
	"code" text,
	"started" bigint,
	"ended" bigint,
	"attacker_id" bigint,
	"attacker_name" text,
	"attacker_level" integer,
	"attacker_faction_id" bigint,
	"attacker_faction_name" text,
	"defender_id" bigint,
	"defender_name" text,
	"defender_level" integer,
	"defender_faction_id" bigint,
	"defender_faction_name" text,
	"result" text,
	"respect_gain" double precision,
	"respect_loss" double precision,
	"chain" integer,
	"is_interrupted" boolean DEFAULT false,
	"is_stealthed" boolean DEFAULT false,
	"is_raid" boolean DEFAULT false,
	"is_ranked_war" boolean DEFAULT false,
	"mod_fair_fight" double precision,
	"mod_war" double precision,
	"mod_retaliation" double precision,
	"mod_group" double precision,
	"mod_overseas" double precision,
	"mod_chain" double precision,
	"mod_warlord" double precision,
	"finishing_hit_effects" jsonb DEFAULT '[]'
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"name" text PRIMARY KEY NOT NULL,
	"created_at" bigint,
	"data" jsonb
);
--> statement-breakpoint
CREATE TABLE "revives" (
	"id" bigint PRIMARY KEY NOT NULL,
	"timestamp" bigint,
	"reviver_id" bigint,
	"reviver_name" text,
	"reviver_faction_id" bigint,
	"reviver_faction_name" text,
	"reviver_skill" double precision,
	"target_id" bigint,
	"target_name" text,
	"target_faction_id" bigint,
	"target_faction_name" text,
	"target_hospital_reason" text,
	"target_early_discharge" boolean DEFAULT false,
	"target_last_action" bigint,
	"target_online_status" text,
	"success_chance" double precision,
	"result" text
);
