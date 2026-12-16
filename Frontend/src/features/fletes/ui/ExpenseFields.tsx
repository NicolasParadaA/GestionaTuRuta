import { InputText } from 'primereact/inputtext'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Expense } from '../domain/expense'
import { conceptLimit } from './fieldLimits'

type Props = {
  expense: Expense
  /** La fecha del flete de este gasto: la que el gasto sigue mientras no tenga una propia. */
  tripDate: string
  onChange: (expense: Expense) => void
}

/**
 * Los tres casilleros que comparten la fila de «Gastos» y la del editor del flete: fecha,
 * concepto y monto. Se renderizan como hijos directos de la grilla de la fila; el selector de
 * flete, que solo tiene la pantalla «Gastos», queda en `ExpenseRow`.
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
    </>
  )
}
