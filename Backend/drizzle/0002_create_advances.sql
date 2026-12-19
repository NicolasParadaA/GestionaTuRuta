CREATE TABLE "advances" (
	"trip_id" text NOT NULL,
	"id" text NOT NULL,
	"position" integer NOT NULL,
	"date" text NOT NULL,
	"concept" text NOT NULL,
	"amount" double precision,
	CONSTRAINT "advances_trip_id_id_pk" PRIMARY KEY("trip_id","id")
);
--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE cascade ON UPDATE no action;
