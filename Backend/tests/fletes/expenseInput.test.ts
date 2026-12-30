import assert from 'node:assert/strict'
import test from 'node:test'
import {
  expenseInputSchema,
  replaceAllExpensesInputSchema,
  replaceTripExpensesInputSchema,
  tripExpenseInputSchema,
} from '../../src/features/fletes/expenseInput.js'

const VALID_EXPENSE = {
  id: 'gasto-1',
  tripId: 'flete-1',
  date: '2026-03-14',
  concept: 'Peaje',
  amount: 1500.5,
  category: 'toll',
  needsReview: false,
}

function parseOk(payload: unknown) {
  const parsed = expenseInputSchema.safeParse(payload)
  if (!parsed.success) {
    assert.fail(`expected accepted input: ${JSON.stringify(parsed.error.issues)}`)
  }
  return parsed.data
}

function assertRejected(payload: unknown): void {
  const parsed = expenseInputSchema.safeParse(payload)
  assert.equal(parsed.success, false, `expected rejected input: ${JSON.stringify(payload)}`)
}

test('acepta un gasto completo asociado a un flete', () => {
  assert.deepStrictEqual(parseOk(VALID_EXPENSE), VALID_EXPENSE)
})

test('needsReview por defecto es false y conserva true cuando llega', () => {
  const { needsReview: _needsReview, ...withoutNeedsReview } = VALID_EXPENSE
  assert.deepStrictEqual(parseOk(withoutNeedsReview), {
    ...withoutNeedsReview,
    needsReview: false,
  })
  assert.equal(parseOk({ ...VALID_EXPENSE, needsReview: true }).needsReview, true)
  assertRejected({ ...VALID_EXPENSE, needsReview: 'true' })
  assertRejected({ ...VALID_EXPENSE, needsReview: null })
})

test('acepta textos, fechas y montos vacíos del dominio en categorías distintas de other', () => {
  const parsed = parseOk({
    ...VALID_EXPENSE,
    date: '',
    concept: '',
    amount: null,
    category: 'toll',
    needsReview: false,
  })
  assert.equal(parsed.date, '')
  assert.equal(parsed.concept, '')
  assert.equal(parsed.amount, null)
})

test('rechaza id vacío o no string', () => {
  for (const id of ['', 123, null, undefined]) {
    assertRejected({ ...VALID_EXPENSE, id })
  }
})

test('tripId exige un string no vacío y rechaza null, vacío o no string', () => {
  assert.equal(parseOk({ ...VALID_EXPENSE, tripId: 'otro-flete' }).tripId, 'otro-flete')

  for (const tripId of [null, '', 123, true, undefined]) {
    assertRejected({ ...VALID_EXPENSE, tripId })
  }
})

test('date admite vacío o fecha real y rechaza fechas inválidas', () => {
  for (const date of ['', '2026-03-14']) {
    assert.equal(parseOk({ ...VALID_EXPENSE, date }).date, date)
  }

  const invalidDate = expenseInputSchema.safeParse({ ...VALID_EXPENSE, date: '2026-02-31' })
  assert.equal(invalidDate.success, false)
  assert.equal(invalidDate.error?.issues[0]?.message, 'Invalid date')

  for (const date of [
    '2026-02-31',
    '2026-13-01',
    '14-03-2026',
    '2026-3-14',
    '2026-03-14T10:00:00.000Z',
    null,
    20260314,
  ]) {
    assertRejected({ ...VALID_EXPENSE, date })
  }
})

test('concept es opcional en categorías distintas de other, admite hasta 120 caracteres y se recorta', () => {
  const { concept: _concept, ...withoutConcept } = VALID_EXPENSE
  assert.equal(parseOk(withoutConcept).concept, undefined)

  const atLimit = 'a'.repeat(120)
  assert.equal(parseOk({ ...VALID_EXPENSE, concept: atLimit }).concept, atLimit)
  assert.equal(parseOk({ ...VALID_EXPENSE, concept: '  Peaje  ' }).concept, 'Peaje')
  assertRejected({ ...VALID_EXPENSE, concept: 'a'.repeat(121) })
  assertRejected({ ...VALID_EXPENSE, concept: 123 })
  assertRejected({ ...VALID_EXPENSE, concept: null })

  for (const category of ['toll', 'parts', 'food', 'fares', 'fuel']) {
    const { concept: _concept, ...payload } = VALID_EXPENSE
    assert.equal(parseOk({ ...payload, category }).concept, undefined)
  }
})

test('other exige concept no vacío de 1 a 120 caracteres recortado en ambos schemas de gasto', () => {
  const other = { ...VALID_EXPENSE, category: 'other', concept: '  Almuerzo  ' }
  assert.equal(parseOk(other).concept, 'Almuerzo')
  assert.equal(parseOk({ ...other, concept: 'a'.repeat(120) }).concept, 'a'.repeat(120))

  const missing = { ...VALID_EXPENSE, category: 'other' }
  delete (missing as Record<string, unknown>).concept
  for (const invalid of [
    missing,
    { ...VALID_EXPENSE, category: 'other', concept: '' },
    { ...VALID_EXPENSE, category: 'other', concept: '   ' },
    { ...VALID_EXPENSE, category: 'other', concept: 'a'.repeat(121) },
  ]) {
    assert.equal(expenseInputSchema.safeParse(invalid).success, false)
    assert.equal(tripExpenseInputSchema.safeParse(invalid).success, false)
  }
})

