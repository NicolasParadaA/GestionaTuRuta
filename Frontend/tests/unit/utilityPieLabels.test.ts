import { ok, strictEqual, deepStrictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  utilityPieGeometry,
  utilityPieLabelsOf,
} from '../../src/features/fletes/ui/utilityPieLabels'

const slice = (id: string, percent: number, startAngle: number, endAngle: number, text = `${percent}%`) => ({
  id,
  text,
  percent,
  startAngle,
  endAngle,
})

const assertNear = (actual: number, expected: number, tolerance = 1e-6) => {
  ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  )
}

test('ubica dentro las porciones de al menos 8% en el radio medio de su ángulo', () => {
  const labels = utilityPieLabelsOf(
    [
      slice('top-right', 25, 0, 90),
      slice('bottom-right', 25, 90, 180),
      slice('bottom-left', 25, 180, 270),
      slice('top-left', 25, 270, 360),
    ],
    false,
  )

  strictEqual(labels.length, 4)
  for (const label of labels) {
    strictEqual(label.placement, 'inside')
    strictEqual(label.textAnchor, 'middle')
    deepStrictEqual(label.leaderPoints, null)
  }

  const [topRight, bottomRight, bottomLeft, topLeft] = labels
  if (
    topRight === undefined ||
    bottomRight === undefined ||
    bottomLeft === undefined ||
    topLeft === undefined
  ) {
    throw new Error('faltan etiquetas interiores')
  }

  const { centerX, centerY, insideRadius } = utilityPieGeometry
  assertNear(topRight.x, centerX + insideRadius / Math.SQRT2)
  assertNear(topRight.y, centerY - insideRadius / Math.SQRT2)
  assertNear(bottomRight.x, centerX + insideRadius / Math.SQRT2)
  assertNear(bottomRight.y, centerY + insideRadius / Math.SQRT2)
  assertNear(bottomLeft.x, centerX - insideRadius / Math.SQRT2)
  assertNear(bottomLeft.y, centerY + insideRadius / Math.SQRT2)
  assertNear(topLeft.x, centerX - insideRadius / Math.SQRT2)
  assertNear(topLeft.y, centerY - insideRadius / Math.SQRT2)
})

test('mantiene interiores los porcentajes del ejemplo 13%, 8,7%, 23,2% y 55,1%', () => {
  const labels = utilityPieLabelsOf(
    [
      slice('rampla', 13, 0, 46.8, '13%'),
      slice('commission', 8.7, 46.8, 78.12, '8,7%'),
      slice('expenses', 23.2, 78.12, 161.64, '23,2%'),
      slice('utility', 55.1, 161.64, 360, '55,1%'),
    ],
    false,
  )

  deepStrictEqual(
    labels.map((label) => [label.text, label.placement, label.leaderPoints]),
    [
      ['13%', 'inside', null],
      ['8,7%', 'inside', null],
      ['23,2%', 'inside', null],
      ['55,1%', 'inside', null],
    ],
  )
})

test('usa el umbral de 8% y saca al exterior las porciones más angostas con línea guía', () => {
  const labels = utilityPieLabelsOf(
    [
      slice('boundary', 8, 0, 28.8, '8%'),
      slice('narrow', 7.9, 28.8, 57.24, '7,9%'),
    ],
    false,
  )

  const [boundary, narrow] = labels
  if (boundary === undefined || narrow === undefined) throw new Error('faltan etiquetas')

  strictEqual(boundary.placement, 'inside')
  deepStrictEqual(boundary.leaderPoints, null)

  strictEqual(narrow.placement, 'external')
  strictEqual(narrow.leaderPoints?.length, 3)
  const leader = narrow.leaderPoints
  if (leader === null) throw new Error('la etiqueta externa no tiene línea guía')
  const [anchor] = leader
  if (anchor === undefined) throw new Error('la línea guía no tiene origen')
  const midAngle = (28.8 + 57.24) / 2
  const radians = ((midAngle - 90) * Math.PI) / 180
  assertNear(
    anchor.x,
    utilityPieGeometry.centerX + utilityPieGeometry.externalAnchorRadius * Math.cos(radians),
  )
  assertNear(
    anchor.y,
    utilityPieGeometry.centerY + utilityPieGeometry.externalAnchorRadius * Math.sin(radians),
  )
  const label = labels.find((candidate) => candidate.id === 'narrow')
  ok(label !== undefined)
  ok(label.textAnchor === 'start' || label.textAnchor === 'end')
  ok(label.x !== utilityPieGeometry.centerX)
})

test('separa verticalmente etiquetas externas del mismo lado sin salir del área de dibujo', () => {
  const labels = utilityPieLabelsOf(
    [
      slice('upper', 2, 82, 89.2, '2%'),
      slice('lower', 2, 89.2, 96.4, '2%'),
      slice('bottom-a', 2, 150, 157.2, '2%'),
      slice('bottom-b', 2, 157.2, 164.4, '2%'),
    ],
    false,
  )

  strictEqual(labels.length, 4)
  for (const label of labels) {
    strictEqual(label.placement, 'external')
    strictEqual(label.textAnchor, 'start')
    ok(label.leaderPoints !== null)
    ok(label.y >= utilityPieGeometry.externalMinY)
    ok(label.y <= utilityPieGeometry.externalMaxY)
    ok(label.x <= utilityPieGeometry.width)
    for (const point of label.leaderPoints) {
      ok(point.x >= 0 && point.x <= utilityPieGeometry.width)
      ok(point.y >= 0 && point.y <= utilityPieGeometry.height)
    }
  }

  const sorted = [...labels].sort((a, b) => a.y - b.y)
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]
    const current = sorted[index]
    if (previous === undefined || current === undefined) continue
    ok(
      current.y - previous.y >= utilityPieGeometry.externalMinGap - 1e-6,
      `etiquetas solapadas: ${previous.y} y ${current.y}`,
    )
  }
})

test('ubica al lado izquierdo las etiquetas externas del semicírculo izquierdo', () => {
  const label = utilityPieLabelsOf([slice('left', 4, 250, 264.4, '4%')], false)[0]
  if (label === undefined) throw new Error('falta la etiqueta externa')

  strictEqual(label.placement, 'external')
  strictEqual(label.textAnchor, 'end')
  strictEqual(label.x, utilityPieGeometry.centerX - utilityPieGeometry.externalTextOffset)
  ok(label.leaderPoints !== null)
})

test('un círculo completo devuelve una sola etiqueta centrada y las porciones en cero se omiten', () => {
  const fullCircle = utilityPieLabelsOf(
    [
      slice('zero', 0, 0, 0, '0%'),
      slice('only', 100, 0, 360, '100%'),
    ],
    true,
  )

  deepStrictEqual(fullCircle, [
    {
      id: 'only',
      text: '100%',
      placement: 'inside',
      x: utilityPieGeometry.centerX,
      y: utilityPieGeometry.centerY,
      textAnchor: 'middle',
      leaderPoints: null,
    },
  ])

  deepStrictEqual(utilityPieLabelsOf([], false), [])
  deepStrictEqual(utilityPieLabelsOf([slice('zero', 0, 0, 0, '0%')], false), [])
})
