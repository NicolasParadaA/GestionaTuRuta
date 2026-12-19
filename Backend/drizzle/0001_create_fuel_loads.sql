CREATE TABLE "fuel_loads" (
	"trip_id" text NOT NULL,
	"id" text NOT NULL,
	"position" integer NOT NULL,
	"odometer" double precision,
	"liters" double precision,
	"amount" double precision,
	CONSTRAINT "fuel_loads_trip_id_id_pk" PRIMARY KEY("trip_id","id")
);
--> statement-breakpoint
ALTER TABLE "fuel_loads" ADD CONSTRAINT "fuel_loads_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE cascade ON UPDATE no action;