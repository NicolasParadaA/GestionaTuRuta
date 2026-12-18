CREATE TABLE "trips" (
	"id" text PRIMARY KEY NOT NULL,
	"updated_at" text NOT NULL,
	"date" text NOT NULL,
	"guide" text NOT NULL,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"product" text NOT NULL,
	"weight" double precision,
	"start_odometer" double precision,
	"end_odometer" double precision,
	"departure" text NOT NULL,
	"arrival" text NOT NULL,
	"notes" text NOT NULL
);
