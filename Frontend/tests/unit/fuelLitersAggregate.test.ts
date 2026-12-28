import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  aggregateFuelLitersOf,
  type FuelLitersFilter,
} from '../../src/features/fletes/domain/fuelLitersAggregate'
import { formatAggregateLiters } from '../../src/shared/lib/number'
import { sampleFuelLoad, sampleTrip } from './fixtures'

const december = new Date(2026, 11, 15, 12, 0, 0)

test('aggregateFuelLitersOf sin filtros suma los litros crudos del mes actual y excluye otros meses', () => {
  const trips = [
    sampleTrip({
      id: 'diciembre-inicio',
      date: '2026-11-20',
      deliveryDate: '2026-12-01',
      fuelLoads: [
        sampleFuelLoad({ id: 'carga-1', liters: 80.5 }),
        sampleFuelLoad({ id: 'carga-2', liters: null }),
      ],
    }),
    sampleTrip({
      id: 'diciembre-fin',
      date: '2026-12-31',
      deliveryDate: '2026-12-31',
      fuelLoads: [sampleFuelLoad({ id: 'carga-3', liters: 40.25 })],
    }),
    sampleTrip({
      id: 'noviembre',
      date: '2026-11-30',
      deliveryDate: '2026-11-30',
      fuelLoads: [sampleFuelLoad({ id: 'carga-4', liters: 100 })],
    }),
    sampleTrip({
      id: 'enero',
      date: '2027-01-01',
      deliveryDate: '2027-01-01',
      fuelLoads: [sampleFuelLoad({ id: 'carga-5', liters: 50 })],
    }),
  ]

  strictEqual(aggregateFuelLitersOf(trips, { referenceDate: december }), 120.75)
})

test('aggregateFuelLitersOf con filtros recorre todos los meses y suma crudo las cargas aceptadas', () => {
  const trips = [
    sampleTrip({
      id: 'diciembre',
      date: '2026-12-10',
      deliveryDate: '2026-12-10',
      fuelLoads: [
        sampleFuelLoad({ id: 'diciembre-elegida', liters: 325000.4 }),
        sampleFuelLoad({ id: 'diciembre-descartada', liters: 250.4 }),
      ],
    }),
    sampleTrip({
      id: 'noviembre',
      date: '2026-11-10',
      deliveryDate: '2026-11-10',
      fuelLoads: [
        sampleFuelLoad({ id: 'noviembre-elegida', liters: 10.25 }),
        sampleFuelLoad({ id: 'noviembre-descartada', liters: 5 }),
      ],
    }),
  ]
  const filter: FuelLitersFilter = (load) =>
    load.id === 'diciembre-elegida' || load.id === 'noviembre-elegida'

  strictEqual(
    aggregateFuelLitersOf(trips, { filter, referenceDate: december }),
    325010.65,
  )
  // Sin filtros vuelve al mes actual; el redondeo ocurre una sola vez al mostrar, no por carga.
  strictEqual(
    formatAggregateLiters(aggregateFuelLitersOf(trips, { referenceDate: december })),
    '325.251 L',
  )
})

test('aggregateFuelLitersOf sin filtros atribuye las cargas a la fecha de entrega del flete', () => {
  const trips = [
    sampleTrip({
      id: 'inicio-en-noviembre-entrega-en-diciembre',
      date: '2026-11-20',
      deliveryDate: '2026-12-05',
      fuelLoads: [sampleFuelLoad({ id: 'carga-cuenta', liters: 10.4 })],
    }),
    sampleTrip({
      id: 'inicio-en-diciembre-sin-entrega',
      date: '2026-12-05',
      deliveryDate: null,
      fuelLoads: [sampleFuelLoad({ id: 'carga-sin-fecha', liters: 500 })],
    }),
  ]

  strictEqual(aggregateFuelLitersOf(trips, { referenceDate: december }), 10.4)
})
