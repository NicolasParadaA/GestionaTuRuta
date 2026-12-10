import { useState } from 'react'
import { CirclePlus } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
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
 * La fila es la de siempre —el concepto, el monto y la fecha, que es como el chofer reconoce lo que
 * anotó— y debajo lleva los tres casilleros del editor del flete, más el selector de flete que el
 * editor no necesita. Se conserva el dibujo de arriba porque es la ficha que el chofer lee al
 * entrar: la misma tarjeta de «Gastos», ahora corregible.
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
 * De la fecha más reciente a la más antigua, y al final los gastos sin fecha, que conservan entre
 * ellos el orden en que se guardaron (`sort` es estable).
 *
 * La comparación es de texto sobre `YYYY-MM-DD`, que ordena igual que el calendario sin pasar por
 * `Date`: no hay zona horaria que pueda correr el día.
 */
const sortNewestFirst = (expenses: readonly Expense[]): Expense[] => {
  const dated: Expense[] = []
  const undated: Expense[] = []

  for (const expense of expenses) {
    if (expense.date === '') undated.push(expense)
    else dated.push(expense)
  }

  dated.sort((left, right) => {
    if (left.date === right.date) return 0
    return left.date < right.date ? 1 : -1
  })

  return [...dated, ...undated]
}

/** Posición del primer gasto sin fecha en la lista ya ordenada, o el final si todos la tienen. */
const undatedStartOf = (expenses: readonly Expense[]): number => {
  const index = expenses.findIndex((expense) => expense.date === '')
  return index === -1 ? expenses.length : index
}

/** El gasto sin concepto se nombra igual: una fila vacía de texto no puede quedar sin rótulo. */
const conceptOf = (expense: Expense): string =>
  expense.concept === '' ? 'Sin concepto' : expense.concept

/** El monto en es-CL, o «Por completar», que no es lo mismo que cero pesos. */
const amountOf = (expense: Expense): string =>
  expense.amount === null ? 'Por completar' : `$ ${formatDecimal(expense.amount)}`

/**
 * Un gasto vacío: la fila que agrega «Agregar otro gasto».
 *
 * `tripId` en `null` y la fecha vacía a propósito: acá no hay ningún viaje al que el gasto pueda
 * seguir —esa es una regla del editor del flete—, así que un gasto general nace sin flete y sin
 * fecha, y las dos cosas las elige el chofer.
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
 */
const hasContent = (expense: Expense): boolean =>
  expense.date !== '' || expense.concept !== '' || expense.amount !== null

/**
 * El selector de flete. Es un `<select>` nativo y no uno de Radix, por la misma razón que los
 * casilleros son `<input>` y `<textarea>` nativos: en el teléfono abre la rueda del sistema —el
 * control que dibuja el artboard— y no necesita JavaScript para funcionar.
 */
const selectClass =
  'h-12 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm'

type RowProps = {
  expense: Expense
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Gasto 2» y no un id. */
  position: number
  /** Los fletes guardados, que son las opciones del selector. */
  trips: readonly Trip[]
  onChange: (expense: Expense) => void
}

/**
 * Una fila de «Gastos»: la ficha del gasto tal como se lee en la lista —fecha, concepto y monto— y,
 * debajo, los casilleros que la corrigen, con el flete opcional.
 *
 * La ficha se dibuja con lo que la fila tiene ahora, no con lo que estaba guardado: mientras se
 * escribe, la tarjeta y los casilleros dicen lo mismo. El monto escrito no se reformatea en la
 * casilla —el chofer sigue viendo lo que tecleó—; el punto de miles aparece en la ficha.
 */
function ExpenseRow({ expense, position, trips, onChange }: RowProps) {
  /** Reemplaza un dato del gasto de esta fila y deja los demás como están. */
  const update = (patch: Partial<Expense>) => onChange({ ...expense, ...patch })

  const date = formatDate(expense.date)

  return (
    <li>
      <Card>
        <CardHeader>
          {date !== '' && <CardDescription>{date}</CardDescription>}
          <CardTitle className="text-balance leading-snug break-words">
            {conceptOf(expense)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-title-small break-words text-on-surface">{amountOf(expense)}</p>

          <fieldset className="mt-md-4 grid gap-md-4 rounded-md border border-outline-variant p-md-4">
            <legend className="px-md-1 text-label-large text-on-surface-variant">
              Gasto {position}
            </legend>

            <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
              <div className="grid gap-2">
                <Label htmlFor={`${expense.id}-date`}>Fecha del gasto</Label>
                {/*
                 * Una fecha vacía acá significa «no la completé» y no la de ningún viaje: el gasto
                 * general no sigue a un flete, así que la casilla muestra el vacío de verdad.
                 */}
                <Input
                  id={`${expense.id}-date`}
                  type="date"
                  value={expense.date}
                  onChange={(event) => update({ date: event.currentTarget.value })}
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
                  onChange={(event) => update({ concept: event.currentTarget.value })}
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
                    update({ amount: parseDecimal(event.currentTarget.value) })
                  }
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor={`${expense.id}-trip`}>Flete del gasto</Label>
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
          </fieldset>
        </CardContent>
      </Card>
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

  // Los fletes se leen después de los gastos: la lectura de los gastos corre la migración, y es la
  // que vacía los `expenses` viejos de cada flete.
  const trips = localStorageTripRepository.list()

  const ordered = sortNewestFirst(expenses)
  const undatedStart = undatedStartOf(ordered)
  const datedExpenses = ordered.slice(0, undatedStart)
  const undatedExpenses = ordered.slice(undatedStart)

  /** Reemplaza la fila que tiene esa identidad y deja las demás como están. */
  const replaceRow = (replaced: Expense) => {
    setExpenses((current) =>
      current.map((expense) => (expense.id === replaced.id ? replaced : expense)),
    )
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

          // La fila que quedó entera vacía se descarta acá, antes de tocar lo guardado, y la lista
          // guardada pasa a ser esta: lo que se borró del formulario deja de estar guardado.
          const kept = expenses.filter(hasContent)
          localStorageExpenseRepository.replaceAll(kept)

          // Lo descartado sale de la pantalla, para que no quede una fila visible que no se guardó.
          setExpenses(kept)
        }}
      >
        {datedExpenses.length > 0 && (
          <ul className="grid gap-md-2">
            {datedExpenses.map((expense, index) => (
              <ExpenseRow
                key={expense.id}
                expense={expense}
                position={index + 1}
                trips={trips}
                onChange={replaceRow}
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
                  position={datedExpenses.length + index + 1}
                  trips={trips}
                  onChange={replaceRow}
                />
              ))}
            </ul>
          </>
        )}

        <Button
          type="button"
          variant="outline"
          onClick={() => setExpenses((current) => [...current, newExpense()])}
          className="w-full"
        >
          <CirclePlus aria-hidden="true" size={20} />
          Agregar otro gasto
        </Button>

        <Button type="submit" size="lg" className="w-full">
          Guardar gastos
        </Button>
      </form>
    </section>
  )
}
