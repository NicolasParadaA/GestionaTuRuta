import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button } from 'primereact/button'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Expense } from '../domain/expense'
import { sortExpensesNewestFirst, tripDateOf, undatedStartOf } from '../domain/expenseOrder'
import { ConfirmDialog } from './ConfirmDialog'
import { ExpenseRow } from './ExpenseRow'
import { hasExpenseContent, newExpense } from './formDrafts'

/**
 * Pantalla «Gastos» (Historia 3b): todos los gastos guardados, sean de un flete o de ninguno, y el
 * lugar donde se anotan, se corrigen y se les asigna un viaje.
 *
 * En móvil muestra encabezado con volver y cantidad, y las filas en tarjetas blancas apiladas; en
 * escritorio el título se alinea con la página. El orden y los dos tramos son los de «Mis fletes»:
 * fecha más reciente arriba y los gastos sin fecha al final bajo «Fecha por completar».
 *
 * Un solo formulario guarda la lista completa. Eliminar pregunta antes con `ConfirmDialog`; el
 * borrado confirmado saca la fila de la pantalla sin tocar lo guardado hasta «Guardar gastos».
 */
export function ExpensesScreen() {
  const [expenses, setExpenses] = useState<Expense[]>(() => [
    ...localStorageExpenseRepository.list(),
  ])

  /**
   * Las identidades que estaban guardadas al abrir la pantalla. Guardar solo puede borrar lo que
   * esta pantalla llegó a ver: lo que se le quedó fuera de vista —gastos recién migrados al leerla—
   * no se toca, porque el almacén sigue siendo la verdad sobre lo que existe.
   */
  const loadedIds = useRef<string[]>(expenses.map((expense) => expense.id))

  // Los fletes se leen después de los gastos: la lectura de los gastos corre la migración, y es la
  // que vacía los `expenses` viejos de cada flete.
  const trips = localStorageTripRepository.list()

  const ordered = sortExpensesNewestFirst(expenses, trips)
  const undatedStart = undatedStartOf(ordered, trips)
  const datedExpenses = ordered.slice(0, undatedStart)
  const undatedExpenses = ordered.slice(undatedStart)

  /** Reemplaza la fila que tiene esa identidad y deja las demás como están. */
  const replaceRow = (replaced: Expense) => {
    setExpenses((current) =>
      current.map((expense) => (expense.id === replaced.id ? replaced : expense)),
    )
  }

  /** El gasto cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  const deletingPosition = ordered.findIndex((expense) => expense.id === deletingId) + 1

  /**
   * Confirmación aceptada: la fila sale de la lista que se está editando y solo esa. Nada se escribe
   * acá; lo guardado cambia cuando el chofer guarda la lista.
   */
  const confirmDelete = () => {
    setExpenses((current) => current.filter((expense) => expense.id !== deletingId))
    setDeletingId(null)
  }

  return (
    <section aria-labelledby="expense-list-title">
      <header className="sticky top-0 z-10 border-b border-gray-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/"
              aria-label="Volver al inicio"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-arrow-left" />
            </Link>
            <h1 id="expense-list-title" className="text-xl font-semibold text-gray-900">
              Gastos
            </h1>
          </div>
          {expenses.length > 0 && (
            <span className="text-xs font-medium text-gray-500">
              {expenses.length} {expenses.length === 1 ? 'gasto' : 'gastos'}
            </span>
          )}
        </div>
      </header>

      <div className="px-4 pb-8 pt-4 lg:px-0 lg:py-0">
        <h1 className="hidden text-3xl font-semibold text-gray-900 lg:block">Gastos</h1>
        <p className="text-sm text-gray-600 lg:mt-1">
          Lo que gastaste, del viaje que sea. Si todavía no sabes cuánto, déjalo por completar.
        </p>

        {expenses.length === 0 && (
          <p className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600">
            Todavía no hay gastos guardados. Los que anotes en un flete aparecerán aquí.
          </p>
        )}

        {/*
         * Un solo formulario para toda la lista: lo que se guarda es la lista, no una fila. El botón
         * de agregar va con `type="button"` porque dentro del formulario, sin tipo, agregaría la fila
         * y guardaría la lista en el mismo clic.
         */}
        <form
          className="mt-4 grid gap-4 lg:mt-6"
          onSubmit={(event) => {
            event.preventDefault()

            // La fila que quedó entera vacía se descarta acá, antes de tocar lo guardado. Lo que se
            // borró del formulario se calcula contra lo que estaba al abrir, y es lo único que la
            // escritura puede quitar del almacén.
            const kept = expenses.filter(hasExpenseContent)
            const keptIds = new Set(kept.map((expense) => expense.id))
            localStorageExpenseRepository.replaceAll(
              kept,
              loadedIds.current.filter((id) => !keptIds.has(id)),
            )

            // Lo descartado sale de la pantalla, para que no quede una fila visible que no se guardó,
            // y la referencia de «lo que había» avanza con lo que quedó guardado: lo que se agregue
            // después y se borre en la misma sesión también tiene que poder borrarse del almacén.
            setExpenses(kept)
            loadedIds.current = kept.map((expense) => expense.id)
          }}
        >
          {datedExpenses.length > 0 && (
            <ul className="grid gap-3 lg:gap-4">
              {datedExpenses.map((expense, index) => (
                <ExpenseRow
                  key={expense.id}
                  expense={expense}
                  tripDate={tripDateOf(expense, trips)}
                  position={index + 1}
                  trips={trips}
                  onChange={replaceRow}
                  onDelete={setDeletingId}
                />
              ))}
            </ul>
          )}

          {undatedExpenses.length > 0 && (
            <>
              <h2 id="expense-list-undated-title" className="text-base font-semibold text-gray-900">
                Fecha por completar
              </h2>
              <ul aria-labelledby="expense-list-undated-title" className="grid gap-3 lg:gap-4">
                {undatedExpenses.map((expense, index) => (
                  <ExpenseRow
                    key={expense.id}
                    expense={expense}
                    tripDate={tripDateOf(expense, trips)}
                    position={datedExpenses.length + index + 1}
                    trips={trips}
                    onChange={replaceRow}
                    onDelete={setDeletingId}
                  />
                ))}
              </ul>
            </>
          )}

          <Button
            type="button"
            outlined
            onClick={() => setExpenses((current) => [...current, newExpense()])}
            className="min-h-12 w-full gap-2 lg:w-auto lg:justify-self-start"
          >
            <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
            Agregar otro gasto
          </Button>

          <Button
            type="submit"
            size="large"
            className="h-14 w-full justify-center lg:w-auto lg:justify-self-end"
          >
            Guardar gastos
          </Button>
        </form>

        {/* La misma confirmación que el editor del flete, con el texto de esta pantalla: el gasto sale
            de la lista y del viaje que lo tenga asignado, y lo demás queda como está. */}
        <ConfirmDialog
          open={deletingId !== null}
          title={`¿Eliminar Gasto ${deletingPosition}?`}
          description="Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están."
          confirmLabel="Sí, eliminar gasto"
          onConfirm={confirmDelete}
          onCancel={() => setDeletingId(null)}
        />
      </div>
    </section>
  )
}