test('el schema de gasto de flete también exige concept para other', () => {
  const { tripId: _tripId, concept: _concept, ...base } = VALID_EXPENSE
  assert.equal(
    tripExpenseInputSchema.safeParse({ ...base, category: 'other', concept: 'Peaje' }).success,
    true,
  )
  assert.equal(
    tripExpenseInputSchema.safeParse({ ...base, category: 'other', concept: '   ' }).success,
    false,
  )
  assert.equal(
    tripExpenseInputSchema.safeParse({ ...base, category: 'other' }).success,
    false,
  )
})

test('amount admite null, cero y positivos y rechaza negativos y no finitos', () => {
  for (const amount of [null, 0, 1500.5]) {
    assert.equal(parseOk({ ...VALID_EXPENSE, amount }).amount, amount)
  }

  for (const amount of [-1, -0.01, '1500', true, null]) {
    if (amount === null) continue
    assertRejected({ ...VALID_EXPENSE, amount })
  }

  for (const amount of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assertRejected({ ...VALID_EXPENSE, amount })
  }
})

test('category admite el catálogo vigente, fares y fuel legado, y rechaza otros valores', () => {
  for (const category of ['toll', 'parts', 'food', 'fares', 'other', 'fuel']) {
    const concept = category === 'other' ? 'Otros' : VALID_EXPENSE.concept
    assert.equal(parseOk({ ...VALID_EXPENSE, category, concept }).category, category)
  }

  for (const category of ['Fuel', 'Combustible', '', 'peaje', 'maintenance', null, 1]) {
    assertRejected({ ...VALID_EXPENSE, category })
  }
})

test('rechaza campos obligatorios ausentes', () => {
  for (const field of ['id', 'tripId', 'date', 'amount', 'category']) {
    const payload: Record<string, unknown> = { ...VALID_EXPENSE }
    delete payload[field]
    assertRejected(payload)
  }
})

test('el schema de gasto de flete ignora el tripId del item', () => {
  const parsed = replaceTripExpensesInputSchema.safeParse({
    expenses: [{ ...VALID_EXPENSE, tripId: 'otro-flete' }],
  })
  if (!parsed.success) {
    assert.fail(`expected accepted input: ${JSON.stringify(parsed.error.issues)}`)
  }
  assert.equal('tripId' in parsed.data.expenses[0]!, false)

  const withoutTripId = replaceTripExpensesInputSchema.safeParse({
    expenses: (() => {
      const { tripId: _tripId, ...rest } = VALID_EXPENSE
      return [rest]
    })(),
  })
  assert.equal(withoutTripId.success, true)
})

test('el schema de lista completa valida expenses y removed', () => {
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({ expenses: [VALID_EXPENSE] }).success,
    true,
  )
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({
      expenses: [VALID_EXPENSE],
      removed: ['gasto-0'],
    }).success,
    true,
  )
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({
      expenses: [VALID_EXPENSE],
      removed: [123],
    }).success,
    false,
  )
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({ expenses: 'no-es-lista' }).success,
    false,
  )
  assert.equal(replaceAllExpensesInputSchema.safeParse({}).success, false)
})

test('id y tripId aceptan hasta 200 caracteres y rechazan 201', () => {
  const maxId = 'a'.repeat(200)
  assert.equal(parseOk({ ...VALID_EXPENSE, id: maxId }).id, maxId)
  assert.equal(parseOk({ ...VALID_EXPENSE, tripId: maxId }).tripId, maxId)
  assertRejected({ ...VALID_EXPENSE, id: 'a'.repeat(201) })
  assertRejected({ ...VALID_EXPENSE, tripId: 'a'.repeat(201) })
})

test('expenses y removed aceptan hasta 5000 elementos y rechazan 5001', () => {
  const expenses = Array.from({ length: 5000 }, (_, index) => ({
    ...VALID_EXPENSE,
    id: `gasto-${index}`,
  }))
  const removed = Array.from({ length: 5000 }, (_, index) => `gasto-${index}`)

  assert.equal(
    replaceAllExpensesInputSchema.safeParse({ expenses }).success,
    true,
  )
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({ expenses: [VALID_EXPENSE], removed }).success,
    true,
  )
  assert.equal(
    replaceTripExpensesInputSchema.safeParse({ expenses }).success,
    true,
  )

  assert.equal(
    replaceAllExpensesInputSchema.safeParse({
      expenses: [...expenses, { ...VALID_EXPENSE, id: 'gasto-extra' }],
    }).success,
    false,
  )
  assert.equal(
    replaceAllExpensesInputSchema.safeParse({
      expenses: [VALID_EXPENSE],
      removed: [...removed, 'gasto-extra'],
    }).success,
    false,
  )
  assert.equal(
    replaceTripExpensesInputSchema.safeParse({
      expenses: [...expenses, { ...VALID_EXPENSE, id: 'gasto-extra' }],
    }).success,
    false,
  )
})
