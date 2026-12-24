DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "trips") OR EXISTS (SELECT 1 FROM "expenses") THEN
		RAISE EXCEPTION 'Migration 0008_add_user_ownership requires empty "trips" and "expenses" tables, but existing rows were found';
	END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "user_id" text NOT NULL;
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "user_id" text NOT NULL;
--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "trips_user_id_idx" ON "trips" ("user_id");
--> statement-breakpoint
CREATE INDEX "expenses_user_id_idx" ON "expenses" ("user_id");
