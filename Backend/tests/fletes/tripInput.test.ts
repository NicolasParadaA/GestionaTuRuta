import assert from 'node:assert/strict'
import test from 'node:test'
import {
  tripFinishedInputSchema,
  tripInputSchema,
  tripUpdateInputSchema,
} from '../../src/features/fletes/tripInput.js'

const EMPTY_TRIP = {
  id: 'flete-vacio-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '',
  deliveryDate: null,
  freightValue: null,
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

test('conserva los mensajes de fecha y hora inválidas', () => {
  const invalidDate = tripInputSchema.safeParse({ ...EMPTY_TRIP, date: '2026-02-31' })
  assert.equal(invalidDate.success, false)
  assert.equal(invalidDate.error?.issues[0]?.message, 'Invalid date')

  const invalidTime = tripInputSchema.safeParse({ ...EMPTY_TRIP, departure: '24:00' })
  assert.equal(invalidTime.success, false)
  assert.equal(invalidTime.error?.issues[0]?.message, 'Invalid time')
})

test('deliveryDate acepta null, vacío y fechas reales y rechaza fechas inválidas', () => {
  for (const deliveryDate of [null, '', '2026-03-15']) {
    const parsed = parseOk({ ...EMPTY_TRIP, deliveryDate })
    assert.equal(parsed.deliveryDate, deliveryDate)
  }

  for (const deliveryDate of [
    '2026-02-31',
    '2026-13-01',
    '14-03-2026',
    '2026-3-14',
    '2026-03-14T10:00:00.000Z',
    123,
  ]) {
    assertRejected({ ...EMPTY_TRIP, deliveryDate })
  }
})

test('freightValue acepta null, cero y positivos y rechaza negativos y no numéricos', () => {
  for (const freightValue of [null, 0, 1000000, 1250.5]) {
    const parsed = parseOk({ ...EMPTY_TRIP, freightValue })
    assert.equal(parsed.freightValue, freightValue)
  }

  for (const freightValue of [-1, -0.01, '1000000', true, Number.NaN, Number.POSITIVE_INFINITY]) {
    assertRejected({ ...EMPTY_TRIP, freightValue })
  }
})

test('omite freightValue y resuelve null en alta y actualización', () => {
  const legacyPayload: Record<string, unknown> = { ...EMPTY_TRIP }
  delete legacyPayload.freightValue
  assert.equal(parseOk(legacyPayload).freightValue, null)
  const update = tripUpdateInputSchema.safeParse(legacyPayload)
  assert.equal(update.success, true)
  if (update.success) assert.equal(update.data.freightValue, null)
})

test('omite deliveryDate y resuelve null en alta y actualización', () => {
  const legacyPayload: Record<string, unknown> = { ...EMPTY_TRIP }
  delete legacyPayload.deliveryDate
  assert.equal(parseOk(legacyPayload).deliveryDate, null)
  const update = tripUpdateInputSchema.safeParse(legacyPayload)
  assert.equal(update.success, true)
  if (update.success) assert.equal(update.data.deliveryDate, null)
})

test('deliveryDate no tiene restricción antes o después de la fecha de inicio', () => {
  assert.equal(parseOk({ ...EMPTY_TRIP, date: '2026-03-15', deliveryDate: '2026-03-14' }).deliveryDate, '2026-03-14')
  assert.equal(parseOk({ ...EMPTY_TRIP, date: '2026-03-15', deliveryDate: '2026-03-16' }).deliveryDate, '2026-03-16')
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
    expenses: [{ id: 'gasto-1' }],
    unknownTopLevel: 'ignorar',
  })

  assert.deepStrictEqual(parsed, EMPTY_TRIP)
  assert.equal('advances' in parsed, false)
  assert.equal('expenses' in parsed, false)
  assert.equal('unknownTopLevel' in parsed, false)
})

