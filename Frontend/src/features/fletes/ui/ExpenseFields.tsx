import { InputText } from 'primereact/inputtext'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Expense } from '../domain/expense'
import { expenseCategories, normalizeExpenseCategory } from '../domain/expense'
import { expenseCategoryLabels } from '../domain/expenseCategories'
import { conceptLimit } from './fieldLimits'

type Props = {
  expense: Expense
  /** La fecha del flete de este gasto: la que el gasto sigue mientras no tenga una propia. */
  tripDate: string
  onChange: (expense: Expense) => void
}

/** Estilo nativo compartido por los selectores de gasto (flete y categoría). */
export const expenseSelectClass =
  'h-12 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 md:text-sm'

/**
 * Los casilleros compartidos por el modal de «Mis gastos» y las filas de gasto del editor del
 * flete: fecha, concepto, categoría, monto y «Por revisar». Se renderizan como hijos directos de
 * la grilla del contenedor; el selector de flete, que solo tiene el modal de «Mis gastos», queda
 * en `ExpenseDialog`.
 */
export function ExpenseFields({ expense, tripDate, onChange }: Props) {
  /** Reemplaza un dato del gasto de esta fila y deja los demás como están. */
  const update = (patch: Partial<Expense>) => onChange({ ...expense, ...patch })

  return (
    <>
      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-date`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Fecha del gasto
        </label>
        {/*
         * Una fecha vacía no significa «no hay fecha»: significa «no la completé», y la fila se
         * resuelve con la fecha de su flete, igual que en el editor del flete. Por eso el valor
         * que se muestra es la del viaje mientras el gasto no tenga una propia, y basta con
         * escribir en la casilla para que ese gasto deje de seguirla; vaciarla lo vuelve a atar.
         *
         * Lo mostrado no se guarda: se guarda `''`, para que un gasto sin fecha propia siga
         * mostrando la fecha correcta si mañana cambia la del viaje.
         */}
        <InputText
          id={`${expense.id}-date`}
          className="h-12 w-full min-w-0"
          type="date"
          value={expense.date === '' ? tripDate : expense.date}
          onChange={(event) => update({ date: event.currentTarget.value })}
        />
      </div>

      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-concept`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Concepto del gasto
        </label>
        <InputText
          id={`${expense.id}-concept`}
          className="h-12 w-full min-w-0"
          type="text"
          maxLength={conceptLimit}
          spellCheck={false}
          placeholder="Peaje, pensión…"
          defaultValue={expense.concept}
          onChange={(event) => update({ concept: event.currentTarget.value })}
        />
      </div>

      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-category`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Categoría del gasto
        </label>
        <select
          id={`${expense.id}-category`}
          className={expenseSelectClass}
          value={expense.category}
          onChange={(event) =>
            update({ category: normalizeExpenseCategory(event.currentTarget.value) })
          }
        >
          {expenseCategories.map((category) => (
            <option key={category} value={category}>
              {expenseCategoryLabels[category]}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-amount`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Monto del gasto (CLP)
        </label>
        <InputText
          id={`${expense.id}-amount`}
          className="h-12 w-full min-w-0"
          type="text"
          inputMode="numeric"
          placeholder="Por completar"
          defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
          onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
        />
      </div>

      <div className="flex min-h-12 items-center gap-2 sm:col-span-2">
        <input
          id={`${expense.id}-needs-review`}
          type="checkbox"
          checked={expense.needsReview}
          onChange={(event) => update({ needsReview: event.currentTarget.checked })}
          className="h-5 w-5 accent-blue-600"
        />
        <label
          htmlFor={`${expense.id}-needs-review`}
          className="text-sm font-medium text-gray-900"
        >
          Por revisar
        </label>
      </div>
    </>
  )
}
