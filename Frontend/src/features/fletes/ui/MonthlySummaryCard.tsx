import { formatAggregateLiters, formatMoney } from '../../../shared/lib/number'
import { monthlySummaryLabels, type MonthlySummary } from '../domain/monthlySummary'

/**
 * Tarjeta «Resumen mensual» de «Mis gastos» (S8): total gastado del mes, abonos recibidos,
 * litros/monto de combustible y monto de peajes y otros gastos. Los valores vienen calculados por T1
 * (`monthlySummaryOf`); acá solo se muestran con los rótulos aprobados y el formato es-CL, con el
 * total de litros entero y separado por miles (`325.250 L`).
 */
type Props = {
  summary: MonthlySummary
  /** Rótulo del total: el del mes actual o el del período filtrado. */
  totalLabel?: string
  /** Nombre accesible de la tarjeta, según el alcance de los filtros. */
  ariaLabel?: string
}

export function MonthlySummaryCard({
  summary,
  totalLabel = monthlySummaryLabels.totalSpent,
  ariaLabel = 'Resumen mensual',
}: Props) {
  const fuelLabel = `${monthlySummaryLabels.fuel} (${formatAggregateLiters(summary.fuelLiters)})`

  return (
    <aside
      aria-label={ariaLabel}
      className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4 lg:gap-4 lg:p-6"
    >
      <div className="flex items-baseline justify-between gap-2 lg:flex-col lg:items-start lg:justify-start lg:gap-1">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-500">{totalLabel}</span>
          <p className="text-3xl font-bold tracking-tight text-gray-900 tabular-nums lg:text-4xl">
            {formatMoney(summary.totalSpent)}
          </p>
        </div>
        <span className="shrink-0 text-xs font-medium text-blue-700 tabular-nums">
          {monthlySummaryLabels.advancesReceived}: {formatMoney(summary.advancesReceived)}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-gray-100 pt-3 lg:flex lg:flex-col lg:gap-2 lg:border-gray-200 lg:pt-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-3">
          <span className="text-xs font-medium text-gray-500 lg:text-sm lg:font-normal lg:text-gray-600">
            {fuelLabel}
          </span>
          <span className="font-mono text-sm font-medium text-gray-900 tabular-nums">
            {formatMoney(summary.fuelAmount)}
          </span>
        </div>
        <div className="flex flex-col text-right lg:flex-row lg:items-center lg:justify-between lg:gap-3 lg:text-left">
          <span className="text-xs font-medium text-gray-500 lg:text-sm lg:font-normal lg:text-gray-600">
            {monthlySummaryLabels.tollAndOther}
          </span>
          <span className="font-mono text-sm font-medium text-gray-900 tabular-nums">
            {formatMoney(summary.tollAndOtherAmount)}
          </span>
        </div>
      </div>
    </aside>
  )
}
