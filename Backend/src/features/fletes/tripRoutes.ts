import { Router } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { authenticatedUserId } from '../auth/index.js'
import {
  fuelCreditInputSchema,
  tripFinishedInputSchema,
  tripInputSchema,
  tripUpdateInputSchema,
} from './tripInput.js'
import {
  createTrip,
  getTripById,
  listTrips,
  setFuelLoadCredit,
  setTripFinished,
  updateTrip,
} from './tripRepository.js'
import {
  listTrashTrips,
  permanentlyDeleteTrip,
  restoreTrip,
  trashTrip,
} from './tripTrashRepository.js'

const INVALID_TRIP_BODY = { error: { message: 'Invalid trip' } }
const INVALID_FUEL_CREDIT_BODY = {
  error: { code: 'INVALID_FUEL_CREDIT', message: 'Invalid fuel credit' },
}
const TRIP_NOT_FOUND_BODY = { error: { message: 'Trip not found' } }
const FUEL_LOAD_NOT_FOUND_BODY = { error: { message: 'Fuel load not found' } }
const TRIP_NOT_IN_TRASH_BODY = { error: { message: 'Trip is not in trash' } }

/**
 * Router de fletes montado en `/trips`: lista los guardados y crea uno nuevo
 * después de validar la entrada. Los fallos asíncronos los toma el manejador de
 * errores de Express.
 */
export function createTripRouter(database: PostgresJsDatabase): Router {
  const router = Router()

  router.get('/', async (_req, res) => {
    res.status(200).json(await listTrips(database, authenticatedUserId(res)))
  })

  router.get('/trash', async (_req, res) => {
    res.status(200).json(await listTrashTrips(database, authenticatedUserId(res)))
  })

  router.post('/', async (req, res) => {
    const parsed = tripInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_TRIP_BODY)
      return
    }

    const result = await createTrip(database, authenticatedUserId(res), parsed.data)
    res.status(result.created ? 201 : 200).json(result.trip)
  })

  router.get('/:id', async (req, res) => {
    const trip = await getTripById(database, authenticatedUserId(res), req.params.id)

    if (trip === null) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(trip)
  })

  router.post('/:id/restore', async (req, res) => {
    const trip = await restoreTrip(database, authenticatedUserId(res), req.params.id)

    if (trip === null) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(trip)
  })

  router.delete('/:id/permanent', async (req, res) => {
    const result = await permanentlyDeleteTrip(database, authenticatedUserId(res), req.params.id)

    if (result === 'not_found') {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }
    if (result === 'not_in_trash') {
      res.status(409).json(TRIP_NOT_IN_TRASH_BODY)
      return
    }

    res.status(204).end()
  })

  router.delete('/:id', async (req, res) => {
    const trashed = await trashTrip(database, authenticatedUserId(res), req.params.id)

    if (!trashed) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(204).end()
  })

  router.put('/:tripId/fuel-loads/:loadId/credit', async (req, res) => {
    const parsed = fuelCreditInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_FUEL_CREDIT_BODY)
      return
    }

    const result = await setFuelLoadCredit(
      database,
      authenticatedUserId(res),
      req.params.tripId,
      req.params.loadId,
      parsed.data,
    )

    if (result.status === 'trip_not_found') {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }
    if (result.status === 'load_not_found') {
      res.status(404).json(FUEL_LOAD_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(result.trip)
  })

  router.put('/:id/finished', async (req, res) => {
    const parsed = tripFinishedInputSchema.safeParse(req.body)

    if (!parsed.success) {
      res.status(400).json(INVALID_TRIP_BODY)
      return
    }

    const trip = await setTripFinished(
      database,
      authenticatedUserId(res),
      req.params.id,
      parsed.data.finished,
    )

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

    const trip = await updateTrip(database, authenticatedUserId(res), req.params.id, parsed.data)

    if (trip === null) {
      res.status(404).json(TRIP_NOT_FOUND_BODY)
      return
    }

    res.status(200).json(trip)
  })

  return router
}
