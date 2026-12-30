import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { parseDecimal } from '../../src/shared/lib/number'
import {
  formatGroupedIntegerInput,
  formatGroupedIntegerInputWithCaret,
} from '../../src/features/fletes/domain/groupedInteger'

test('formatGroupedIntegerInput agrupa enteros con puntos de miles es-CL', () => {
  strictEqual(formatGroupedIntegerInput(''), '')
  strictEqual(formatGroupedIntegerInput('   '), '')
  strictEqual(formatGroupedIntegerInput('999'), '999')
  strictEqual(formatGroupedIntegerInput('1000'), '1.000')
  strictEqual(formatGroupedIntegerInput('120000'), '120.000')
  strictEqual(formatGroupedIntegerInput('1234567'), '1.234.567')
  strictEqual(formatGroupedIntegerInput('1.000.000'), '1.000.000')
  strictEqual(formatGroupedIntegerInput('1.0000'), '10.000')
  strictEqual(formatGroupedIntegerInput('10.0000'), '100.000')
  strictEqual(formatGroupedIntegerInput('100.0000'), '1.000.000')
  strictEqual(formatGroupedIntegerInput('0001234'), '1.234')
})

test('formatGroupedIntegerInput acepta valores pegados ya agrupados sin cambiar su valor', () => {
  strictEqual(formatGroupedIntegerInput('120.000'), '120.000')
  strictEqual(parseDecimal(formatGroupedIntegerInput('120.000')), 120000)
  strictEqual(formatGroupedIntegerInput('1.234.567'), '1.234.567')
  strictEqual(parseDecimal(formatGroupedIntegerInput('1.234.567')), 1234567)
})

test('formatGroupedIntegerInput no reescribe decimales, negativos ni texto inválido', () => {
  strictEqual(formatGroupedIntegerInput('25,25'), '25,25')
  strictEqual(parseDecimal(formatGroupedIntegerInput('25,25')), 25.25)
  strictEqual(formatGroupedIntegerInput('1.234,5'), '1.234,5')
  strictEqual(parseDecimal(formatGroupedIntegerInput('1.234,5')), 1234.5)
  strictEqual(formatGroupedIntegerInput('2.5'), '2.5')
  strictEqual(parseDecimal(formatGroupedIntegerInput('2.5')), 2.5)
  strictEqual(formatGroupedIntegerInput('1.234.56'), '1.234.56')
  strictEqual(parseDecimal(formatGroupedIntegerInput('1.234.56')), null)
  strictEqual(formatGroupedIntegerInput('-100'), '-100')
  strictEqual(parseDecimal(formatGroupedIntegerInput('-100')), -100)
  strictEqual(formatGroupedIntegerInput('abc'), 'abc')
  strictEqual(parseDecimal(formatGroupedIntegerInput('abc')), null)
})

test('formatGroupedIntegerInputWithCaret conserva el cursor al editar al final o en medio', () => {
  deepStrictEqual(formatGroupedIntegerInputWithCaret('120000', 6), {
    value: '120.000',
    caret: 7,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('120000', 4), {
    value: '120.000',
    caret: 5,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('120000', 3), {
    value: '120.000',
    caret: 3,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('120000', 1), {
    value: '120.000',
    caret: 1,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('120000', null), {
    value: '120.000',
    caret: null,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('1.0000', 6), {
    value: '10.000',
    caret: 6,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('25,25', 5), {
    value: '25,25',
    caret: 5,
  })
  deepStrictEqual(formatGroupedIntegerInputWithCaret('-100', 4), {
    value: '-100',
    caret: 4,
  })
})
