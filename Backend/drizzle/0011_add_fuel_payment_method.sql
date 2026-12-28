ALTER TABLE "fuel_loads" ADD COLUMN "payment_method" text;
--> statement-breakpoint
WITH "legacy_fuel" AS (
	SELECT
		e."id",
		e."trip_id",
		e."amount",
		COALESCE((
			SELECT MAX(fl."position")
			FROM "fuel_loads" fl
			WHERE fl."trip_id" = e."trip_id"
		), -1) + ROW_NUMBER() OVER (
			PARTITION BY e."trip_id"
			ORDER BY e."position", e."id"
		) AS "position"
	FROM "expenses" e
	WHERE e."category" = 'fuel'
		AND e."trip_id" IS NOT NULL
		AND e."deleted_at" IS NULL
		AND EXISTS (SELECT 1 FROM "trips" t WHERE t."id" = e."trip_id")
),
"inserted_fuel" AS (
	INSERT INTO "fuel_loads" ("trip_id", "id", "position", "odometer", "liters", "amount", "payment_method")
	SELECT "trip_id", 'legacy-expense-' || "id", "position", NULL, NULL, "amount", NULL
	FROM "legacy_fuel"
	ON CONFLICT ("trip_id", "id") DO NOTHING
	RETURNING "trip_id", "id"
)
DELETE FROM "expenses" e
USING "inserted_fuel" i
WHERE e."category" = 'fuel'
	AND e."deleted_at" IS NULL
	AND e."trip_id" = i."trip_id"
	AND i."id" = 'legacy-expense-' || e."id";
--> statement-breakpoint
