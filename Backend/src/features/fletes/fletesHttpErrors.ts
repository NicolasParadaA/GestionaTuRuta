import type { MappedHttpError } from '../../shared/httpErrors.js'
import {
  ExpenseTripConflictError,
  FuelGuideDuplicateError,
  FuelLoadNotCreditMethodError,
  TripAlreadyExistsError,
  TripDeliveryDateRequiredError,
  TripFinishedError,
  TripFreightValueRequiredError,
  TripFuelDateRequiredError,
  TripFuelGuideRequiredError,
  TripFuelPaymentMethodRequiredError,
  TripNotFoundError,
} from './domainErrors.js'

const TRIP_FINISHED_BODY = { error: { message: 'Trip is finished' } }
const TRIP_NOT_FOUND_BODY = { error: { message: 'Trip not found' } }
const TRIP_ALREADY_EXISTS_BODY = { error: { message: 'Trip already exists' } }
const TRIP_DELIVERY_DATE_REQUIRED_BODY = {
  error: { message: 'Trip delivery date is required' },
}
const TRIP_FREIGHT_VALUE_REQUIRED_BODY = {
  error: { message: 'Trip freight value is required' },
}
const TRIP_FUEL_PAYMENT_METHOD_REQUIRED_BODY = {
  error: { message: 'Fuel load payment method is required' },
}
const TRIP_FUEL_DATE_REQUIRED_BODY = {
  error: { message: 'Fuel load date is required' },
}
const TRIP_FUEL_GUIDE_REQUIRED_BODY = {
  error: { message: 'Fuel load guide is required' },
}
const FUEL_GUIDE_DUPLICATE_BODY = {
  error: {
    code: 'FUEL_GUIDE_DUPLICATE',
    message: 'Fuel guide must be unique within a trip',
  },
}
const FUEL_LOAD_NOT_CREDIT_METHOD_BODY = {
  error: {
    code: 'FUEL_LOAD_NOT_CREDIT_METHOD',
    message: 'Fuel load payment method does not support credit',
  },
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
  if (error instanceof TripFreightValueRequiredError) {
    return { status: 400, body: TRIP_FREIGHT_VALUE_REQUIRED_BODY }
  }
  if (error instanceof TripFuelPaymentMethodRequiredError) {
    return { status: 400, body: TRIP_FUEL_PAYMENT_METHOD_REQUIRED_BODY }
  }
  if (error instanceof TripFuelDateRequiredError) {
    return { status: 400, body: TRIP_FUEL_DATE_REQUIRED_BODY }
  }
  if (error instanceof TripFuelGuideRequiredError) {
    return { status: 400, body: TRIP_FUEL_GUIDE_REQUIRED_BODY }
  }
  if (error instanceof FuelGuideDuplicateError) {
    return { status: 409, body: FUEL_GUIDE_DUPLICATE_BODY }
  }
  if (error instanceof FuelLoadNotCreditMethodError) {
    return { status: 409, body: FUEL_LOAD_NOT_CREDIT_METHOD_BODY }
  }
  if (error instanceof TripNotFoundError) {
    return { status: 404, body: TRIP_NOT_FOUND_BODY }
  }
  if (error instanceof ExpenseTripConflictError) {
    return { status: 409, body: EXPENSE_TRIP_CONFLICT_BODY }
  }
  return null
}
