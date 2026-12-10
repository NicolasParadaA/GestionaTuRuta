/**
 * Los gastos de un flete, dentro de su editor: el mismo dibujo que los abonos, con la fecha propia
 * que el artboard no dibuja.
 *
 * Desde la Historia 3b la lista que se edita acá no vive dentro del flete: son los gastos de la
 * lista general que apuntan a este viaje, y los trae la pantalla. Al guardar, el repositorio de
 * gastos reemplaza los de este flete y deja los demás como estaban.
 *
 * Una fila es un `fieldset` con su `legend` —«Gasto 1», «Gasto 2»—, que es la misma forma de los
 * abonos y por la misma razón: los rótulos «Fecha del gasto» y «Concepto del gasto» llevan el
 * «del gasto» para no volverse ambiguos con la «Fecha» del flete ni con el «Concepto del abono».
 *
 * Los controles son los de shadcn/ui (`Input`, `Label`, `Button`), los mismos que usan el resto del
 * formulario y los abonos.
 */

import { useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Expense } from '../domain/expense'
import { ConfirmDialog } from './ConfirmDialog'
import { conceptLimit } from './TripAdvances'

type Props = {
  expenses: readonly Expense[]
  onChange: (expenses: Expense[]) => void
  /** La fecha del flete, que es la propuesta para los gastos que no tienen fecha propia. */
  tripDate: string
}

/** Un gasto vacío: la fila que un flete sin gastos muestra al abrirse. */
export function newExpense(): Expense {
  // `tripId` en `null` y no el flete abierto: la identidad del viaje la escribe el repositorio al
  // guardar (`replaceForTrip`), y así la fila nueva no puede apuntar a un flete que no sea el suyo.
  return { id: newId(), tripId: null, date: '', concept: '', amount: null }
}

export function TripExpenses({ expenses, onChange, tripDate }: Props) {
  /** Reemplaza un dato del gasto que se está escribiendo y deja los demás como están. */
  const update = (id: string, patch: Partial<Expense>) => {
    onChange(expenses.map((expense) => (expense.id === id ? { ...expense, ...patch } : expense)))
  }

  /** El gasto cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  const deletingPosition = expenses.findIndex((expense) => expense.id === deletingId) + 1

  /** Confirmación aceptada: sale de la lista ese gasto y solo ese. */
  const confirmDelete = () => {
    onChange(expenses.filter((expense) => expense.id !== deletingId))
    setDeletingId(null)
  }

  return (
    <div className="grid gap-md-3">
      <h2 className="text-title-medium text-on-surface">Gastos del flete</h2>
      <p className="text-body-medium text-on-surface-variant">
        Lo que gastaste en este viaje: peajes, pensión, lo que sea. Si todavía no sabes cuánto,
        déjalo por completar.
      </p>

      {expenses.map((expense, index) => (
        <fieldset
          key={expense.id}
          className="grid gap-md-4 rounded-md border border-outline-variant p-md-4"
        >
          <legend className="px-md-1 text-label-large text-on-surface-variant">
            Gasto {index + 1}
          </legend>

          <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
            <div className="grid gap-2">
              <Label htmlFor={`${expense.id}-date`}>Fecha del gasto</Label>
              {/*
               * Una fecha vacía no significa «no hay fecha»: significa «no la completé», y la
               * pantalla resuelve esa fila con la fecha del flete. Por eso el valor que se muestra
               * es la del viaje mientras el gasto no tenga una propia, y basta con escribir en la
               * casilla para que ese gasto deje de seguirla; vaciarla lo vuelve a atar.
               *
               * Lo propuesto no se guarda: se guarda `''`, para que un flete con filas sin fecha
               * propia siga mostrando la fecha correcta si mañana cambia la del viaje.
               */}
              <Input
                id={`${expense.id}-date`}
                type="date"
                value={expense.date === '' ? tripDate : expense.date}
                onChange={(event) => update(expense.id, { date: event.currentTarget.value })}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`${expense.id}-concept`}>Concepto del gasto</Label>
              <Input
                id={`${expense.id}-concept`}
                type="text"
                maxLength={conceptLimit}
                spellCheck={false}
                placeholder="Peaje, pensión…"
                defaultValue={expense.concept}
                onChange={(event) => update(expense.id, { concept: event.currentTarget.value })}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`${expense.id}-amount`}>Monto del gasto (CLP)</Label>
              <Input
                id={`${expense.id}-amount`}
                type="text"
                inputMode="numeric"
                placeholder="Por completar"
                defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
                onChange={(event) =>
                  update(expense.id, { amount: parseDecimal(event.currentTarget.value) })
                }
              />
            </div>
          </div>

          {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
              sin tipo envía el flete. */}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDeletingId(expense.id)}
            className="justify-self-start text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Eliminar gasto {index + 1}
          </Button>
        </fieldset>
      ))}

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría el gasto y
          guardaría el flete en el mismo clic. */}
      <Button
        type="button"
        variant="outline"
        onClick={() => onChange([...expenses, newExpense()])}
        className="w-full"
      >
        <CirclePlus aria-hidden="true" size={20} />
        Agregar otro gasto
      </Button>

      <ConfirmDialog
        open={deletingId !== null}
        title={`¿Eliminar Gasto ${deletingPosition}?`}
        description="Se quita solo de este flete. Los demás gastos, los abonos y los datos del viaje quedan como están."
        confirmLabel="Sí, eliminar gasto"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  )
}
