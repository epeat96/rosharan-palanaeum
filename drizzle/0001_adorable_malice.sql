/* 
    Unfortunately in current drizzle-kit version we can't automatically get name for primary key.
    We are working on making it available!

    Meanwhile you can:
        1. Check pk name in your database, by running
            SELECT constraint_name FROM information_schema.table_constraints
            WHERE table_schema = 'public'
                AND table_name = 'reports'
                AND constraint_type = 'PRIMARY KEY';
        2. Uncomment code below and paste pk name manually
        
    Hope to release this update as soon as possible
*/

-- ALTER TABLE "reports" DROP CONSTRAINT "<constraint_name>";--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_name_faction_id_pk" PRIMARY KEY("name","faction_id");--> statement-breakpoint
ALTER TABLE "reports" ADD COLUMN "faction_id" bigint;