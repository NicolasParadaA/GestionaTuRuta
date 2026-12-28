import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { monthlyBalanceLabels, type MonthlyBalance } from '../domain/monthlyBalance'

type Props = {
  balance: MonthlyBalance
  /** Nombre accesible de la tarjeta, según el alcance del rango de fechas. */
  ariaLabel?: string
  /** Título visible de la tarjeta. */
  title?: string
}

const valueClass = (value: number, strong = false): string =>
  cn(
    'font-mono tabular-nums',
    strong ? 'text-2xl font-bold' : 'text-sm font-medium',
    value < 0 ? 'text-red-600' : 'text-gray-900',
  )

/**
 * Detalle del saldo mensual o del rango de fechas activo en «Mis gastos» (S11): saldo inicial
 * arrastrado, abonos, gastos reales y saldo final. Los valores negativos se muestran en rojo con
 * el formato es-CL de `formatMoney` (`-$...`); el saldo sin fecha queda fuera de los totales.
 */
export function MonthlyBalanceCard({
  balance,
  ariaLabel = 'Saldo del mes',
  title = monthlyBalanceLabels.title,
}: Props) {
  return (
    <aside
      aria-label={ariaLabel}
      className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4 lg:gap-4 lg:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        <p className="text-xs text-gray-500">{monthlyBalanceLabels.carryoverNote}</p>
      </div>

      <dl className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-xs font-medium text-gray-500 lg:text-sm lg:font-normal lg:text-gray-600">
            {monthlyBalanceLabels.opening}
          </dt>
          <dd className={valueClass(balance.openingBalance)}>
            {formatMoney(balance.openingBalance)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-xs font-medium text-gray-500 lg:text-sm lg:font-normal lg:text-gray-600">
            {monthlyBalanceLabels.advances}
          </dt>
          <dd className={valueClass(balance.advances)}>{formatMoney(balance.advances)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-xs font-medium text-gray-500 lg:text-sm lg:font-normal lg:text-gray-600">
            {monthlyBalanceLabels.expenses}
          </dt>
          <dd className={valueClass(balance.expenses)}>{formatMoney(balance.expenses)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-gray-100 pt-2">
          <dt className="text-sm font-medium text-gray-900">{monthlyBalanceLabels.closing}</dt>
          <dd className={valueClass(balance.closingBalance, true)}>
            {formatMoney(balance.closingBalance)}
          </dd>
        </div>
      </dl>

      <p className="text-xs text-gray-500">{monthlyBalanceLabels.undatedNote}</p>
    </aside>
  )
}