test('fuelLoads es opcional y conserva el orden de las cargas con datos completos e incompletos', () => {
  const parsedWithoutFuelLoads = parseOk(EMPTY_TRIP)
  assert.equal('fuelLoads' in parsedWithoutFuelLoads, false)

  const completeLoad = {
    id: 'carga-1',
    odometer: 104300.5,
    liters: 35.5,
    amount: 48000,
    paymentMethod: 'cash',
    fuelDate: '2026-03-14',
    fuelGuide: '  G-001  ',
    creditPaid: false,
    creditPaidAt: null,
  }
  const emptyLoad = { id: 'carga-2', odometer: null, liters: null, amount: null }
  const expectedFuelLoads = [
    { ...completeLoad, fuelGuide: 'G-001' },
    {
      ...emptyLoad,
      paymentMethod: null,
      fuelDate: null,
      fuelGuide: null,
      creditPaid: false,
      creditPaidAt: null,
    },
  ]
  const parsed = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [
      { ...completeLoad, unknownNestedKey: 'ignorar' },
      emptyLoad,
    ],
  })

  assert.deepStrictEqual(parsed.fuelLoads, expectedFuelLoads)
  assert.equal(parsed.fuelLoads[0] !== undefined && 'unknownNestedKey' in parsed.fuelLoads[0], false)
})

test('acepta fuelLoads vacío', () => {
  const parsed = parseOk({ ...EMPTY_TRIP, fuelLoads: [] })
  assert.deepStrictEqual(parsed.fuelLoads, [])
})

test('paymentMethod acepta los ids canónicos en cargas con contenido, null en cargas vacías y rechaza etiquetas u otros valores', () => {
  for (const paymentMethod of ['cash', 'shell', 'copec']) {
    const parsed = parseOk({
      ...EMPTY_TRIP,
      fuelLoads: [
        {
          id: 'carga-1',
          odometer: null,
          liters: null,
          amount: null,
          paymentMethod,
          fuelDate: '2026-03-14',
          fuelGuide: 'G-001',
        },
      ],
    })
    assert.equal(parsed.fuelLoads?.[0]?.paymentMethod, paymentMethod)
  }

  const nullEmpty = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [{ id: 'carga-1', odometer: null, liters: null, amount: null, paymentMethod: null }],
  })
  assert.equal(nullEmpty.fuelLoads?.[0]?.paymentMethod, null)

  const omitted = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [{ id: 'carga-1', odometer: null, liters: null, amount: null }],
  })
  assert.equal(omitted.fuelLoads?.[0]?.paymentMethod, null)

  for (const paymentMethod of ['Efectivo', 'Shell', 'Copec', 'efectivo', '', 1, true]) {
    assertRejected({
      ...EMPTY_TRIP,
      fuelLoads: [
        {
          id: 'carga-1',
          odometer: null,
          liters: null,
          amount: null,
          paymentMethod,
          fuelDate: '2026-03-14',
          fuelGuide: 'G-001',
        },
      ],
    })
  }
})

test('una carga con contenido exige método, fecha real no futura y guía recortada de 1 a 40 caracteres', () => {
  const baseLoad = {
    id: 'carga-1',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'shell',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-001',
  }
  const parsed = parseOk({ ...EMPTY_TRIP, fuelLoads: [baseLoad] })
  assert.deepStrictEqual(parsed.fuelLoads?.[0], {
    ...baseLoad,
    creditPaid: false,
    creditPaidAt: null,
  })

  const today = new Date().toISOString().slice(0, 10)
  const tomorrowDate = new Date(`${today}T00:00:00.000Z`)
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1)
  const tomorrow = tomorrowDate.toISOString().slice(0, 10)
  assert.equal(
    parseOk({ ...EMPTY_TRIP, fuelLoads: [{ ...baseLoad, fuelDate: today }] }).fuelLoads?.[0]
      ?.fuelDate,
    today,
  )

  const guideAtLimit = 'g'.repeat(40)
  assert.equal(
    parseOk({
      ...EMPTY_TRIP,
      fuelLoads: [{ ...baseLoad, fuelGuide: `  ${guideAtLimit}  ` }],
    }).fuelLoads?.[0]?.fuelGuide,
    guideAtLimit,
  )

  for (const load of [
    { ...baseLoad, paymentMethod: null },
    { ...baseLoad, fuelDate: null },
    { ...baseLoad, fuelDate: '' },
    { ...baseLoad, fuelDate: '2026-02-31' },
    { ...baseLoad, fuelDate: tomorrow },
    { ...baseLoad, fuelGuide: null },
    { ...baseLoad, fuelGuide: '' },
    { ...baseLoad, fuelGuide: '   ' },
    { ...baseLoad, fuelGuide: 'g'.repeat(41) },
    { id: 'carga-1', odometer: null, liters: 10, amount: null, paymentMethod: null },
    { id: 'carga-1', odometer: null, liters: null, amount: null, paymentMethod: 'shell' },
    {
      id: 'carga-1',
      odometer: null,
      liters: null,
      amount: null,
      paymentMethod: 'shell',
      fuelDate: '2026-03-14',
    },
  ]) {
    assertRejected({ ...EMPTY_TRIP, fuelLoads: [load] })
  }

  const emptyLoad = { id: 'carga-vacia', odometer: null, liters: null, amount: null }
  assert.deepStrictEqual(
    parseOk({ ...EMPTY_TRIP, fuelLoads: [emptyLoad] }).fuelLoads?.[0],
    {
      ...emptyLoad,
      paymentMethod: null,
      fuelDate: null,
      fuelGuide: null,
      creditPaid: false,
      creditPaidAt: null,
    },
  )
})

