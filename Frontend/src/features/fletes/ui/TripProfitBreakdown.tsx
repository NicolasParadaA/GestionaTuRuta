import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { freightProfitLabels, freightProfitOf } from '../domain/freightProfit'

type Props = {
  freightValue: number | null
  realExpenses: number
  className?: string
}

/**
 * Bloques de ganancia del flete compartidos por la tarjeta y el editor (S9): valor del flete,
 * arriendo de rampla (13%), comisión (10%), resultado y utilidad. Sin valor del flete válido los
 * importes derivados se muestran con un guion; la alerta roja del flete explica qué falta.
 */
export function TripProfitBreakdown({ freightValue, realExpenses, className }: Props) {
  const profit = freightProfitOf(freightValue)
  const utility = profit === null ? null : profit.result - realExpenses
  const rows = [
    { label: freightProfitLabels.freightValue, value: profit?.freightValue ?? null },
    { label: freightProfitLabels.ramplaRent, value: profit?.ramplaRent ?? null },
    { label: freightProfitLabels.commission, value: profit?.commission ?? null },
    { label: freightProfitLabels.result, value: profit?.result ?? null },
    { label: freightProfitLabels.utility, value: utility },
  ] as const

  return (
    <section
      aria-label="Ganancia del flete"
      className={cn('flex flex-col gap-2 rounded-md border border-gray-100 bg-gray-50 p-3', className)}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex min-w-0 flex-col">
            <dt className="text-xs font-medium text-gray-500">{row.label}</dt>
            <dd
              className={cn(
                'text-sm font-semibold tabular-nums',
                row.value !== null && row.value < 0 ? 'text-red-600' : 'text-gray-900',
              )}
            >
              {row.value === null ? '—' : formatMoney(row.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
