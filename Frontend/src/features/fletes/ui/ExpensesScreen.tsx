import { useRef, useState } from 'react'
import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { ConfirmDialog } from './ConfirmDialog'
import { conceptLimit } from './TripAdvances'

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

/** La fecha guardada es `YYYY-MM-DD`; el sufijo `T00:00:00` la lee como hora local, sin correr el día. */
const dateFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric' })

/** Una fecha como «14 de mayo de 2026», o `''` si el valor guardado no es una fecha legible. */
const formatDate = (date: string): string => {
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? '' : dateFormat.format(parsed)
}

/**
 * Un flete nombrado por su fecha —«Flete del 14 de junio de 2026»—, que es lo que el conductor
 * reconoce de un viaje cuando lo busca en una lista. Sin fecha es «Flete sin fecha»: el flete puede
 * guardarse sin ella, y un selector con una opción en blanco no se podría elegir.
 */
const tripLabel = (trip: Trip): string => {
  const date = formatDate(trip.date)
  return date === '' ? 'Flete sin fecha' : `Flete del ${date}`
}

/**
 * La fecha del flete al que el gasto apunta, o `''` cuando no apunta a ninguno —o cuando ese flete
 * ya no está—. Es la fecha que el gasto sigue mientras no tenga una propia, igual que en el editor
 * del flete.
 */
const tripDateOf = (expense: Expense, trips: readonly Trip[]): string => {
  const trip = trips.find((candidate) => candidate.id === expense.tripId)
  return trip === undefined ? '' : trip.date
}

/**
 * La fecha con la que el gasto se lee: la suya, o la de su flete si no la completó. `''` es «no
 * tiene fecha de ninguna de las dos formas», y es lo único que lo manda a «Fecha por completar».
 *
 * Lo resuelto no se guarda: se guarda `''`, para que el gasto siga mostrando la fecha correcta si
 * mañana cambia la del viaje.
 */
const effectiveDateOf = (expense: Expense, trips: readonly Trip[]): string =>
  expense.date === '' ? tripDateOf(expense, trips) : expense.date

/**
 * De la fecha efectiva más reciente a la más antigua, y al final los gastos sin fecha, que conservan
 * entre ellos el orden en que se guardaron (`sort` es estable).
 *
 * La comparación es de texto sobre `YYYY-MM-DD`, que ordena igual que el calendario sin pasar por
 * `Date`: no hay zona horaria que pueda correr el día.
 */
const sortNewestFirst = (expenses: readonly Expense[], trips: readonly Trip[]): Expense[] => {
  const dated: { expense: Expense; date: string }[] = []
  const undated: Expense[] = []

  for (const expense of expenses) {
    const date = effectiveDateOf(expense, trips)
    if (date === '') undated.push(expense)
    else dated.push({ expense, date })
  }

  dated.sort((left, right) => {
    if (left.date === right.date) return 0
    return left.date < right.date ? 1 : -1
  })

  return [...dated.map((entry) => entry.expense), ...undated]
}

/**
 * Posición del primer gasto sin fecha efectiva en la lista ya ordenada, o el final si todos la
 * tienen.
 */
const undatedStartOf = (expenses: readonly Expense[], trips: readonly Trip[]): number => {
  const index = expenses.findIndex((expense) => effectiveDateOf(expense, trips) === '')
  return index === -1 ? expenses.length : index
}

/**
 * Un gasto vacío: la fila que agrega «Agregar otro gasto».
 *
 * `tripId` en `null` y la fecha vacía a propósito: un gasto general nace sin flete y sin fecha, y
 * las dos cosas las elige el chofer. El flete que se le asigne después lo hace seguir la fecha de
 * ese viaje, igual que en el editor del flete, mientras no le escriba una propia.
 */
const newExpense = (): Expense => ({
  id: newId(),
  tripId: null,
  date: '',
  concept: '',
  amount: null,
})

/**
 * Si el gasto tiene algo escrito.
 *
 * Una fila entera vacía se descarta al guardar, igual que en el editor del flete: la fila que se
 * agregó y quedó en blanco no puede guardarse como un gasto «por completar» que nadie anotó. Elegir
 * un flete sin escribir nada tampoco alcanza: el gasto es su fecha, su concepto y su monto.
 *
 * Se mira la fecha escrita y no la que el gasto hereda de su flete: una fila a la que solo se le
 * eligió el flete sigue sin tener nada anotado, así que no se guarda.
 */
