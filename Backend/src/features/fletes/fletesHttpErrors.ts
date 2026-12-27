import type { MappedHttpError } from '../../shared/httpErrors.js'
import {
  ExpenseTripConflictError,
  TripAlreadyExistsError,
  TripDeliveryDateRequiredError,
  TripFinishedError,
  TripNotFoundError,
} from './domainErrors.js'

const TRIP_FINISHED_BODY = { error: { message: 'Trip is finished' } }
const TRIP_NOT_FOUND_BODY = { error: { message: 'Trip not found' } }
const TRIP_ALREADY_EXISTS_BODY = { error: { message: 'Trip already exists' } }
const TRIP_DELIVERY_DATE_REQUIRED_BODY = {
  error: { message: 'Trip delivery date is required' },
}
const EXPENSE_TRIP_CONFLICT_BODY = {
  error: { message: 'Expense id belongs to another trip' },
}

/** Maps fletes domain errors to the HTTP responses expected by clients. */
export function mapFletesHttpError(error: unknown): MappedHttpError | null {
  if (error instanceof TripFinishedError) {
    return { status: 409, body: TRIP_FINISHED_BODY }
  }
  if (error instanceof TripAlreadyExistsError) {
    return { status: 409, body: TRIP_ALREADY_EXISTS_BODY }
  }
  if (error instanceof TripDeliveryDateRequiredError) {
    return { status: 400, body: TRIP_DELIVERY_DATE_REQUIRED_BODY }
  }
  if (error instanceof TripNotFoundError) {
    return { status: 404, body: TRIP_NOT_FOUND_BODY }
  }
  if (error instanceof ExpenseTripConflictError) {
    return { status: 409, body: EXPENSE_TRIP_CONFLICT_BODY }
  }
  return null
}
