CREATE INDEX "advances_trip_id_position_idx" ON "advances" USING btree ("trip_id","position");--> statement-breakpoint
CREATE INDEX "expenses_trip_id_position_idx" ON "expenses" USING btree ("trip_id","position");--> statement-breakpoint
CREATE INDEX "expenses_position_idx" ON "expenses" USING btree ("position");--> statement-breakpoint
CREATE INDEX "fuel_loads_trip_id_position_idx" ON "fuel_loads" USING btree ("trip_id","position");