import { Router } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { tripInputSchema } from './tripInput.js'
import { listTrips, saveTrip } from './tripRepository.js'

const INVALID_TRIP_BODY = { error: { message: 'Invalid trip' } }

/**
 * Router de fletes montado en `/trips`: lista los guardados y crea uno nuevo
 * después de validar la entrada. Los fallos asíncronos los toma el manejador de
 * errores de Express.
 */
export function createTripRouter(database: PostgresJsDatabase): Router {
  const router = Router()

  router.get('/', async (_req, res) => {
    res.status(200).json(await listTrips(database))
  })

  router.post('/', async (req, res) => {
    const parsed = tripInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_TRIP_BODY)
      return
    }

    res.status(201).json(await saveTrip(database, parsed.data))
  })

  return router
}
