import { Link, useParams } from 'react-router'
import { LoadingState, Spinner } from '../../../components/ui/LoadingSpinner'
import { useExpensesQuery, useTripQuery } from '../data/queries'
import { TripForm } from './TripForm'

/**
 * Pantalla de un flete guardado (P6a): el mismo formulario, con los datos del flete que nombra
 * la dirección. El flete y sus gastos se leen de la API de forma asíncrona; los gastos de este
 * flete son los de la lista completa que lo apuntan por su `tripId`.
 *
 * Si el `id` no existe en la API no se dibuja el formulario vacío: un formulario en blanco bajo
 * una dirección de edición se ve como un flete sin datos y, al guardarlo, crearía otro flete
 * encima del que se quería abrir. Se muestra un aviso corto y la vuelta a la lista. Los fletes
 * que no existen en la API no se abren: el editor lee únicamente la API.
 *
 * Un fallo de red o de la API no es un flete inexistente: se muestra un estado de error de carga
 * distinto con un botón para reintentar las lecturas, en vez de afirmar que el flete no existe.
 */
export function EditTripScreen() {
  const { tripId = '' } = useParams()
  const tripQuery = useTripQuery(tripId)
  const expensesQuery = useExpensesQuery()

  // El flete y sus gastos llegan de la API después del primer render y quedan en la caché
  // compartida. Un fallo de cualquiera de las dos lecturas termina la carga con un error distinto
  // del 404, que solo corresponde a `tripQuery.data === null` sin error.
  const loading = tripQuery.isPending || expensesQuery.isPending

  if (loading) {
    return (
      <div className="px-4 py-6 lg:px-0 lg:py-0">
        <LoadingState label="Cargando flete" />
      </div>
    )
  }

  if (tripQuery.isError || expensesQuery.isError) {
    const retrying = tripQuery.isFetching || expensesQuery.isFetching
    return (
      <section aria-labelledby="edit-trip-error-title">
        <div className="px-4 py-6 lg:px-0 lg:py-0">
          <div
            role="alert"
            className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-6"
          >
            <h1 id="edit-trip-error-title" className="text-2xl font-semibold text-gray-900">
              No pudimos cargar el flete
            </h1>
            <p className="mt-2 text-sm text-gray-600">
              Revisa tu conexión e inténtalo de nuevo. Tus datos guardados siguen ahí.
            </p>
            <button
              type="button"
              disabled={retrying}
              aria-busy={retrying || undefined}
              onClick={() => {
                void tripQuery.refetch()
                void expensesQuery.refetch()
              }}
              className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {retrying && <Spinner className="text-base" />}
              Reintentar
            </button>
          </div>
        </div>
      </section>
    )
  }

  const trip = tripQuery.data ?? null
  if (trip === null) {
    return (
      <section aria-labelledby="edit-trip-missing-title">
        <div className="px-4 py-6 lg:px-0 lg:py-0">
          <div className="mx-auto max-w-lg rounded-xl border border-gray-200 bg-white p-6">
            <h1
              id="edit-trip-missing-title"
              className="text-2xl font-semibold text-gray-900"
            >
              No encontramos ese flete
            </h1>
            <p className="mt-2 text-sm text-gray-600">
              Puede que no se haya guardado, o que ya no esté en este teléfono.
            </p>
            <Link
              to="/fletes"
              className="mt-4 inline-flex min-h-12 items-center rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-blue-700 hover:bg-gray-50"
            >
              Volver a Mis fletes
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const expenses = (expensesQuery.data ?? []).filter((expense) => expense.tripId === trip.id)
  return <TripForm key={trip.id} trip={trip} expenses={expenses} />
}
