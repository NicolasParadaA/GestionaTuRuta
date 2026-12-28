/** Conflictos de dominio de fletes que la API traduce a respuestas 409. */
export class TripFinishedError extends Error {
  constructor() {
    super('Trip is finished')
    this.name = 'TripFinishedError'
  }
}

export class ExpenseTripConflictError extends Error {
  constructor(readonly expenseId: string) {
    super(`Expense ${expenseId} belongs to another trip`)
    this.name = 'ExpenseTripConflictError'
  }
}

export class TripAlreadyExistsError extends Error {
  constructor() {
    super('Trip already exists')
    this.name = 'TripAlreadyExistsError'
  }
}

export class TripNotFoundError extends Error {
  constructor() {
    super('Trip not found')
    this.name = 'TripNotFoundError'
  }
}

export class TripDeliveryDateRequiredError extends Error {
  constructor() {
    super('Trip delivery date is required')
    this.name = 'TripDeliveryDateRequiredError'
  }
}

export class TripFreightValueRequiredError extends Error {
  constructor() {
    super('Trip freight value is required')
    this.name = 'TripFreightValueRequiredError'
  }
}

export class TripFuelPaymentMethodRequiredError extends Error {
  constructor() {
    super('Fuel load payment method is required')
    this.name = 'TripFuelPaymentMethodRequiredError'
  }
}
