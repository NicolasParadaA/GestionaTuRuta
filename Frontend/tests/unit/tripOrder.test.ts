import { deepStrictEqual, notStrictEqual } from 'node:assert'
import { test } from 'node:test'
import { groupTripsForList, sortTripsNewestFirst } from '../../src/features/fletes/domain/tripOrder'
import { sampleTrip } from './fixtures'

const idsOf = (trips: readonly { id: string }[]): string[] => trips.map((trip) => trip.id)

test('sortTripsNewestFirst ordena de la fecha más reciente a la más antigua', () => {
  const trips = [
    sampleTrip({ id: 'marzo', date: '2026-03-02' }),
    sampleTrip({ id: 'junio', date: '2026-06-01' }),
    sampleTrip({ id: 'mayo', date: '2026-05-14' }),
  ]
  deepStrictEqual(idsOf(sortTripsNewestFirst(trips)), ['junio', 'mayo', 'marzo'])
})

test('sortTripsNewestFirst deja los fletes sin fecha al final en su orden original', () => {
  const trips = [
    sampleTrip({ id: 'sin-fecha-1', date: '' }),
    sampleTrip({ id: 'mayo', date: '2026-05-14' }),
    sampleTrip({ id: 'sin-fecha-2', date: '' }),
    sampleTrip({ id: 'junio', date: '2026-06-01' }),
  ]
  deepStrictEqual(idsOf(sortTripsNewestFirst(trips)), [
    'junio',
    'mayo',
    'sin-fecha-1',
    'sin-fecha-2',
  ])
})

test('sortTripsNewestFirst conserva el orden de guardado cuando las fechas coinciden', () => {
  const trips = [
    sampleTrip({ id: 'primero', date: '2026-05-14' }),
    sampleTrip({ id: 'segundo', date: '2026-05-14' }),
  ]
  deepStrictEqual(idsOf(sortTripsNewestFirst(trips)), ['primero', 'segundo'])
})

test('sortTripsNewestFirst no muta la lista recibida', () => {
  const trips = [
    sampleTrip({ id: 'marzo', date: '2026-03-02' }),
    sampleTrip({ id: 'junio', date: '2026-06-01' }),
  ]
  const sorted = sortTripsNewestFirst(trips)
  deepStrictEqual(idsOf(trips), ['marzo', 'junio'])
  notStrictEqual(sorted, trips)
})

test('groupTripsForList deja Sin terminar arriba y Terminados al final, cada grupo por fecha', () => {
  const trips = [
    sampleTrip({ id: 'terminado-reciente', date: '2026-12-15', finished: true }),
    sampleTrip({ id: 'sin-terminar-antiguo', date: '2026-11-01' }),
    sampleTrip({ id: 'terminado-antiguo', date: '2026-10-01', finished: true }),
    sampleTrip({ id: 'sin-terminar-sin-fecha', date: '' }),
    sampleTrip({ id: 'terminado-sin-fecha', date: '', finished: true }),
    sampleTrip({ id: 'sin-terminar-reciente', date: '2026-12-01' }),
  ]
  const groups = groupTripsForList(trips)
  deepStrictEqual(idsOf(groups.unfinished), [
    'sin-terminar-reciente',
    'sin-terminar-antiguo',
    'sin-terminar-sin-fecha',
  ])
  deepStrictEqual(idsOf(groups.finished), [
    'terminado-reciente',
    'terminado-antiguo',
    'terminado-sin-fecha',
  ])
})
