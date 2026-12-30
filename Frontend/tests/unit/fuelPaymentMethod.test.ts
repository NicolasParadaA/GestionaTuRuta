import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  fuelLoadHasMissingData,
  fuelPaymentMethodLabels,
  fuelPaymentMethods,
  hasFuelPaymentMethod,
  isContentfulFuelLoad,
  normalizeFuelPaymentMethod,
} from '../../src/features/fletes/domain/fuelLoad'
import * as fuelLoadModule from '../../src/features/fletes/domain/fuelLoad'
import { sampleFuelLoad } from './fixtures'

test('los métodos de combustible usan ids canónicos y etiquetas exactas', () => {
  deepStrictEqual(fuelPaymentMethods, ['cash', 'shell', 'copec'])
  deepStrictEqual(fuelPaymentMethodLabels, {
    cash: 'Efectivo',
    shell: 'Shell (crédito)',
    copec: 'Copec (crédito)',
  })
})

test('normalizeFuelPaymentMethod acepta solo ids canónicos y deja null el resto', () => {
  strictEqual(normalizeFuelPaymentMethod('cash'), 'cash')
  strictEqual(normalizeFuelPaymentMethod('shell'), 'shell')
  strictEqual(normalizeFuelPaymentMethod('copec'), 'copec')
  strictEqual(normalizeFuelPaymentMethod('Efectivo'), null)
  strictEqual(normalizeFuelPaymentMethod('Shell'), null)
  strictEqual(normalizeFuelPaymentMethod('Copec'), null)
  strictEqual(normalizeFuelPaymentMethod(''), null)
  strictEqual(normalizeFuelPaymentMethod(null), null)
  strictEqual(normalizeFuelPaymentMethod(undefined), null)
})

test('isContentfulFuelLoad incluye una carga con método aunque los datos numéricos falten', () => {
  strictEqual(isContentfulFuelLoad(sampleFuelLoad()), false)
  strictEqual(isContentfulFuelLoad(sampleFuelLoad({ paymentMethod: 'cash' })), true)
  strictEqual(isContentfulFuelLoad(sampleFuelLoad({ amount: 0 })), true)
})

test('el placeholder de método de pago es visible, no válido y no se trata como efectivo ni crédito', () => {
  strictEqual(fuelLoadModule.fuelPaymentMethodPlaceholder, 'Selecciona el método de pago')
  strictEqual(
    normalizeFuelPaymentMethod(fuelLoadModule.fuelPaymentMethodPlaceholder),
    null,
  )
  strictEqual(normalizeFuelPaymentMethod('Falta especificar'), null)
  const placeholder = sampleFuelLoad({
    paymentMethod: normalizeFuelPaymentMethod(fuelLoadModule.fuelPaymentMethodPlaceholder),
  })
  strictEqual(hasFuelPaymentMethod(placeholder), false)
  strictEqual(fuelLoadModule.isCreditFuelLoad(placeholder), false)
})

test('hasFuelPaymentMethod distingue método asignado de Falta especificar', () => {
  strictEqual(hasFuelPaymentMethod(sampleFuelLoad({ paymentMethod: null })), false)
  strictEqual(hasFuelPaymentMethod(sampleFuelLoad({ paymentMethod: 'copec' })), true)
})

test('fuelLoadHasMissingData detecta una carga migrada con datos numéricos incompletos', () => {
  strictEqual(
    fuelLoadHasMissingData(
      sampleFuelLoad({ odometer: null, liters: null, amount: 587103, paymentMethod: null }),
    ),
    true,
  )
  strictEqual(
    fuelLoadHasMissingData(
      sampleFuelLoad({ odometer: 10, liters: 5, amount: 100, paymentMethod: null }),
    ),
    false,
  )
})
