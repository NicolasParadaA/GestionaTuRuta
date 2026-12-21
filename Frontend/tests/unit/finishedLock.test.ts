import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  isExpenseLockedByFinishedTrip,
  isTripLocked,
} from '../../src/features/fletes/domain/finishedLock'
import { sampleExpense, sampleTrip } from './fixtures'

test('isTripLocked solo considera bloqueado un flete terminado existente', () => {
  strictEqual(isTripLocked(null), false)
  strictEqual(isTripLocked(sampleTrip({ finished: false })), false)
  strictEqual(isTripLocked(sampleTrip({ finished: true })), true)
})

test('isExpenseLockedByFinishedTrip bloquea gastos de fletes terminados y deja libres los demás', () => {
  const trips = [
    sampleTrip({ id: 'terminado', finished: true }),
    sampleTrip({ id: 'abierto', finished: false }),
  ]

  strictEqual(
    isExpenseLockedByFinishedTrip(sampleExpense({ tripId: 'terminado' }), trips),
    true,
  )
  strictEqual(
    isExpenseLockedByFinishedTrip(sampleExpense({ tripId: 'abierto' }), trips),
    false,
  )
  strictEqual(isExpenseLockedByFinishedTrip(sampleExpense({ tripId: null }), trips), false)
  strictEqual(
    isExpenseLockedByFinishedTrip(sampleExpense({ tripId: 'inexistente' }), trips),
    false,
  )
})
