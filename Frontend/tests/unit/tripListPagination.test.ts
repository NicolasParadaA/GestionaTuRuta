import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  TRIP_LIST_PAGE_SIZE,
  tripListPageClamped,
  tripListPageCountOf,
  tripListPageItemsOf,
  tripListPageOf,
} from '../../src/features/fletes/domain/tripListPagination'
import { sampleTrip } from './fixtures'

const idsOf = (trips: readonly { id: string }[]): string[] => trips.map((trip) => trip.id)

const sampleTrips = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    sampleTrip({ id: `flete-${index + 1}`, date: `2026-06-${String(index + 1).padStart(2, '0')}` }),
  )

test('TRIP_LIST_PAGE_SIZE es 4 y ninguna página entrega más de 4 fletes', () => {
  strictEqual(TRIP_LIST_PAGE_SIZE, 4)
  const trips = sampleTrips(9)
  deepStrictEqual(idsOf(tripListPageItemsOf(trips, 0)), [
    'flete-1',
    'flete-2',
    'flete-3',
    'flete-4',
  ])
  deepStrictEqual(idsOf(tripListPageItemsOf(trips, 1)), [
    'flete-5',
    'flete-6',
    'flete-7',
    'flete-8',
  ])
  deepStrictEqual(idsOf(tripListPageItemsOf(trips, 2)), ['flete-9'])
})

test('tripListPageCountOf cuenta páginas completas, la última parcial y cero si no hay fletes', () => {
  strictEqual(tripListPageCountOf(0), 0)
  strictEqual(tripListPageCountOf(1), 1)
  strictEqual(tripListPageCountOf(4), 1)
  strictEqual(tripListPageCountOf(5), 2)
  strictEqual(tripListPageCountOf(8), 2)
  strictEqual(tripListPageCountOf(9), 3)
  strictEqual(tripListPageCountOf(7, 3), 3)
})

test('tripListPageClamped lleva páginas fuera de rango al límite válido y las negativas a la primera', () => {
  strictEqual(tripListPageClamped(99, 9), 2)
  strictEqual(tripListPageClamped(1, 9), 1)
  strictEqual(tripListPageClamped(-3, 9), 0)
  strictEqual(tripListPageClamped(2.9, 9), 2)
  strictEqual(tripListPageClamped(4, 9, 3), 2)
  strictEqual(tripListPageClamped(3, 0), 0)
})

test('tripListPageItemsOf no muta la lista y una página fuera de rango devuelve la última válida', () => {
  const trips = sampleTrips(5)
  const originalIds = idsOf(trips)
  deepStrictEqual(idsOf(tripListPageItemsOf(trips, 99)), ['flete-5'])
  deepStrictEqual(idsOf(tripListPageItemsOf(trips, -1)), [
    'flete-1',
    'flete-2',
    'flete-3',
    'flete-4',
  ])
  deepStrictEqual(idsOf(tripListPageItemsOf([], 0)), [])
  deepStrictEqual(idsOf(trips), originalIds)
})

test('tripListPageOf pagina fechados y sin fecha juntos: máximo 4 sin perder el tramo final', () => {
  const dated = [
    sampleTrip({ id: 'con-fecha-1', date: '2026-06-04' }),
    sampleTrip({ id: 'con-fecha-2', date: '2026-06-03' }),
    sampleTrip({ id: 'con-fecha-3', date: '2026-06-02' }),
  ]
  const undated = [
    sampleTrip({ id: 'sin-fecha-1', date: '' }),
    sampleTrip({ id: 'sin-fecha-2', date: '' }),
    sampleTrip({ id: 'sin-fecha-3', date: '' }),
  ]
  const originalDated = idsOf(dated)
  const originalUndated = idsOf(undated)

  const first = tripListPageOf({ dated, undated }, 0)
  strictEqual(first.page, 0)
  strictEqual(first.pageCount, 2)
  strictEqual(first.total, 6)
  strictEqual(first.items.length, 4)
  deepStrictEqual(idsOf(first.dated), ['con-fecha-1', 'con-fecha-2', 'con-fecha-3'])
  deepStrictEqual(idsOf(first.undated), ['sin-fecha-1'])

  const second = tripListPageOf({ dated, undated }, 1)
  strictEqual(second.page, 1)
  strictEqual(second.items.length, 2)
  deepStrictEqual(idsOf(second.dated), [])
  deepStrictEqual(idsOf(second.undated), ['sin-fecha-2', 'sin-fecha-3'])

  // Una página fuera de rango se ajusta a la última y nunca supera 4 cards.
  const clamped = tripListPageOf({ dated, undated }, 99)
  strictEqual(clamped.page, 1)
  deepStrictEqual(idsOf(clamped.undated), ['sin-fecha-2', 'sin-fecha-3'])
  deepStrictEqual(idsOf(dated), originalDated)
  deepStrictEqual(idsOf(undated), originalUndated)
})
