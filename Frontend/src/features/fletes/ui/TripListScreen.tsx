import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { sortTripsNewestFirst } from '../domain/tripOrder'
import { TripRow } from './TripRow'

/**
 * Pantalla «Mis fletes» (P1b, P2, P4, P5): una fila por flete guardado, leída por el puerto de
 * guardado y ordenada de la fecha más reciente a la más antigua.
 *
 * Cada fila muestra los datos del flete —P2— y sigue siendo una tarjeta, sin abrir ni editar
 * nada: eso llega en P6. El orden lo decide `sortTripsNewestFirst` en el dominio: aquí solo se
 * elige dónde empieza la lectura. Un flete guardado con todos los campos vacíos sigue ocupando
 * una fila visible, que es lo que CA1 le pide a P1. Entrar a `/fletes` sin nada guardado muestra
 * un aviso breve en lugar de un vacío.
 *
 * Los fletes sin fecha —P5— cierran el listado bajo el encabezado «Fecha por completar». El
 * corte entre los dos tramos no es una segunda regla de orden: `sortTripsNewestFirst` ya dejó
 * los fletes sin fecha al final, y aquí solo se lee en qué posición del resultado empieza ese
 * tramo. El encabezado es un `h2` —la pantalla tiene un solo `h1`— y nombra la lista que
 * introduce, para que el grupo se anuncie como grupo y no como filas sueltas. A esos fletes no
 * se les escribe ninguna fecha: la fila calla el dato que falta (`TripRow`), y aquí tampoco se
 * lo presta el flete vecino.
 */

/** Posición del primer flete sin fecha en la lista ya ordenada, o el final si todos la tienen. */
const undatedStartOf = (trips: readonly Trip[]): number => {
  const index = trips.findIndex((trip) => trip.date === '')
  return index === -1 ? trips.length : index
}

/**
 * Lo que el flete dejó: sus abonos menos sus gastos. Se calcula al leer y no se guarda, así no
 * puede quedar desfasado de lo que el chofer corrige en el editor.
 *
 * Solo restan los gastos que tienen este flete asociado: un gasto general no es de ningún viaje y
 * no puede restarle a ninguno. Un monto sin completar cuenta como cero, que es lo aprobado para
 * esta historia.
 */
const balanceOf = (trip: Trip, expenses: readonly Expense[]): number => {
  const sum = (amounts: readonly (number | null)[]): number =>
    amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0)

  const spent = expenses.filter((expense) => expense.tripId === trip.id)
  return sum(trip.advances.map((advance) => advance.amount)) - sum(spent.map((e) => e.amount))
}

export function TripListScreen() {
  const trips = sortTripsNewestFirst(localStorageTripRepository.list())
  const undatedStart = undatedStartOf(trips)
  const datedTrips = trips.slice(0, undatedStart)
  const undatedTrips = trips.slice(undatedStart)

  // Los gastos se leen una sola vez para toda la pantalla: cada flete solo toma los suyos.
  const expenses = localStorageExpenseRepository.list()

  return (
    <section aria-labelledby="trip-list-title">
      <h1 id="trip-list-title" className="text-headline-medium text-balance text-on-surface">
        Mis fletes
      </h1>

      {trips.length === 0 ? (
        <p className="mt-md-2 text-body-large text-on-surface-variant">
          Todavía no hay fletes guardados. Anota uno nuevo y aparecerá aquí.
        </p>
      ) : (
        <>
          {datedTrips.length > 0 && (
            <ul className="mt-md-4 grid gap-md-2">
              {datedTrips.map((trip) => (
                <TripRow key={trip.id} trip={trip} balance={balanceOf(trip, expenses)} />
              ))}
            </ul>
          )}

          {undatedTrips.length > 0 && (
            <>
              <h2 id="trip-list-undated-title" className="mt-md-4 text-title-medium text-on-surface">
                Fecha por completar
              </h2>
              <ul aria-labelledby="trip-list-undated-title" className="mt-md-2 grid gap-md-2">
                {undatedTrips.map((trip) => (
                  <TripRow key={trip.id} trip={trip} balance={balanceOf(trip, expenses)} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
