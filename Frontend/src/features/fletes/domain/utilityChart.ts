import { utilityLabels, type UtilityMonthSummary } from './utility'

/** Textos visibles de la distribución del valor de fletes (S15). */
export const utilityChartLabels = {
  title: 'Distribución del valor de los fletes',
  subtitle:
    'Arriendo de rampla, comisión, gastos reales y utilidad sobre el valor de fletes del mes.',
  empty: 'No hay valor de fletes en este mes para distribuir.',
  lossTitle: 'Utilidad negativa: no se puede mostrar la torta',
  lossExplanation:
    'La utilidad del mes es negativa porque los costos superan el valor de los fletes.',
  lossNote: 'Una pérdida no se puede representar como una porción del valor de los fletes.',
  invalid:
    'No se puede mostrar la distribución porque los totales del mes contienen valores no válidos.',
  detail: 'Detalle de la porción',
  legend: 'Porciones de la distribución',
  percentSuffix: 'del valor de fletes',
  svgLabel: 'Gráfico de torta de la distribución del valor de fletes',
} as const

/** Identidad estable de cada porción de la distribución del valor de fletes. */
export type UtilityChartSliceId = 'ramplaRent' | 'commission' | 'realExpenses' | 'utility'

export type UtilityChartSlice = {
  id: UtilityChartSliceId
  label: string
  amount: number
  /** Porcentaje sobre el valor de fletes, redondeado a un decimal. */
  percent: number
  /** Fracción exacta del valor de fletes (0 a 1). */
  fraction: number
  /** Ángulo inicial en grados: 0 arriba, sentido horario. */
  startAngle: number
  /** Ángulo final en grados; 360 para la porción única que ocupa todo el círculo. */
  endAngle: number
}

export type UtilityChartCosts = {
  ramplaRentTotal: number
  commissionTotal: number
  realExpensesTotal: number
}

export type UtilityChart =
  | {
      status: 'ready'
      total: number
      /** `true` cuando una sola porción positiva ocupa todo el círculo. */
      fullCircle: boolean
      slices: UtilityChartSlice[]
    }
  | { status: 'empty'; slices: [] }
  | {
      status: 'loss'
      total: number
      /** Utilidad exacta con signo; nunca se toma el valor absoluto ni se recorta. */
      utilityTotal: number
      costs: UtilityChartCosts
      slices: []
    }
  | { status: 'invalid'; slices: [] }

const sliceDefinitions = [
  { id: 'ramplaRent', label: utilityLabels.ramplaRentTotal },
  { id: 'commission', label: utilityLabels.commissionTotal },
  { id: 'realExpenses', label: utilityLabels.realExpensesTotal },
  { id: 'utility', label: utilityLabels.utility },
] as const

const isFiniteNonNegative = (value: number): boolean =>
  Number.isFinite(value) && value >= 0

/**
 * Distribución del valor de fletes del mes (S15): reparte el valor total entre arriendo de rampla,
 * comisión, gastos reales y utilidad, sin agregar el bruto como porción para no duplicarlo. Las
 * porciones en cero se omiten y los porcentajes se calculan sobre el valor de fletes. Una utilidad
 * negativa queda en un estado de pérdida sin torta; cualquier otro monto negativo o no finito, o
 * un reparto que no suma el valor de fletes, queda en estado inválido. No modifica las fórmulas de
 * `utilityReportOf`.
 */
export function utilityChartOf(summary: UtilityMonthSummary): UtilityChart {
  const {
    freightTotal,
    ramplaRentTotal,
    commissionTotal,
    realExpensesTotal,
    utilityTotal,
  } = summary

  const allFinite = [freightTotal, ramplaRentTotal, commissionTotal, realExpensesTotal, utilityTotal].every(
    Number.isFinite,
  )
  if (
    !allFinite ||
    !isFiniteNonNegative(freightTotal) ||
    !isFiniteNonNegative(ramplaRentTotal) ||
    !isFiniteNonNegative(commissionTotal) ||
    !isFiniteNonNegative(realExpensesTotal)
  ) {
    return { status: 'invalid', slices: [] }
  }

  if (
    freightTotal === 0 &&
    ramplaRentTotal === 0 &&
    commissionTotal === 0 &&
    realExpensesTotal === 0 &&
    utilityTotal === 0
  ) {
    return { status: 'empty', slices: [] }
  }

  if (utilityTotal < 0) {
    return {
      status: 'loss',
      total: freightTotal,
      utilityTotal,
      costs: { ramplaRentTotal, commissionTotal, realExpensesTotal },
      slices: [],
    }
  }

  if (freightTotal <= 0) return { status: 'invalid', slices: [] }

  const sliceTotal = ramplaRentTotal + commissionTotal + realExpensesTotal + utilityTotal
  const tolerance = Math.max(1, Math.abs(freightTotal)) * 1e-9
  if (Math.abs(sliceTotal - freightTotal) > tolerance) {
    return { status: 'invalid', slices: [] }
  }

  const amounts = [
    { definition: sliceDefinitions[0], amount: ramplaRentTotal },
    { definition: sliceDefinitions[1], amount: commissionTotal },
    { definition: sliceDefinitions[2], amount: realExpensesTotal },
    { definition: sliceDefinitions[3], amount: utilityTotal },
  ]
  const positive = amounts.filter((entry) => entry.amount > 0)
  if (positive.length === 0) return { status: 'invalid', slices: [] }

  let cumulative = 0
  const slices = positive.map((entry, index) => {
    const fraction = entry.amount / freightTotal
    const startAngle = (cumulative / freightTotal) * 360
    cumulative += entry.amount
    const endAngle =
      index === positive.length - 1 ? 360 : (cumulative / freightTotal) * 360
    return {
      id: entry.definition.id,
      label: entry.definition.label,
      amount: entry.amount,
      percent: Math.round(fraction * 1000) / 10,
      fraction,
      startAngle,
      endAngle,
    }
  })

  return {
    status: 'ready',
    total: freightTotal,
    fullCircle: slices.length === 1,
    slices,
  }
}