test('creditPaid y creditPaidAt se validan y conservan en el alta y la actualización', () => {
  const baseLoad = {
    id: 'carga-credito',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'shell',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-CREDITO',
  }
  const paidAt = '2026-03-15T12:30:00.000Z'
  const paid = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [{ ...baseLoad, creditPaid: true, creditPaidAt: paidAt }],
  })
  assert.equal(paid.fuelLoads?.[0]?.creditPaid, true)
  assert.equal(paid.fuelLoads?.[0]?.creditPaidAt, paidAt)

  for (const creditPaidAt of ['', 'no-es-fecha', '2026-02-31T10:00:00.000Z', 123]) {
    assertRejected({
      ...EMPTY_TRIP,
      fuelLoads: [{ ...baseLoad, creditPaid: true, creditPaidAt }],
    })
  }
  assertRejected({
    ...EMPTY_TRIP,
    fuelLoads: [{ ...baseLoad, creditPaid: 'true' }],
  })

  const { id: _id, ...withoutId } = EMPTY_TRIP
  const update = tripUpdateInputSchema.safeParse({
    ...withoutId,
    fuelLoads: [baseLoad],
  })
  if (!update.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(update.error.issues)}`)
  }
  assert.equal('creditPaid' in (update.data.fuelLoads?.[0] ?? {}), false)
  assert.equal('creditPaidAt' in (update.data.fuelLoads?.[0] ?? {}), false)
})

test('rechaza una carga de combustible inválida', () => {
  const validLoad = {
    id: 'carga-1',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'cash',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-001',
  }

  for (const load of [
    { ...validLoad, id: '' },
    { ...validLoad, id: 123 },
    { ...validLoad, id: null },
    { ...validLoad, odometer: -1 },
    { ...validLoad, liters: -0.01 },
    { ...validLoad, amount: '1000' },
    { ...validLoad, odometer: true },
    { ...validLoad, liters: null, amount: null, odometer: null, id: '' },
    { id: 'carga-1', liters: 10, amount: 1000 },
    { id: 'carga-1', odometer: 100, amount: 1000 },
    { id: 'carga-1', odometer: 100, liters: 10 },
  ]) {
    assertRejected({ ...EMPTY_TRIP, fuelLoads: [load] })
  }

  for (const value of [Number.NaN, Number.POSITIVE_INFINITY]) {
    assertRejected({ ...EMPTY_TRIP, fuelLoads: [{ ...validLoad, odometer: value }] })
    assertRejected({ ...EMPTY_TRIP, fuelLoads: [{ ...validLoad, liters: value }] })
    assertRejected({ ...EMPTY_TRIP, fuelLoads: [{ ...validLoad, amount: value }] })
  }

  assertRejected({ ...EMPTY_TRIP, fuelLoads: 'no-es-lista' })
  assertRejected({ ...EMPTY_TRIP, fuelLoads: [null] })
})

test('el schema de entrada acepta guías repetidas para que el conflicto se resuelva con 409 en la API', () => {
  const load = {
    id: 'carga-1',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'shell',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-001',
  }
  const parsed = parseOk({
    ...EMPTY_TRIP,
    fuelLoads: [
      load,
      { ...load, id: 'carga-2', fuelGuide: '  g-001  ' },
    ],
  })
  assert.equal(parsed.fuelLoads?.length, 2)
})

test('advances es opcional y conserva el orden de los abonos con fechas y montos incompletos', () => {
  const parsedWithoutAdvances = parseOk(EMPTY_TRIP)
  assert.equal('advances' in parsedWithoutAdvances, false)

  const advances = [
    { id: 'abono-2', date: '2026-03-14', category: 'toll', concept: 'Peaje y petróleo', amount: 45000 },
    { id: 'abono-1', date: '', category: null, concept: '', amount: null },
    { id: 'abono-3', date: '', category: 'food', concept: 'Almuerzo', amount: 0 },
  ]
  const parsed = parseOk({
    ...EMPTY_TRIP,
    advances: [
      { ...advances[0], unknownNestedKey: 'ignorar' },
      ...advances.slice(1),
    ],
  })

  assert.deepStrictEqual(parsed.advances, advances)
  assert.equal(
    parsed.advances[0] !== undefined && 'unknownNestedKey' in parsed.advances[0],
    false,
  )
})

test('acepta advances vacío', () => {
  const parsed = parseOk({ ...EMPTY_TRIP, advances: [] })
  assert.deepStrictEqual(parsed.advances, [])
})

test('acepta un abono con concepto de 120 caracteres', () => {
  const concept = 'a'.repeat(120)
  const parsed = parseOk({
    ...EMPTY_TRIP,
    advances: [{ id: 'abono-1', date: '2026-03-14', category: 'other', concept, amount: 45000 }],
  })
  assert.equal(parsed.advances[0]?.concept, concept)
})

test('acepta las categorías del catálogo de abonos, incluida fuel, en alta y actualización', () => {
  for (const category of ['toll', 'parts', 'food', 'fares', 'fuel', 'other']) {
    const concept = category === 'other' ? 'Estacionamiento' : undefined
    const advance = {
      id: `abono-${category}`,
      date: '2026-03-14',
      category,
      ...(concept === undefined ? {} : { concept }),
      amount: 45000,
    }
    const parsed = parseOk({ ...EMPTY_TRIP, advances: [advance] })
    assert.equal(parsed.advances?.[0]?.category, category)
    assert.equal(parsed.advances?.[0]?.concept, concept ?? '')

    const { id: _id, ...withoutId } = EMPTY_TRIP
    const updated = tripUpdateInputSchema.safeParse({ ...withoutId, advances: [advance] })
    if (!updated.success) {
      assert.fail(`expected accepted update: ${JSON.stringify(updated.error.issues)}`)
    }
    assert.equal(updated.data.advances?.[0]?.category, category)
    assert.equal(updated.data.advances?.[0]?.concept, concept ?? '')
  }
})

test('other exige concepto recortado de 1 a 120 y las demás categorías lo admiten opcional y conservan su texto', () => {
  const other = { id: 'abono-other', date: '2026-03-14', category: 'other', amount: 45000 }
  assert.equal(
    parseOk({ ...EMPTY_TRIP, advances: [{ ...other, concept: '  Almuerzo  ' }] }).advances?.[0]?.concept,
    'Almuerzo',
  )
  const atLimit = 'a'.repeat(120)
  assert.equal(
    parseOk({ ...EMPTY_TRIP, advances: [{ ...other, concept: `  ${atLimit}  ` }] }).advances?.[0]?.concept,
    atLimit,
  )

  const toll = { id: 'abono-toll', date: '2026-03-14', category: 'toll', amount: 45000 }
  assert.equal(parseOk({ ...EMPTY_TRIP, advances: [toll] }).advances?.[0]?.concept, '')
  assert.equal(
    parseOk({ ...EMPTY_TRIP, advances: [{ ...toll, concept: '  Peaje  ' }] }).advances?.[0]?.concept,
    '  Peaje  ',
  )

  for (const invalidOther of [
    other,
    { ...other, concept: '' },
    { ...other, concept: '   ' },
    { ...other, concept: 'a'.repeat(121) },
    { ...other, date: '', amount: null },
    { ...other, date: '', amount: null, concept: '   ' },
  ]) {
    assertRejected({ ...EMPTY_TRIP, advances: [invalidOther] })
  }
})

test('rechaza categorías inválidas y abonos con contenido sin categoría', () => {
  const validAdvance = {
    id: 'abono-1',
    date: '2026-03-14',
    category: 'toll',
    concept: 'Peaje',
    amount: 45000,
  }

  for (const category of ['Peaje', 'toll ', '', 'fuel-cash', 1, true]) {
    assertRejected({ ...EMPTY_TRIP, advances: [{ ...validAdvance, category }] })
    assertRejected({
      ...EMPTY_TRIP,
      advances: [{ id: 'abono-vacio', date: '', category, concept: '', amount: null }],
    })
  }

  const { category: _category, ...withoutCategory } = validAdvance
  assertRejected({ ...EMPTY_TRIP, advances: [withoutCategory] })
  assertRejected({ ...EMPTY_TRIP, advances: [{ ...validAdvance, category: null }] })
  assertRejected({ ...EMPTY_TRIP, advances: [{ id: 'abono-1', date: '', concept: '', amount: 100 }] })

  const placeholder = { id: 'abono-vacio', date: '', concept: '', amount: null }
  assert.deepStrictEqual(
    parseOk({ ...EMPTY_TRIP, advances: [placeholder] }).advances?.[0],
    { ...placeholder, category: null },
  )
  assert.deepStrictEqual(
    parseOk({ ...EMPTY_TRIP, advances: [{ ...placeholder, category: null }] }).advances?.[0],
    { ...placeholder, category: null },
  )
})

test('rechaza un abono inválido', () => {
  const validAdvance = {
    id: 'abono-1',
    date: '2026-03-14',
    category: 'toll',
    concept: 'Peaje',
    amount: 45000,
  }

  for (const advance of [
    { ...validAdvance, id: '' },
    { ...validAdvance, id: 123 },
    { ...validAdvance, id: null },
    { ...validAdvance, date: '2026-02-31' },
    { ...validAdvance, date: '14-03-2026' },
    { ...validAdvance, date: null },
    { ...validAdvance, concept: 123 },
    { ...validAdvance, concept: 'a'.repeat(121) },
    { ...validAdvance, concept: null },
    { ...validAdvance, amount: -1 },
    { ...validAdvance, amount: -0.01 },
    { ...validAdvance, amount: '45000' },
    { ...validAdvance, amount: true },
    { id: 'abono-1', date: '2026-03-14', concept: 'Peaje' },
    { id: 'abono-1', date: '2026-03-14', amount: 100 },
    { id: 'abono-1', concept: 'Peaje', amount: 100 },
    { date: '2026-03-14', concept: 'Peaje', amount: 100 },
  ]) {
    assertRejected({ ...EMPTY_TRIP, advances: [advance] })
  }

  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assertRejected({ ...EMPTY_TRIP, advances: [{ ...validAdvance, amount }] })
  }

  assertRejected({ ...EMPTY_TRIP, advances: 'no-es-lista' })
  assertRejected({ ...EMPTY_TRIP, advances: null })
  assertRejected({ ...EMPTY_TRIP, advances: [null] })
})

test('la entrada de actualización acepta el núcleo sin id y descarta el id del body', () => {
  const { id: _id, ...withoutId } = EMPTY_TRIP

  const parsedWithoutId = tripUpdateInputSchema.safeParse(withoutId)
  if (!parsedWithoutId.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(parsedWithoutId.error.issues)}`)
  }
  assert.deepStrictEqual(parsedWithoutId.data, withoutId)

  const parsedWithBodyId = tripUpdateInputSchema.safeParse({ ...withoutId, id: 'otro-id' })
  if (!parsedWithBodyId.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(parsedWithBodyId.error.issues)}`)
  }
  assert.deepStrictEqual(parsedWithBodyId.data, withoutId)
  assert.equal('id' in parsedWithBodyId.data, false)
})

test('la entrada de actualización aplica las mismas reglas del núcleo que el alta', () => {
  const { id: _id, ...withoutId } = EMPTY_TRIP

  for (const invalid of [
    { ...withoutId, date: '2026-02-31' },
    { ...withoutId, deliveryDate: '2026-02-31' },
    { ...withoutId, guide: 'a'.repeat(41) },
    { ...withoutId, origin: 'a'.repeat(121) },
    { ...withoutId, destination: 'a'.repeat(121) },
    { ...withoutId, product: 'a'.repeat(121) },
    { ...withoutId, notes: 'a'.repeat(501) },
    { ...withoutId, weight: -1 },
    { ...withoutId, departure: '24:00' },
    { ...withoutId, arrival: '8:15' },
  ]) {
    assert.equal(tripUpdateInputSchema.safeParse(invalid).success, false)
  }

  const missingUpdatedAt: Record<string, unknown> = { ...withoutId }
  delete missingUpdatedAt.updatedAt
  assert.equal(tripUpdateInputSchema.safeParse(missingUpdatedAt).success, false)
})

test('la entrada de actualización acepta fuelLoads opcional y lo valida', () => {
  const { id: _id, ...withoutId } = EMPTY_TRIP
  const fuelLoads = [
    {
      id: 'carga-1',
      odometer: null,
      liters: 12.5,
      amount: null,
      paymentMethod: 'shell',
      fuelDate: '2026-03-14',
      fuelGuide: 'G-001',
    },
  ]

  const parsed = tripUpdateInputSchema.safeParse({ ...withoutId, fuelLoads })
  if (!parsed.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(parsed.error.issues)}`)
  }
  assert.deepStrictEqual(parsed.data, {
    ...withoutId,
    fuelLoads: [{ ...fuelLoads[0], fuelDate: '2026-03-14', fuelGuide: 'G-001' }],
  })

  assert.equal(
    tripUpdateInputSchema.safeParse({ ...withoutId, fuelLoads: [{ id: '', odometer: null, liters: null, amount: null }] }).success,
    false,
  )
})

