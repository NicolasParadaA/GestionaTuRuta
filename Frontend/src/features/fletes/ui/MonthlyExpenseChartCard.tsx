import { formatMoney } from '../../../shared/lib/number'
import { expenseChartLabels, type MonthlyExpenseChart } from '../domain/expenseChart'

type Props = {
  chart: MonthlyExpenseChart
}

/**
 * Gráfica de gastos del mes en Inicio (S12): barras horizontales por método de combustible
 * (`Efectivo` y `Falta especificar` si alguna carga no tiene método; los créditos quedan
 * fuera) y por categoría (`Peajes`, `Repuestos`, `Alimentación`, `Pasajes`, `Otros`), más el
 * total del mes. Con el mes sin gastos muestra el mensaje explícito de vacío;
 * las barras son CSS simple, sin librerías de gráficas, y se adaptan a móvil y escritorio.
 */
export function MonthlyExpenseChartCard({ chart }: Props) {
  const maxAmount = Math.max(...chart.buckets.map((bucket) => Math.abs(bucket.amount)), 1)

  return (
    <section
      aria-label={expenseChartLabels.title}
      className="flex flex-col gap-3 lg:gap-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-900">{expenseChartLabels.title}</h2>
        <p className="flex items-baseline gap-2 text-sm text-gray-600">
          <span>{expenseChartLabels.total}</span>
          <span className="font-mono text-base font-semibold tabular-nums text-gray-900">
            {formatMoney(chart.total)}
          </span>
        </p>
      </div>

      {chart.buckets.length === 0 ? (
        <p className="rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-600 lg:p-6">
          {expenseChartLabels.empty}
        </p>
      ) : (
        <ul
          aria-label="Gastos del mes por categoría"
          className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4 lg:p-6"
        >
          {chart.buckets.map((bucket) => {
            const width = `${Math.round((Math.abs(bucket.amount) / maxAmount) * 100)}%`
            return (
              <li key={bucket.id} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-gray-900 wrap-break-word">
                    {bucket.label}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-gray-900">
                    {formatMoney(bucket.amount)}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-2 w-full overflow-hidden rounded-full bg-gray-100"
                >
                  <div className="h-full rounded-full bg-blue-600" style={{ width }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
