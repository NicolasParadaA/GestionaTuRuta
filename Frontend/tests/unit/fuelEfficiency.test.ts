import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { fuelEfficiencyOf, fuelSummaryOf } from '../../src/features/fletes/domain/fuelEfficiency'
import type { Trip } from '../../src/features/fletes/domain/trip'
import { formatEfficiency } from '../../src/shared/lib/number'
import { sampleFuelLoad, sampleTrip } from './fixtures'

const tripWith = (overrides: Partial<Trip> = {}): Trip =>
  sampleTrip({
    startOdometer: 120000,
    endOdometer: 120600,
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-1', odometer: 120100, liters: 200, amount: 190000 }),
      sampleFuelLoad({ id: 'carga-2', odometer: 120500, liters: 100, amount: 95000 }),
    ],
    ...overrides,
  })

test('fuelEfficiencyOf calcula km/L con la distancia del viaje y los litros de las cargas completas', () => {
  strictEqual(fuelEfficiencyOf(tripWith()), 600 / 300)
})

test('fuelEfficiencyOf devuelve null cuando falta el odómetro inicial o final', () => {
  strictEqual(fuelEfficiencyOf(tripWith({ startOdometer: null })), null)
  strictEqual(fuelEfficiencyOf(tripWith({ endOdometer: null })), null)
})

test('fuelEfficiencyOf devuelve null cuando no hay cargas completas', () => {
  strictEqual(fuelEfficiencyOf(tripWith({ fuelLoads: [] })), null)
  strictEqual(
    fuelEfficiencyOf(
      tripWith({
        fuelLoads: [sampleFuelLoad({ odometer: 120100, liters: 100, amount: null })],
      }),
    ),
    null,
  )
})

test('fuelEfficiencyOf devuelve null cuando los litros de las cargas completas suman cero', () => {
  const trip = tripWith({
    fuelLoads: [sampleFuelLoad({ odometer: 120100, liters: 0, amount: 1000 })],
  })
  strictEqual(fuelEfficiencyOf(trip), null)
})

test('fuelEfficiencyOf devuelve null cuando la distancia es cero o negativa', () => {
  const fuelLoads = tripWith().fuelLoads
  strictEqual(
    fuelEfficiencyOf(tripWith({ startOdometer: 120000, endOdometer: 120000, fuelLoads })),
    null,
  )
  strictEqual(
    fuelEfficiencyOf(tripWith({ startOdometer: 120600, endOdometer: 120000, fuelLoads })),
    null,
  )
})

test('fuelEfficiencyOf excluye las cargas incompletas de los litros', () => {
  const fuelLoads = [
    ...tripWith().fuelLoads,
    sampleFuelLoad({ id: 'carga-3', odometer: 120400, liters: 100, amount: null }),
  ]
  strictEqual(fuelEfficiencyOf(tripWith({ fuelLoads })), 2)
})

test('fuelEfficiencyOf devuelve un resultado finito cuando puede calcularlo', () => {
  const efficiency = fuelEfficiencyOf(tripWith())
  strictEqual(efficiency !== null, true)
  ok(efficiency !== null && Number.isFinite(efficiency))
})

test('el rendimiento calculado queda sin redondear y se muestra con dos decimales es-CL', () => {
  const trip = tripWith({
    fuelLoads: [sampleFuelLoad({ id: 'carga-1', odometer: 120100, liters: 220, amount: 190000 })],
  })
  const efficiency = fuelEfficiencyOf(trip)
  strictEqual(efficiency, 600 / 220)
  strictEqual(formatEfficiency(efficiency ?? 0), '2,73 km/L')
})

test('fuelSummaryOf devuelve without-loads cuando ninguna carga tiene datos', () => {
  deepStrictEqual(fuelSummaryOf(tripWith({ fuelLoads: [] })), { status: 'without-loads' })
  deepStrictEqual(fuelSummaryOf(tripWith({ fuelLoads: [sampleFuelLoad()] })), {
    status: 'without-loads',
  })
})

test('fuelSummaryOf devuelve incomplete cuando hay carga con contenido pero no se puede calcular km/L', () => {
  deepStrictEqual(fuelSummaryOf(tripWith({ startOdometer: null })), { status: 'incomplete' })
  deepStrictEqual(
    fuelSummaryOf(tripWith({ fuelLoads: [sampleFuelLoad({ liters: 100, amount: null })] })),
    { status: 'incomplete' },
  )
})

test('fuelSummaryOf devuelve calculated y avisa si además hay una carga incompleta', () => {
  const complete = tripWith()
  deepStrictEqual(fuelSummaryOf(complete), {
    status: 'calculated',
    efficiency: 2,
    hasIncompleteLoads: false,
  })

  const withIncomplete = tripWith({
    fuelLoads: [
      ...complete.fuelLoads,
      sampleFuelLoad({ id: 'carga-3', odometer: 120400, liters: 100, amount: null }),
    ],
  })
  deepStrictEqual(fuelSummaryOf(withIncomplete), {
    status: 'calculated',
    efficiency: 2,
    hasIncompleteLoads: true,
  })
})
