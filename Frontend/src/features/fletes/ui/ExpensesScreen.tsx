import { useRef, useState } from 'react'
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
 * Desde la Historia 3b el gasto tiene una lista propia y el flete es opcional (`Expense.tripId`).
 * Esta pantalla es la que escribe esa lista: sus filas son todos los gastos guardados, así que
 * guardarla es guardar la lista (`replaceAll`). Los gastos que el chofer anota dentro de un flete
 * siguen apareciendo acá —el editor del viaje solo muestra los que lo apuntan—, y la migración de
 * lo guardado también los trajo a este mismo lugar.
 *
 * La fila es la del editor del flete —sus tres casilleros— más el selector de flete que el editor no
 * necesita. No lleva una ficha con los mismos tres datos encima: la fila es lo que se corrige, y
 * repetir el concepto, el monto y la fecha arriba de los casilleros que ya los dicen no agregaba
 * nada a la lectura.
 *
 * Con la lista vacía no se dibuja ninguna fila: la pantalla no tiene nada que corregir, lo dice, y
 * la primera fila llega con «Agregar otro gasto». El editor de un flete, en cambio, siempre abre con
 * una fila vacía porque siempre hay un viaje al que anotarle gastos; acá las filas son la lista.
 *
 * El orden y los dos tramos son los de «Mis fletes» (`TripListScreen`), y por la misma razón: la
 * fecha más reciente arriba y los gastos sin fecha al final, bajo su propio encabezado, porque un
 * gasto sin fecha no tiene lugar en una línea de tiempo y no se le inventa uno. El orden se decide
 * acá, en una función pura, por el mismo motivo que allí: el repositorio entrega en el orden del
 * guardado y ordenar es una regla de la lectura.
 *
 * La fecha de un gasto es la suya o, si no la completó, la de su flete —la misma regla del editor
 * del flete—: un gasto con flete entra en la línea de tiempo del viaje, y solo queda «Fecha por
 * completar» el que no tiene fecha de ninguna de las dos formas.
 *
 * Eliminar pregunta antes, con el mismo `ConfirmDialog` del editor del flete: es el único botón de
 * la pantalla que quita algo, así que Cancelar y Escape tienen que dejar el gasto donde estaba. El
 * borrado confirmado saca la fila de la pantalla y no toca lo guardado: la lista se escribe entera
 * con «Guardar gastos», igual que una corrección.
 */

export function ExpensesScreen() {
  /**
   * Los gastos que se están editando: los guardados, más las filas que se agregan. Es lo único que
   * vive en estado, y es una lista porque crece y se corrige; se guarda entera con el submit.
   */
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
      <h1
        id="expense-list-title"
        className="text-headline-medium text-balance text-on-surface lg:text-headline-large"
      >
        Gastos
      </h1>
      <p className="mt-md-2 text-body-large text-on-surface-variant">
        Lo que gastaste, del viaje que sea. Si todavía no sabes cuánto, déjalo por completar.
      </p>

      {expenses.length === 0 && (
        <p className="mt-md-2 text-body-large text-on-surface-variant">
          Todavía no hay gastos guardados. Los que anotes en un flete aparecerán aquí.
        </p>
      )}

      {/*
       * Un solo formulario para toda la lista: lo que se guarda es la lista, no una fila. El botón
       * de agregar va con `type="button"` porque dentro del formulario, sin tipo, agregaría la fila
       * y guardaría la lista en el mismo clic.
       */}
      <form
        className="mt-md-4 grid gap-md-4 lg:mt-md-6 lg:gap-md-6"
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
          <ul className="grid gap-md-2 lg:gap-md-3">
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
            <h2 id="expense-list-undated-title" className="text-title-medium text-on-surface">
              Fecha por completar
            </h2>
            <ul aria-labelledby="expense-list-undated-title" className="grid gap-md-2 lg:gap-md-3">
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
          className="min-h-12 w-full gap-md-2 text-(--blue-600) hover:text-(--blue-700) lg:w-auto lg:justify-self-start"
        >
          <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
          Agregar otro gasto
        </Button>

        <Button
          type="submit"
          size="large"
          className="h-14 w-full justify-center border-(--blue-600) bg-(--blue-600) hover:border-(--blue-700) hover:bg-(--blue-700) lg:w-auto lg:justify-self-end"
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
    </section>
  )
}
