import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  draftMissingHintOf,
  draftMissingOf,
  latestDraftOf,
  matchesTripFilter,
  tripCountsOf,
  tripFilterEmptyMessageOf,
  tripFilters,
  tripStatusOf,
  type TripFilter,
} from '../../src/features/fletes/domain/tripStatus'
import { sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

test('tripStatusOf marca borrador cuando falta origen, destino o producto', () => {
  strictEqual(tripStatusOf(sampleTrip({ origin: '' })), 'draft')
  strictEqual(tripStatusOf(sampleTrip({ destination: '' })), 'draft')
  strictEqual(tripStatusOf(sampleTrip({ product: '' })), 'draft')
})

test('tripStatusOf marca en ruta un flete sin terminar aunque tenga llegada', () => {
  strictEqual(tripStatusOf(sampleTrip({ arrival: '' })), 'in_route')
  strictEqual(tripStatusOf(sampleTrip({ arrival: '12:30', finished: false })), 'in_route')
})

test('tripStatusOf marca completado solo cuando el flete está terminado', () => {
  strictEqual(tripStatusOf(sampleTrip({ arrival: '', finished: true })), 'completed')
  strictEqual(tripStatusOf(sampleTrip({ arrival: '12:30', finished: true })), 'completed')
})

test('tripStatusOf marca completado un flete terminado aunque le falten datos', () => {
  strictEqual(tripStatusOf(sampleTrip({ origin: '', finished: true })), 'completed')
})

test('tripFilters ya no incluye el filtro Completados', () => {
  deepStrictEqual(tripFilters, ['all', 'draft', 'in_route'])
})

test('matchesTripFilter deja pasar cualquier flete con el filtro all', () => {
  const trips = [
    sampleTrip({ origin: '' }),
    sampleTrip({ arrival: '' }),
    sampleTrip({ arrival: '12:30' }),
  ]
  for (const trip of trips) strictEqual(matchesTripFilter(trip, 'all'), true)
})

test('matchesTripFilter clasifica abiertos por estado sin usar la llegada como completado', () => {
  const draft = sampleTrip({ origin: '' })
  const inRoute = sampleTrip({ arrival: '' })
  const inRouteWithArrival = sampleTrip({ arrival: '12:30' })
  const cases: readonly [TripFilter, boolean, boolean][] = [
    ['draft', true, false],
    ['in_route', false, true],
  ]
  for (const [filter, draftExpected, inRouteExpected] of cases) {
    strictEqual(matchesTripFilter(draft, filter), draftExpected)
    strictEqual(matchesTripFilter(inRoute, filter), inRouteExpected)
    strictEqual(matchesTripFilter(inRouteWithArrival, filter), inRouteExpected)
  }
})

test('matchesTripFilter excluye un flete Terminado de borrador y ruta', () => {
  const finishedWithoutFields = sampleTrip({ origin: '', finished: true })
  const finishedWithoutArrival = sampleTrip({ arrival: '', finished: true })

  for (const trip of [finishedWithoutFields, finishedWithoutArrival]) {
    strictEqual(matchesTripFilter(trip, 'draft'), false)
    strictEqual(matchesTripFilter(trip, 'in_route'), false)
  }
})

test('tripFilterEmptyMessageOf usa el mensaje genérico para los filtros vigentes', () => {
  for (const filter of ['all', 'draft', 'in_route'] as const) {
    strictEqual(tripFilterEmptyMessageOf(filter), 'No hay fletes que coincidan con este filtro.')
  }
})

test('draftMissingOf devuelve fuel-and-expenses sin combustible ni gasto con contenido', () => {
  const trip = sampleTrip({ id: 'flete-1', fuelLoads: [sampleFuelLoad()] })
  strictEqual(
    draftMissingOf(trip, [sampleExpense({ tripId: 'flete-1', category: null })]),
    'fuel-and-expenses',
  )
})

test('draftMissingOf devuelve fuel cuando hay gasto del flete pero no combustible', () => {
  const trip = sampleTrip({ id: 'flete-1' })
  const expense = sampleExpense({ tripId: 'flete-1', concept: 'Peaje' })
  strictEqual(draftMissingOf(trip, [expense]), 'fuel')
})

test('draftMissingOf devuelve expenses cuando hay combustible pero no gasto del flete', () => {
  const trip = sampleTrip({ id: 'flete-1', fuelLoads: [sampleFuelLoad({ odometer: 120100 })] })
  strictEqual(draftMissingOf(trip, []), 'expenses')
})

test('draftMissingOf devuelve null cuando hay combustible y gasto del flete con contenido', () => {
  const trip = sampleTrip({ id: 'flete-1', fuelLoads: [sampleFuelLoad({ odometer: 120100 })] })
  const expense = sampleExpense({ tripId: 'flete-1', concept: 'Peaje' })
  strictEqual(draftMissingOf(trip, [expense]), null)
})

test('draftMissingOf ignora gastos de otros fletes', () => {
  const trip = sampleTrip({ id: 'flete-1' })
  const expenses = [sampleExpense({ id: 'gasto-otro', tripId: 'flete-2', concept: 'Otro flete' })]
  strictEqual(draftMissingOf(trip, expenses), 'fuel-and-expenses')
})

test('draftMissingOf cuenta como contenido un monto null si hay otro dato escrito', () => {
  const trip = sampleTrip({
    id: 'flete-1',
    fuelLoads: [sampleFuelLoad({ odometer: 120100, liters: null, amount: null })],
  })
  const expense = sampleExpense({ tripId: 'flete-1', concept: 'Peaje', date: '', amount: null })
  strictEqual(draftMissingOf(trip, [expense]), null)
})

test('draftMissingOf cuenta una categoría distinta de other como gasto con contenido', () => {
  const trip = sampleTrip({ id: 'flete-1', fuelLoads: [sampleFuelLoad({ odometer: 120100 })] })
  const expense = sampleExpense({ tripId: 'flete-1', category: 'food' })
  strictEqual(draftMissingOf(trip, [expense]), null)
})

test('draftMissingHintOf devuelve el aviso exacto de lo que falta', () => {
  const withFuel = sampleTrip({ id: 'flete-1', fuelLoads: [sampleFuelLoad({ liters: 10 })] })
  const withExpense = sampleExpense({ tripId: 'flete-1', concept: 'Peaje' })

  strictEqual(draftMissingHintOf(sampleTrip({ id: 'flete-1' }), []), 'Faltan combustible y gastos')
  strictEqual(draftMissingHintOf(sampleTrip({ id: 'flete-1' }), [withExpense]), 'Falta combustible')
  strictEqual(draftMissingHintOf(withFuel, []), 'Falta gasto')
  strictEqual(draftMissingHintOf(withFuel, [withExpense]), null)
})

test('latestDraftOf devuelve null cuando no hay borradores sin terminar', () => {
  strictEqual(latestDraftOf([]), null)
  const trips = [
    sampleTrip({ id: 'en-ruta', arrival: '' }),
    sampleTrip({ id: 'terminado', origin: '', finished: true }),
  ]
  strictEqual(latestDraftOf(trips), null)
})

test('latestDraftOf prefiere un updatedAt válido sobre uno vacío o ilegible', () => {
  const valid = sampleTrip({
    id: 'valido',
    origin: '',
    updatedAt: '2026-05-10T10:00:00.000Z',
  })
  const empty = sampleTrip({ id: 'vacio', origin: '', updatedAt: '', date: '2026-06-01' })
  const invalid = sampleTrip({
    id: 'ilegible',
    origin: '',
    updatedAt: 'no-es-fecha',
    date: '2026-06-02',
  })

  strictEqual(latestDraftOf([valid, empty])?.id, 'valido')
  strictEqual(latestDraftOf([empty, valid])?.id, 'valido')
  strictEqual(latestDraftOf([invalid, valid])?.id, 'valido')
})

test('latestDraftOf elige el updatedAt más reciente entre borradores válidos', () => {
  const older = sampleTrip({ id: 'antiguo', origin: '', updatedAt: '2026-05-01T10:00:00.000Z' })
  const newer = sampleTrip({ id: 'reciente', origin: '', updatedAt: '2026-05-02T10:00:00.000Z' })
  strictEqual(latestDraftOf([older, newer])?.id, 'reciente')
  strictEqual(latestDraftOf([newer, older])?.id, 'reciente')
})

test('latestDraftOf desempata por la fecha del flete más nueva', () => {
  const sameTime = '2026-05-10T10:00:00.000Z'
  const earlierDate = sampleTrip({
    id: 'fecha-antigua',
    origin: '',
    updatedAt: sameTime,
    date: '2026-05-14',
  })
  const laterDate = sampleTrip({
    id: 'fecha-nueva',
    origin: '',
    updatedAt: sameTime,
    date: '2026-06-01',
  })
  strictEqual(latestDraftOf([earlierDate, laterDate])?.id, 'fecha-nueva')
  strictEqual(latestDraftOf([laterDate, earlierDate])?.id, 'fecha-nueva')
})

test('latestDraftOf normaliza la fecha del flete al desempatar', () => {
  const legacy = sampleTrip({ id: 'legado', origin: '', updatedAt: '', date: '01-06-2026' })
  const iso = sampleTrip({ id: 'iso', origin: '', updatedAt: '', date: '2026-05-20' })
  strictEqual(latestDraftOf([legacy, iso])?.id, 'legado')
  strictEqual(latestDraftOf([iso, legacy])?.id, 'legado')
})

test('latestDraftOf resuelve empates deterministamente por el último de la lista', () => {
  const first = sampleTrip({
    id: 'primero',
    origin: '',
    updatedAt: '2026-05-10T10:00:00.000Z',
    date: '2026-05-14',
  })
  const second = sampleTrip({
    id: 'segundo',
    origin: '',
    updatedAt: '2026-05-10T10:00:00.000Z',
    date: '2026-05-14',
  })
  strictEqual(latestDraftOf([first, second])?.id, 'segundo')
})

test('latestDraftOf ignora fletes terminados y en ruta', () => {
  const draft = sampleTrip({ id: 'borrador', origin: '', updatedAt: '2026-05-01T10:00:00.000Z' })
  const finished = sampleTrip({
    id: 'terminado',
    updatedAt: '2026-05-20T10:00:00.000Z',
    finished: true,
  })
  const inRoute = sampleTrip({ id: 'en-ruta', updatedAt: '2026-05-21T10:00:00.000Z' })
  strictEqual(latestDraftOf([draft, finished, inRoute])?.id, 'borrador')
})

test('tripCountsOf cuenta los fletes sin terminar y cuántos son borradores', () => {
  const trips = [
    sampleTrip({ id: 'borrador-1', origin: '' }),
    sampleTrip({ id: 'en-ruta', arrival: '' }),
    sampleTrip({ id: 'borrador-2', product: '' }),
    sampleTrip({ id: 'terminado-1', arrival: '12:30', finished: true }),
    sampleTrip({ id: 'terminado-2', origin: '', finished: true }),
  ]
  deepStrictEqual(tripCountsOf(trips), { total: 3, drafts: 2 })
  deepStrictEqual(tripCountsOf([]), { total: 0, drafts: 0 })
})
