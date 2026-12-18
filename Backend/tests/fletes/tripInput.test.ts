import assert from 'node:assert/strict'
import test from 'node:test'
import { tripInputSchema } from '../../src/features/fletes/tripInput.js'

const EMPTY_TRIP = {
  id: 'flete-vacio-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '',
  guide: '',
  origin: '',
  destination: '',
  product: '',
  weight: null,
  startOdometer: null,
  endOdometer: null,
  departure: '',
  arrival: '',
  notes: '',
}

function parseOk(payload: unknown) {
  const parsed = tripInputSchema.safeParse(payload)
  if (!parsed.success) {
    assert.fail(`expected accepted input: ${JSON.stringify(parsed.error.issues)}`)
  }
  return parsed.data
}

function assertRejected(payload: unknown): void {
  const parsed = tripInputSchema.safeParse(payload)
  assert.equal(parsed.success, false, `expected rejected input: ${JSON.stringify(payload)}`)
}

const REQUIRED_FIELDS = [
  'id',
  'updatedAt',
  'date',
  'guide',
  'origin',
  'destination',
  'product',
  'weight',
  'startOdometer',
  'endOdometer',
  'departure',
  'arrival',
  'notes',
] as const

const AMOUNT_FIELDS = ['weight', 'startOdometer', 'endOdometer'] as const

test('acepta un viaje vacío con textos, fechas y horas vacías y números nulos', () => {
  const parsed = parseOk(EMPTY_TRIP)
  assert.deepStrictEqual(parsed, EMPTY_TRIP)
})

test('acepta fechas reales o vacías y rechaza fechas inválidas', () => {
  for (const date of ['', '2026-03-14']) {
    const parsed = parseOk({ ...EMPTY_TRIP, date })
    assert.equal(parsed.date, date)
  }

  for (const date of [
    '2026-02-31',
    '2026-13-01',
    '14-03-2026',
    '2026-3-14',
    '2026-03-14T10:00:00.000Z',
  ]) {
    assertRejected({ ...EMPTY_TRIP, date })
  }
})

for (const field of ['departure', 'arrival'] as const) {
  test(`${field} acepta vacío u hora válida y rechaza horas inválidas`, () => {
    for (const time of ['', '08:15']) {
      const parsed = parseOk({ ...EMPTY_TRIP, [field]: time })
      assert.equal(parsed[field], time)
    }

    for (const time of ['24:00', '08:60', '8:15', 815, null]) {
      assertRejected({ ...EMPTY_TRIP, [field]: time })
    }
  })
}

const LENGTH_LIMITS = [
  ['guide', 40],
  ['origin', 120],
  ['destination', 120],
  ['product', 120],
  ['notes', 500],
] as const

for (const [field, limit] of LENGTH_LIMITS) {
  test(`${field} acepta ${limit} caracteres y rechaza ${limit + 1}`, () => {
    const atLimit = 'a'.repeat(limit)
    const parsed = parseOk({ ...EMPTY_TRIP, [field]: atLimit })
    assert.equal(parsed[field], atLimit)

    assertRejected({ ...EMPTY_TRIP, [field]: 'a'.repeat(limit + 1) })
  })
}

for (const field of AMOUNT_FIELDS) {
  test(`${field} acepta null, cero y positivos y rechaza negativos y no numéricos`, () => {
    for (const value of [null, 0, 1250.5]) {
      const parsed = parseOk({ ...EMPTY_TRIP, [field]: value })
      assert.equal(parsed[field], value)
    }

    for (const value of [-1, -0.01, '1250.5', true]) {
      assertRejected({ ...EMPTY_TRIP, [field]: value })
    }
  })

  test(`${field} rechaza valores no finitos en la llamada directa al schema`, () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
      assertRejected({ ...EMPTY_TRIP, [field]: value })
    }
  })
}

test('rechaza un objeto vacío y cualquier campo requerido ausente', () => {
  assertRejected({})

  for (const field of REQUIRED_FIELDS) {
    const payload: Record<string, unknown> = { ...EMPTY_TRIP }
    delete payload[field]
    assertRejected(payload)
  }
})

test('rechaza id vacío o no string', () => {
  assertRejected({ ...EMPTY_TRIP, id: '' })

  for (const value of [123, null]) {
    assertRejected({ ...EMPTY_TRIP, id: value })
  }
})

test('rechaza updatedAt ausente o no string', () => {
  const withoutUpdatedAt: Record<string, unknown> = { ...EMPTY_TRIP }
  delete withoutUpdatedAt.updatedAt
  assertRejected(withoutUpdatedAt)

  for (const value of [123, null]) {
    assertRejected({ ...EMPTY_TRIP, updatedAt: value })
  }
})

test('descarta claves desconocidas anidadas y de nivel superior', () => {
  const parsed = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [{ id: 'carga-1' }],
    advances: [{ id: 'abono-1' }],
    expenses: [{ id: 'gasto-1' }],
    unknownTopLevel: 'ignorar',
  })

  assert.deepStrictEqual(parsed, EMPTY_TRIP)
  assert.equal('fuelLoads' in parsed, false)
  assert.equal('advances' in parsed, false)
  assert.equal('expenses' in parsed, false)
  assert.equal('unknownTopLevel' in parsed, false)
})
