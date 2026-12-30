import { sql } from 'drizzle-orm'
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { authUsers } from '../auth/index.js'
import type { AdvanceCategory } from './validation.js'
import type { FuelPaymentMethod } from './validation.js'

/**
 * Fletes guardados por el conductor.
 *
 * Cada campo del dominio se guarda con el nombre en snake_case de PostgreSQL y
 * se lee con su nombre camelCase de TypeScript. Los textos admiten `''` porque
 * el dominio tolera campos vacíos; los números admiten `null` mientras falten.
 */
export const trips = pgTable(
  'trips',
  {
    id: text('id').primaryKey(),
    updatedAt: text('updated_at').notNull(),
    date: text('date').notNull(),
    deliveryDate: text('delivery_date'),
    freightValue: doublePrecision('freight_value'),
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
    finished: boolean('finished').notNull().default(false),
    deletedAt: text('deleted_at'),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'restrict' }),
  },
  (table) => [index('trips_user_id_idx').on(table.userId)],
)

/**
 * Cargas de combustible de un flete, ordenadas por `position`.
 *
 * Cada fila pertenece a un único flete (se borra en cascada con él) y su `id`
 * es el identificador del cliente, único dentro del viaje: por eso la clave
 * primaria es la pareja (`trip_id`, `id`). Los tres valores admiten `null`
 * mientras la carga esté incompleta. `payment_method` es nullable para cargas
 * históricas y usa los ids canónicos de `FuelPaymentMethod`. `fuel_date` y
 * `fuel_guide` también admiten NULL histórico; la guía es única por flete sin
 * distinguir mayúsculas ni espacios exteriores. `credit_paid` y `credit_paid_at`
 * guardan el estado de pago de los créditos Shell/Copec.
 */
export const fuelLoads = pgTable(
  'fuel_loads',
  {
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    position: integer('position').notNull(),
    odometer: doublePrecision('odometer'),
    liters: doublePrecision('liters'),
    amount: doublePrecision('amount'),
    paymentMethod: text('payment_method').$type<FuelPaymentMethod>(),
    fuelDate: text('fuel_date'),
    fuelGuide: text('fuel_guide'),
    creditPaid: boolean('credit_paid').notNull().default(false),
    creditPaidAt: text('credit_paid_at'),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.id] }),
    index('fuel_loads_trip_id_position_idx').on(table.tripId, table.position),
    index('fuel_loads_credit_idx').on(
      table.tripId,
      table.paymentMethod,
      table.creditPaid,
      table.fuelDate,
    ),
    uniqueIndex('fuel_loads_trip_id_fuel_guide_unique_idx')
      .on(table.tripId, sql`lower(btrim(${table.fuelGuide}))`)
      .where(sql`${table.fuelGuide} is not null`),
  ],
)

/**
 * Abonos de un flete, ordenados por `position`.
 *
 * Cada fila pertenece a un único flete (se borra en cascada con él) y su `id`
 * es el identificador del cliente, único dentro del viaje: por eso la clave
 * primaria es la pareja (`trip_id`, `id`). El monto admite `null` mientras
 * falte. `category` usa el catálogo de abonos (incluye `fuel`, «Combustible
 * (efectivo)») y admite `NULL` histórico para no reescribir abonos anteriores. `concept` conserva la
 * descripción de «Otros» o el texto legado.
 */
export const advances = pgTable(
  'advances',
  {
    tripId: text('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    position: integer('position').notNull(),
    date: text('date').notNull(),
    concept: text('concept').notNull(),
    amount: doublePrecision('amount'),
    category: text('category').$type<AdvanceCategory>(),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.id] }),
    index('advances_trip_id_position_idx').on(table.tripId, table.position),
  ],
)
