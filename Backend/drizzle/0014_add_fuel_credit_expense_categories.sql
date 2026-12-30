ALTER TABLE "fuel_loads" ADD COLUMN IF NOT EXISTS "fuel_date" text;
--> statement-breakpoint
ALTER TABLE "fuel_loads" ADD COLUMN IF NOT EXISTS "fuel_guide" text;
--> statement-breakpoint
ALTER TABLE "fuel_loads" ADD COLUMN IF NOT EXISTS "credit_paid" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE "fuel_loads" ADD COLUMN IF NOT EXISTS "credit_paid_at" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "fuel_loads_trip_id_fuel_guide_unique_idx" ON "fuel_loads" ("trip_id", lower(btrim("fuel_guide"))) WHERE "fuel_guide" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fuel_loads_credit_idx" ON "fuel_loads" ("trip_id", "payment_method", "credit_paid", "fuel_date");
--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT IF EXISTS "expenses_category_check";
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_check" CHECK ("category" IN ('toll', 'parts', 'food', 'fares', 'other', 'fuel'));
