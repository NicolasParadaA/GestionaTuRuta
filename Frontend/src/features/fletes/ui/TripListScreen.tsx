import { Link } from 'react-router'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Trip } from '../domain/trip'
import { sortTripsNewestFirst } from '../domain/tripOrder'
import { balanceOf } from '../domain/tripBalance'
import { TripRow } from './TripRow'

/**
 * Pantalla «Mis fletes»: una fila por flete guardado, leída por el puerto de guardado y ordenada
 * de la fecha más reciente a la más antigua.
 *
 * En móvil muestra encabezado con volver, cantidad, pestañas locales y las tarjetas apiladas; en
 * escritorio el encabezado se alinea con la página y las tarjetas se reparten en dos columnas.
 * Los fletes sin fecha cierran el listado bajo el encabezado «Fecha por completar», sin inventar
 * una fecha. Un flete guardado con todos los campos vacíos sigue ocupando una fila visible.
 */

/** Posición del primer flete sin fecha en la lista ya ordenada, o el final si todos la tienen. */
const undatedStartOf = (trips: readonly Trip[]): number => {
  const index = trips.findIndex((trip) => trip.date === '')
  return index === -1 ? trips.length : index
}

export function TripListScreen() {
  const trips = sortTripsNewestFirst(localStorageTripRepository.list())
  const undatedStart = undatedStartOf(trips)
  const datedTrips = trips.slice(0, undatedStart)
  const undatedTrips = trips.slice(undatedStart)
  const expenses = localStorageExpenseRepository.list()

  return (
    <section aria-labelledby="trip-list-title">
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
            <h1 id="trip-list-title" className="text-xl font-semibold text-gray-900">
              Mis fletes
            </h1>
          </div>
          {trips.length > 0 && (
            <span className="text-xs font-medium text-gray-500">
              {trips.length} {trips.length === 1 ? 'registro' : 'registros'}
            </span>
          )}
        </div>

        <nav
          aria-label="Secciones de fletes"
          className="mt-3 grid grid-cols-2 gap-1 rounded-md border border-gray-300 bg-gray-100 p-1"
        >
          <Link
            to="/fletes/nuevo"
            className="flex min-h-9 items-center justify-center rounded-md px-3 py-2 text-xs font-medium text-gray-600 hover:text-gray-900"
          >
            Nuevo flete
          </Link>
          <Link
            to="/fletes"
            aria-current="page"
            className="flex min-h-9 items-center justify-center rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white"
          >
            Ver mis fletes
          </Link>
        </nav>
      </header>

      <div className="px-4 pb-8 pt-4 lg:px-0 lg:py-0">
        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div>
            <h1 className="text-3xl font-semibold text-gray-900">Mis fletes</h1>
            <p className="mt-1 text-sm text-gray-600">
              Revisa los fletes guardados y abre el que quieras continuar.
            </p>
          </div>
          <Link
            to="/fletes/nuevo"
            className="p-button p-component inline-flex min-h-11 items-center gap-2 px-4"
          >
            <i aria-hidden="true" className="pi pi-plus" />
            <span>Nuevo flete</span>
          </Link>
        </div>

        {trips.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600 lg:mt-6">
            Todavía no hay fletes guardados. Anota uno nuevo y aparecerá aquí.
          </p>
        ) : (
          <>
            {datedTrips.length > 0 && (
              <ul className="mt-4 grid gap-3 lg:mt-6 lg:grid-cols-2 lg:gap-4">
                {datedTrips.map((trip) => (
                  <TripRow key={trip.id} trip={trip} balance={balanceOf(trip, expenses)} />
                ))}
              </ul>
            )}

            {undatedTrips.length > 0 && (
              <div className="mt-4 lg:mt-6">
                <h2 id="trip-list-undated-title" className="text-base font-semibold text-gray-900">
                  Fecha por completar
                </h2>
                <ul
                  aria-labelledby="trip-list-undated-title"
                  className="mt-2 grid gap-3 lg:mt-3 lg:grid-cols-2 lg:gap-4"
                >
                  {undatedTrips.map((trip) => (
                    <TripRow key={trip.id} trip={trip} balance={balanceOf(trip, expenses)} />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