const hasContent = (expense: Expense): boolean =>
  expense.date !== '' || expense.concept !== '' || expense.amount !== null

/**
 * El selector de flete. Es un `<select>` nativo y no uno de PrimeReact, por la misma razón que los
 * casilleros son `<input>` y `<textarea>` nativos: en el teléfono abre la rueda del sistema —el
 * control que dibuja el artboard— y no necesita JavaScript para funcionar.
 */
const selectClass =
  'h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm'

type RowProps = {
  expense: Expense
  /** La fecha del flete de este gasto: la que el gasto sigue mientras no tenga una propia. */
  tripDate: string
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  position: number
  /** Los fletes guardados, que son las opciones del selector. */
  trips: readonly Trip[]
  onChange: (expense: Expense) => void
  /** Pide eliminar este gasto: la confirmación la resuelve la pantalla, no la fila. */
  onDelete: (id: string) => void
}

/**
 * Una fila de «Gastos»: el grupo «Gasto N» con la fecha, el concepto, el monto y el flete opcional.
 *
 * Los casilleros dicen lo que la fila tiene ahora, así que no hace falta una ficha que repita lo
 * mismo arriba. El monto escrito no se reformatea en la casilla: el chofer sigue viendo lo que
 * tecleó, y el punto de miles aparece cuando el gasto se vuelve a leer de lo guardado.
 */
function ExpenseRow({ expense, tripDate, position, trips, onChange, onDelete }: RowProps) {
  /** Reemplaza un dato del gasto de esta fila y deja los demás como están. */
  const update = (patch: Partial<Expense>) => onChange({ ...expense, ...patch })

  return (
    <li>
      <fieldset className="grid gap-md-4 rounded-md border border-outline-variant p-md-4">
        <legend className="px-md-1 text-label-large text-on-surface-variant">
          Gasto {position}
        </legend>

        <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
          <div className="grid gap-2">
            <label
              htmlFor={`${expense.id}-date`}
              className="text-sm leading-none font-medium"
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
              className="text-sm leading-none font-medium"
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
              className="text-sm leading-none font-medium"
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

          <div className="grid gap-2">
            <label
              htmlFor={`${expense.id}-trip`}
              className="text-sm leading-none font-medium"
            >
              Flete del gasto
            </label>
            <select
              id={`${expense.id}-trip`}
              className={selectClass}
              value={expense.tripId ?? ''}
              onChange={(event) => {
                const tripId = event.currentTarget.value
                // `null` y no `''`: el dominio dice «no es de ningún flete» con `null`, y un
                // texto vacío apuntaría a un flete cuya identidad es el vacío, que no existe.
                update({ tripId: tripId === '' ? null : tripId })
              }}
            >
              <option value="">Sin flete</option>
              {trips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {tripLabel(trip)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
            sin tipo guardaría la lista en el mismo clic. */}
        <Button
          type="button"
          text
          severity="danger"
          onClick={() => onDelete(expense.id)}
          className="min-h-12 justify-self-start gap-md-2 text-(--red-700) hover:text-(--red-700)"
        >
          <i aria-hidden="true" className="pi pi-trash text-base" />
          Eliminar gasto {position}
        </Button>
      </fieldset>
    </li>
  )
}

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

  const ordered = sortNewestFirst(expenses, trips)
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
      <h1 id="expense-list-title" className="text-headline-medium text-balance text-on-surface">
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
        className="mt-md-4 grid gap-md-4"
        onSubmit={(event) => {
          event.preventDefault()

          // La fila que quedó entera vacía se descarta acá, antes de tocar lo guardado. Lo que se
          // borró del formulario se calcula contra lo que estaba al abrir, y es lo único que la
          // escritura puede quitar del almacén.
          const kept = expenses.filter(hasContent)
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
          <ul className="grid gap-md-2">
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
            <ul aria-labelledby="expense-list-undated-title" className="grid gap-md-2">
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
          className="min-h-12 w-full gap-md-2 text-(--blue-600) hover:text-(--blue-700)"
        >
          <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
          Agregar otro gasto
        </Button>

        <Button type="submit" size="large" className="h-14 w-full justify-center border-(--blue-600) bg-(--blue-600) hover:border-(--blue-700) hover:bg-(--blue-700)">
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
