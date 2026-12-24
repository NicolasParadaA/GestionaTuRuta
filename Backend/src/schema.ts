/**
 * Drizzle schema for Gestiona Tu Ruta.
 *
 * Tables live in their feature folder and are re-exported here so
 * `drizzle.config.ts` keeps a single schema entry point.
 */
export { advances, fuelLoads, trips } from './features/fletes/tripSchema.js'
export { expenses } from './features/fletes/expenseSchema.js'
export {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
} from './auth/schema.js'
