import { doublePrecision, pgTable, text } from 'drizzle-orm/pg-core'

/**
 * Fletes guardados por el conductor.
 *
 * Cada campo del dominio se guarda con el nombre en snake_case de PostgreSQL y
 * se lee con su nombre camelCase de TypeScript. Los textos admiten `''` porque
 * el dominio tolera campos vacíos; los números admiten `null` mientras falten.
 */
export const trips = pgTable('trips', {
  id: text('id').primaryKey(),
  updatedAt: text('updated_at').notNull(),
  date: text('date').notNull(),
  guide: text('guide').notNull(),
  origin: text('origin').notNull(),
  destination: text('destination').notNull(),
  product: text('product').notNull(),
  weight: doublePrecision('weight'),
  startOdometer: doublePrecision('start_odometer'),
  endOdometer: doublePrecision('end_odometer'),
  departure: text('departure').notNull(),
  arrival: text('arrival').notNull(),
  notes: text('notes').notNull(),
})
