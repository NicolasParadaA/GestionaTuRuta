ALTER TABLE "advances" ADD COLUMN IF NOT EXISTS "category" text;
--> statement-breakpoint
ALTER TABLE "advances" DROP CONSTRAINT IF EXISTS "advances_category_check";
--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_category_check" CHECK ("category" IS NULL OR "category" IN ('toll', 'parts', 'food', 'fares', 'other'));
