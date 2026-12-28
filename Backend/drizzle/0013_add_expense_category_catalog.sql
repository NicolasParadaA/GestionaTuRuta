UPDATE "expenses"
SET "category" = 'other'
WHERE "category" NOT IN ('toll', 'parts', 'food', 'other', 'fuel');
--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'expenses_category_check'
			AND conrelid = 'expenses'::regclass
	) THEN
		ALTER TABLE "expenses"
			ADD CONSTRAINT "expenses_category_check"
			CHECK ("category" IN ('toll', 'parts', 'food', 'other', 'fuel'));
	END IF;
END $$;
