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
