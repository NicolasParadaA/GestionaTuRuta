DROP TRIGGER IF EXISTS "auth_accounts_transfer_legacy_fleet" ON "auth_accounts";
--> statement-breakpoint
DROP FUNCTION IF EXISTS "transfer_legacy_fleet_to_initial_admin"();
--> statement-breakpoint
UPDATE "auth_users"
SET "ban_reason" = 'Pending explicit fleet assignment'
WHERE "id" = 'legacy-fleet-owner';
