import { InputText } from 'primereact/inputtext'
import {
  expenseMethodFilterLabels,
  expenseMethodFilters,
  type ExpenseFilters,
  type ExpenseMethodFilter,
} from '../domain/expenseFilters'
import { conceptLimit } from './fieldLimits'
import { expenseSelectClass } from './ExpenseFields'

type Props = {
  filters: ExpenseFilters
  /** Si los filtros ya son los del mes actual; deshabilita «Limpiar filtros». */
  isDefault: boolean
  /** Texto visible que resume el período que se está mostrando. */
  scopeText: string
  onChange: (filters: ExpenseFilters) => void
  onClear: () => void
}

const fieldLabelClass = 'text-xs leading-none font-medium text-gray-900'
const clearButtonClass =
  'inline-flex min-h-12 items-center justify-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'

/**
 * Panel de filtros combinables de «Mis gastos» (S10): rango de fechas inclusivo, búsqueda por
 * categoría y método de pago, más «Limpiar filtros» que vuelve al mes actual.
 *
 * Todos los controles miden 48 px de alto para el toque móvil y usan las etiquetas visibles
 * es-CL; el rango y su comportamiento se explican en la copia de la pantalla.
 */
export function ExpenseFilterPanel({
  filters,
  isDefault,
  scopeText,
  onChange,
  onClear,
}: Props) {
  const update = (patch: Partial<ExpenseFilters>) => onChange({ ...filters, ...patch })

  return (
    <section
      aria-label="Filtros de gastos"
      className="rounded-md border border-gray-200 bg-white p-4 lg:p-5"
    >
      <div role="group" aria-label="Filtrar gastos" className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:items-end">
          <div className="grid gap-2">
            <label htmlFor="expense-filter-date-from" className={fieldLabelClass}>
              Desde
            </label>
            <InputText
              id="expense-filter-date-from"
              className="h-12 w-full min-w-0"
              type="date"
              value={filters.dateFrom}
              onChange={(event) => update({ dateFrom: event.currentTarget.value })}
            />
        </div>

        <div className="grid gap-2">
          <label htmlFor="expense-filter-date-to" className={fieldLabelClass}>
            Hasta
          </label>
          <InputText
            id="expense-filter-date-to"
            className="h-12 w-full min-w-0"
            type="date"
            value={filters.dateTo}
            onChange={(event) => update({ dateTo: event.currentTarget.value })}
          />
        </div>

        <div className="col-span-2 grid gap-2 lg:col-span-1">
          <label htmlFor="expense-filter-query" className={fieldLabelClass}>
            Categoría
          </label>
          <InputText
            id="expense-filter-query"
            className="h-12 w-full min-w-0"
            type="search"
            maxLength={conceptLimit}
            spellCheck={false}
            placeholder="Combustible, Peajes, Repuestos, Alimentación, Pasajes, Otros…"
            value={filters.query}
            onChange={(event) => update({ query: event.currentTarget.value })}
          />
        </div>

        <div className="col-span-2 grid gap-2 lg:col-span-1">
          <label htmlFor="expense-filter-method" className={fieldLabelClass}>
            Método de pago
          </label>
          <select
            id="expense-filter-method"
            className={expenseSelectClass}
            value={filters.method}
            onChange={(event) =>
              update({ method: event.currentTarget.value as ExpenseMethodFilter })
            }
          >
            {expenseMethodFilters.map((method) => (
              <option key={method} value={method}>
                {expenseMethodFilterLabels[method]}
              </option>
            ))}
          </select>
        </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-gray-100 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-xs font-medium text-gray-700">{scopeText}</p>
            <p className="text-xs text-gray-500">
              Los filtros se combinan. El rango de fechas incluye ambos días; sin rango se muestran
              también los movimientos sin fecha.
            </p>
          </div>
          <button
            type="button"
            onClick={onClear}
            disabled={isDefault}
            className={clearButtonClass}
          >
            <i aria-hidden="true" className="pi pi-filter-slash mr-2" />
            <span>Limpiar filtros</span>
          </button>
        </div>
      </div>
    </section>
  )
}