test('el alta y la actualización descartan finished para que solo el endpoint lo cambie', () => {
  const parsedPost = parseOk({ ...EMPTY_TRIP, finished: true })
  assert.equal('finished' in parsedPost, false)

  const { id: _id, ...withoutId } = EMPTY_TRIP
  const parsedUpdate = tripUpdateInputSchema.safeParse({ ...withoutId, finished: true })
  if (!parsedUpdate.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(parsedUpdate.error.issues)}`)
  }
  assert.equal('finished' in parsedUpdate.data, false)
})

test('el schema de terminar/reabrir solo acepta finished booleano', () => {
  for (const finished of [true, false]) {
    const parsed = tripFinishedInputSchema.safeParse({ finished })
    if (!parsed.success) {
      assert.fail(`expected accepted finished: ${JSON.stringify(parsed.error.issues)}`)
    }
    assert.deepStrictEqual(parsed.data, { finished })
  }

  for (const payload of [
    {},
    { finished: 'true' },
    { finished: null },
    { finished: 1 },
    { finished: undefined },
    null,
  ]) {
    assert.equal(tripFinishedInputSchema.safeParse(payload).success, false)
  }
})

test('la entrada de actualización acepta advances opcional y lo valida', () => {
  const { id: _id, ...withoutId } = EMPTY_TRIP
  const advances = [
    { id: 'abono-1', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: null },
  ]

  const parsed = tripUpdateInputSchema.safeParse({ ...withoutId, advances })
  if (!parsed.success) {
    assert.fail(`expected accepted update: ${JSON.stringify(parsed.error.issues)}`)
  }
  assert.deepStrictEqual(parsed.data, { ...withoutId, advances })

  assert.equal(
    tripUpdateInputSchema.safeParse({
      ...withoutId,
      advances: [{ id: '', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: null }],
    }).success,
    false,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({
      ...withoutId,
      advances: [{ id: 'abono-1', date: '2026-02-31', category: 'toll', concept: 'Peaje', amount: null }],
    }).success,
    false,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({
      ...withoutId,
      advances: [{ id: 'abono-1', date: '2026-03-14', category: 'fuel-cash', concept: 'Peaje', amount: null }],
    }).success,
    false,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({
      ...withoutId,
      advances: [{ id: 'abono-1', date: '2026-03-14', category: 'other', concept: '   ', amount: null }],
    }).success,
    false,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({
      ...withoutId,
      advances: [{ id: 'abono-1', date: '', concept: '', amount: null }],
    }).success,
    true,
  )
})

test('id acepta hasta 200 caracteres y rechaza 201 en el flete y sus hijos', () => {
  const maxId = 'a'.repeat(200)
  assert.equal(parseOk({ ...EMPTY_TRIP, id: maxId }).id, maxId)
  assertRejected({ ...EMPTY_TRIP, id: 'a'.repeat(201) })

  const fuelLoad = { id: maxId, odometer: null, liters: null, amount: null }
  const advance = { id: maxId, date: '', category: null, concept: '', amount: null }
  assert.equal(parseOk({ ...EMPTY_TRIP, fuelLoads: [fuelLoad] }).fuelLoads?.[0]?.id, maxId)
  assert.equal(parseOk({ ...EMPTY_TRIP, advances: [advance] }).advances?.[0]?.id, maxId)

  assertRejected({ ...EMPTY_TRIP, fuelLoads: [{ ...fuelLoad, id: 'a'.repeat(201) }] })
  assertRejected({ ...EMPTY_TRIP, advances: [{ ...advance, id: 'a'.repeat(201) }] })
})

test('updatedAt acepta hasta 64 caracteres y rechaza 65 en alta y actualización', () => {
  const maxUpdatedAt = 'a'.repeat(64)
  assert.equal(parseOk({ ...EMPTY_TRIP, updatedAt: maxUpdatedAt }).updatedAt, maxUpdatedAt)
  assertRejected({ ...EMPTY_TRIP, updatedAt: 'a'.repeat(65) })

  const { id: _id, ...withoutId } = EMPTY_TRIP
  assert.equal(
    tripUpdateInputSchema.safeParse({ ...withoutId, updatedAt: maxUpdatedAt }).success,
    true,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({ ...withoutId, updatedAt: 'a'.repeat(65) }).success,
    false,
  )
})

test('fuelLoads y advances aceptan hasta 500 elementos y rechazan 501', () => {
  const fuelLoads = Array.from({ length: 500 }, (_, index) => ({
    id: `carga-${index}`,
    odometer: null,
    liters: null,
    amount: null,
  }))
  const advances = Array.from({ length: 500 }, (_, index) => ({
    id: `abono-${index}`,
    date: '',
    concept: '',
    amount: null,
  }))

  assert.equal(parseOk({ ...EMPTY_TRIP, fuelLoads }).fuelLoads?.length, 500)
  assert.equal(parseOk({ ...EMPTY_TRIP, advances }).advances?.length, 500)
  assertRejected({
    ...EMPTY_TRIP,
    fuelLoads: [...fuelLoads, { id: 'carga-extra', odometer: null, liters: null, amount: null }],
  })
  assertRejected({
    ...EMPTY_TRIP,
    advances: [...advances, { id: 'abono-extra', date: '', concept: '', amount: null }],
  })
})

test('rechaza ids duplicados en fuelLoads o advances en alta y actualización', () => {
  const duplicateFuelLoads = [
    {
      id: 'carga-1',
      odometer: 100,
      liters: 10,
      amount: 1000,
      paymentMethod: 'shell',
      fuelDate: '2026-03-14',
      fuelGuide: 'G-001',
    },
    {
      id: 'carga-1',
      odometer: 200,
      liters: 20,
      amount: 2000,
      paymentMethod: 'shell',
      fuelDate: '2026-03-14',
      fuelGuide: 'G-002',
    },
  ]
  const duplicateAdvances = [
    { id: 'abono-1', date: '', category: 'toll', concept: 'Peaje', amount: 100 },
    { id: 'abono-1', date: '', category: 'other', concept: 'Otro', amount: 200 },
  ]

  assertRejected({ ...EMPTY_TRIP, fuelLoads: duplicateFuelLoads })
  assertRejected({ ...EMPTY_TRIP, advances: duplicateAdvances })

  const { id: _id, ...withoutId } = EMPTY_TRIP
  assert.equal(
    tripUpdateInputSchema.safeParse({ ...withoutId, fuelLoads: duplicateFuelLoads }).success,
    false,
  )
  assert.equal(
    tripUpdateInputSchema.safeParse({ ...withoutId, advances: duplicateAdvances }).success,
    false,
  )
  assert.equal(tripUpdateInputSchema.safeParse(withoutId).success, true)
})
