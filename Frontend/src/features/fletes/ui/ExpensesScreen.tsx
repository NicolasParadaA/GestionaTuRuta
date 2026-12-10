import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card'
import { formatDecimal } from '../../../lib/number'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'

/**
 * Pantalla «Gastos» (Historia 3b): todos los gastos guardados, sean de un flete o de ninguno.
 *
 * Desde la Historia 3b el gasto tiene una lista propia y el flete es opcional (`Expense.tripId`).
 * Esta pantalla es la que hace visible esa lista: los gastos que el chofer anotó dentro de un flete
 * —y los que la migración trajo de adentro de los fletes guardados— aparecen acá, cada uno con su
 * concepto, su monto y el viaje al que pertenece, nombrado por su fecha.
 *
 * En este paso la lista es de solo lectura: anotar, corregir, asignarle un flete a un gasto y
 * borrarlo son pasos posteriores de la misma historia, y tienen sus propias pruebas.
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
 * El viaje del gasto, nombrado por su fecha —«Flete del 14 de junio de 2026»—, que es lo que el
 * conductor reconoce de un viaje cuando lo busca en una lista.
 *
 * `''` cuando el gasto no es de ningún flete. Un gasto que apunta a un flete que ya no está
 * guardado —un borrado de un paso posterior, un almacén escrito a mano— tampoco lo nombra: nombrar
 * un viaje que no existe sería inventar un dato.
 */
const tripOf = (expense: Expense, trips: ReadonlyMap<string, Trip>): string => {
  if (expense.tripId === null) return ''

  const trip = trips.get(expense.tripId)
  if (trip === undefined) return ''

  const date = formatDate(trip.date)
  return date === '' ? 'Flete sin fecha' : `Flete del ${date}`
}

/** Una fila de «Gastos»: el concepto, el monto y, cuando lo tiene, el viaje al que pertenece. */
function ExpenseRow({ expense, trips }: { expense: Expense; trips: ReadonlyMap<string, Trip> }) {
  const date = formatDate(expense.date)
  const trip = tripOf(expense, trips)

  // La fecha del gasto y el viaje, en una sola línea y con las partes que sí existen, igual que la
  // guía y la fecha de la fila de un flete.
  const meta = [date, trip].filter((part) => part !== '').join(' · ')

  return (
    <li>
      <Card>
        <CardHeader>
          {meta !== '' && <CardDescription>{meta}</CardDescription>}
          <CardTitle className="text-balance leading-snug break-words">
            {conceptOf(expense)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-title-small break-words text-on-surface">{amountOf(expense)}</p>
        </CardContent>
      </Card>
    </li>
  )
}

export function ExpensesScreen() {
  const expenses = sortNewestFirst(localStorageExpenseRepository.list())
  const undatedStart = undatedStartOf(expenses)
  const datedExpenses = expenses.slice(0, undatedStart)
  const undatedExpenses = expenses.slice(undatedStart)

  const trips = new Map<string, Trip>(
    localStorageTripRepository.list().map((trip) => [trip.id, trip] as const),
  )

  return (
    <section aria-labelledby="expense-list-title">
      <h1 id="expense-list-title" className="text-headline-medium text-balance text-on-surface">
        Gastos
      </h1>

      {expenses.length === 0 ? (
        <p className="mt-md-2 text-body-large text-on-surface-variant">
          Todavía no hay gastos guardados. Los que anotes en un flete aparecerán aquí.
        </p>
      ) : (
        <>
          {datedExpenses.length > 0 && (
            <ul className="mt-md-4 grid gap-md-2">
              {datedExpenses.map((expense) => (
                <ExpenseRow key={expense.id} expense={expense} trips={trips} />
              ))}
            </ul>
          )}

          {undatedExpenses.length > 0 && (
            <>
              <h2
                id="expense-list-undated-title"
                className="mt-md-4 text-title-medium text-on-surface"
              >
                Fecha por completar
              </h2>
              <ul aria-labelledby="expense-list-undated-title" className="mt-md-2 grid gap-md-2">
                {undatedExpenses.map((expense) => (
                  <ExpenseRow key={expense.id} expense={expense} trips={trips} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
