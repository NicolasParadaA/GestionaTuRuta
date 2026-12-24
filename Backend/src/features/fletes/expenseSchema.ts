import { boolean, doublePrecision, index, integer, pgTable, text } from 'drizzle-orm/pg-core'
import { authUsers } from '../../auth/schema.js'

/**
 * Gastos del conductor, de un flete o generales.
 *
 * `id` es la identidad global del cliente y la clave primaria; `trip_id` es opcional
 * y no tiene clave foránea contra `trips` para conservar el comportamiento tolerante
 * actual (un gasto puede apuntar a un flete ausente o borrado). El orden de la lista
 * completa se conserva con `position`.
 */
export const expenses = pgTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    tripId: text('trip_id'),
    position: integer('position').notNull(),
    date: text('date').notNull(),
    concept: text('concept').notNull(),
    amount: doublePrecision('amount'),
    category: text('category').$type<'fuel' | 'toll' | 'other'>().notNull(),
    needsReview: boolean('needs_review').notNull(),
    deletedAt: text('deleted_at'),
    userId: text('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'restrict' }),
  },
  (table) => [
    index('expenses_trip_id_position_idx').on(table.tripId, table.position),
    index('expenses_position_idx').on(table.position),
    index('expenses_user_id_idx').on(table.userId),
  ],
)
