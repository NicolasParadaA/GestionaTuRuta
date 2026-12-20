import { Router } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  tripFinishedInputSchema,
  tripInputSchema,
  tripUpdateInputSchema,
} from './tripInput.js'
import {
  getTripById,
  listTrips,
  saveTrip,
  setTripFinished,
  TripFinishedError,
  updateTrip,
} from './tripRepository.js'

const INVALID_TRIP_BODY = { error: { message: 'Invalid trip' } }
const TRIP_NOT_FOUND_BODY = { error: { message: 'Trip not found' } }
const TRIP_FINISHED_BODY = { error: { message: 'Trip is finished' } }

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

  router.get('/:id', async (req, res) => {
    const trip = await getTripById(database, req.params.id)

    if (trip === null) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(trip)
  })

  router.put('/:id/finished', async (req, res) => {
    const parsed = tripFinishedInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_TRIP_BODY)
      return
    }

    const trip = await setTripFinished(database, req.params.id, parsed.data.finished)

    if (trip === null) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(trip)
  })

  router.put('/:id', async (req, res) => {
    const parsed = tripUpdateInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_TRIP_BODY)
      return
    }

    try {
      const trip = await updateTrip(database, req.params.id, parsed.data)

      if (trip === null) {
        res.status(404).json(TRIP_NOT_FOUND_BODY)
        return
      }

      res.status(200).json(trip)
    } catch (error) {
      if (error instanceof TripFinishedError) {
        res.status(409).json(TRIP_FINISHED_BODY)
        return
      }
      throw error
    }
  })

  return router
}
