import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import * as advanceModule from '../../src/features/fletes/domain/advance'
import { advanceTotalOf } from '../../src/features/fletes/domain/tripMetrics'
import { newAdvance } from '../../src/features/fletes/ui/formDrafts'
import { sampleAdvance } from './fixtures'

test('Abonos tiene su catálogo con Combustible (efectivo), el placeholder exacto y el mensaje de Otros', () => {
  deepStrictEqual(advanceModule.advanceCategories, [
    'toll',
    'parts',
    'food',
    'fares',
    'fuel',
    'other',
  ])
  deepStrictEqual(advanceModule.advanceCategoryLabels, {
    toll: 'Peajes',
    parts: 'Repuestos',
    food: 'Alimentación',
    fares: 'Pasajes',
    fuel: 'Combustible (efectivo)',
    other: 'Otros',
  })
  strictEqual(advanceModule.advanceCategoryPlaceholder, 'Selecciona una categoría')
  strictEqual(
    advanceModule.otherAdvanceDescriptionRequiredMessage,
    'Completa la descripción del abono Otros',
  )
})

test('un abono nuevo arranca sin categoría seleccionada y no es contenido', () => {
  const empty = newAdvance()
  strictEqual(empty.category, null)
  strictEqual(empty.date, '')
  strictEqual(empty.concept, '')
  strictEqual(empty.amount, null)
  strictEqual(advanceModule.isContentfulAdvance(empty), false)
  strictEqual(advanceModule.advanceCategoryErrorOf(empty), null)
})

test('normalizeAdvanceCategory acepta solo el catálogo de abonos y deja null lo demás', () => {
  for (const category of ['toll', 'parts', 'food', 'fares', 'fuel', 'other']) {
    strictEqual(advanceModule.normalizeAdvanceCategory(category), category)
  }
  for (const value of [
    null,
    undefined,
    '',
    'Selecciona una categoría',
    'fuel-cash',
    'transporte',
    3,
  ]) {
    strictEqual(advanceModule.normalizeAdvanceCategory(value), null)
  }
})

test('un abono con contenido exige categoría real, sin coercionar el histórico a other', () => {
  const empty = sampleAdvance({ category: null })
  const legacyWithConcept = sampleAdvance({
    id: 'legado',
    category: null,
    concept: 'Peaje y petróleo',
    amount: 5000,
  })
  const legacyWithAmount = sampleAdvance({ id: 'monto', category: null, amount: 0 })
  const toll = sampleAdvance({ id: 'peaje', category: 'toll', amount: 0 })
  const fuel = sampleAdvance({ id: 'combustible', category: 'fuel', amount: 0 })
  const other = sampleAdvance({ id: 'otro', category: 'other' })

  strictEqual(advanceModule.isContentfulAdvance(empty), false)
  strictEqual(advanceModule.isContentfulAdvance(legacyWithConcept), true)
  strictEqual(advanceModule.isContentfulAdvance(legacyWithAmount), true)
  strictEqual(advanceModule.isContentfulAdvance(toll), true)
  strictEqual(advanceModule.isContentfulAdvance(other), true)

  strictEqual(advanceModule.advanceCategoryErrorOf(empty), null)
  strictEqual(
    advanceModule.advanceCategoryErrorOf(legacyWithConcept),
    advanceModule.advanceCategoryRequiredMessage,
  )
  strictEqual(advanceModule.advanceCategoryErrorOf(legacyWithAmount), advanceModule.advanceCategoryRequiredMessage)
  strictEqual(advanceModule.advanceCategoryErrorOf(toll), null)
  strictEqual(advanceModule.advanceCategoryErrorOf(fuel), null)
  strictEqual(advanceModule.advanceCategoryErrorOf(other), null)

  deepStrictEqual(
    advanceModule.invalidAdvanceCategoryIdsOf([
      empty,
      legacyWithConcept,
      toll,
      legacyWithAmount,
    ]),
    ['legado', 'monto'],
  )
})

test('Otros exige descripción recortada de 1 a 120 y el resto preserva concept', () => {
  strictEqual(advanceModule.otherAdvanceDescriptionMaxLength, 120)
  strictEqual(
    advanceModule.otherAdvanceDescriptionRequiredMessage,
    'Completa la descripción del abono Otros',
  )
  strictEqual(
    advanceModule.isValidOtherAdvanceDescription('  Peaje  '),
    true,
  )
  strictEqual(advanceModule.isValidOtherAdvanceDescription(''), false)
  strictEqual(advanceModule.isValidOtherAdvanceDescription('   '), false)
  strictEqual(advanceModule.isValidOtherAdvanceDescription('x'.repeat(120)), true)
  strictEqual(advanceModule.isValidOtherAdvanceDescription('x'.repeat(121)), false)
  strictEqual(advanceModule.normalizeOtherAdvanceDescription('  Peaje  '), 'Peaje')

  const otherEmpty = sampleAdvance({
    id: 'otro-vacio',
    category: 'other',
    concept: '   ',
    amount: 1000,
  })
  const otherValid = sampleAdvance({
    id: 'otro-ok',
    category: 'other',
    concept: '  Peaje  ',
    amount: 1000,
  })
  const otherLong = sampleAdvance({
    id: 'otro-largo',
    category: 'other',
    concept: 'x'.repeat(121),
    amount: 1000,
  })
  const toll = sampleAdvance({
    id: 'peaje',
    category: 'toll',
    concept: '  legado  ',
    amount: 1000,
  })

  strictEqual(
    advanceModule.otherAdvanceDescriptionErrorOf(otherEmpty),
    advanceModule.otherAdvanceDescriptionRequiredMessage,
  )
  strictEqual(advanceModule.otherAdvanceDescriptionErrorOf(otherValid), null)
  strictEqual(
    advanceModule.otherAdvanceDescriptionErrorOf(otherLong),
    advanceModule.otherAdvanceDescriptionTooLongMessage,
  )
  strictEqual(advanceModule.otherAdvanceDescriptionErrorOf(toll), null)
  deepStrictEqual(
    advanceModule.invalidOtherAdvanceDescriptionIdsOf([
      otherEmpty,
      otherValid,
      otherLong,
      toll,
    ]),
    ['otro-vacio', 'otro-largo'],
  )

  strictEqual(advanceModule.advanceConceptForSaveOf(otherValid), 'Peaje')
  strictEqual(advanceModule.advanceConceptForSaveOf(toll), '  legado  ')
  strictEqual(advanceModule.advanceConceptForSaveOf(otherEmpty), '')
})

test('los totales de abonos siguen sumando el histórico sin categoría e ignoran filas vacías', () => {
  const leash = sampleAdvance({
    id: 'legado',
    category: null,
    concept: 'Peaje',
    amount: 5000,
  })
  strictEqual(advanceTotalOf([newAdvance(), leash, sampleAdvance({ amount: 2500 })]), 7500)
})
