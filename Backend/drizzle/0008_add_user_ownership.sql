DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM "trips") OR EXISTS (SELECT 1 FROM "expenses") THEN
		INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role", "banned", "ban_reason", "created_at", "updated_at")
		VALUES ('legacy-fleet-owner', 'Datos anteriores', 'legacy-fleet-owner@legacy.invalid', true, 'user', true, 'Pending assignment to initial administrator', now(), now())
		ON CONFLICT ("id") DO NOTHING;
	END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "user_id" text;
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "user_id" text;
--> statement-breakpoint
UPDATE "trips" SET "user_id" = 'legacy-fleet-owner' WHERE "user_id" IS NULL;
--> statement-breakpoint
UPDATE "expenses" SET "user_id" = 'legacy-fleet-owner' WHERE "user_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "trips" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_user_id_auth_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth_users"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "trips_user_id_idx" ON "trips" ("user_id");
--> statement-breakpoint
CREATE INDEX "expenses_user_id_idx" ON "expenses" ("user_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "transfer_legacy_fleet_to_initial_admin"()
RETURNS trigger AS $$
BEGIN
	IF NEW."provider_id" = 'credential'
		AND EXISTS (
			SELECT 1 FROM "auth_users"
			WHERE "id" = NEW."user_id" AND "role" = 'admin'
		)
		AND EXISTS (
			SELECT 1 FROM "auth_users"
			WHERE "id" = 'legacy-fleet-owner'
		) THEN
		UPDATE "trips" SET "user_id" = NEW."user_id" WHERE "user_id" = 'legacy-fleet-owner';
		UPDATE "expenses" SET "user_id" = NEW."user_id" WHERE "user_id" = 'legacy-fleet-owner';
		DELETE FROM "auth_users" WHERE "id" = 'legacy-fleet-owner';
	END IF;
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "auth_accounts_transfer_legacy_fleet" ON "auth_accounts";
--> statement-breakpoint
CREATE TRIGGER "auth_accounts_transfer_legacy_fleet"
AFTER INSERT ON "auth_accounts"
FOR EACH ROW
EXECUTE FUNCTION "transfer_legacy_fleet_to_initial_admin"();
