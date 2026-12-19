CREATE TABLE "expenses" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_id" text,
	"position" integer NOT NULL,
	"date" text NOT NULL,
	"concept" text NOT NULL,
	"amount" double precision,
	"category" text NOT NULL,
	"needs_review" boolean NOT NULL
);
