import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { listExpensesFromApi } from '../data/apiExpenseRepository'
import { getTripFromApi } from '../data/apiTripRepository'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { TripForm } from './TripForm'

/**
 * Pantalla de un flete guardado (P6a): el mismo formulario, con los datos del flete que nombra
 * la dirección. El flete y sus gastos se leen de la API de forma asíncrona; los gastos de este
 * flete son los de la lista completa que lo apuntan por su `tripId`.
 *
 * Si el `id` no existe en la API no se dibuja el formulario vacío: un formulario en blanco bajo
 * una dirección de edición se ve como un flete sin datos y, al guardarlo, crearía otro flete
 * encima del que se quería abrir. Se muestra un aviso corto y la vuelta a la lista. Los fletes
 * fletes que no existen en la API no se abren: el editor lee únicamente la API.
 */
export function EditTripScreen() {
  const { tripId = '' } = useParams()
  const [loaded, setLoaded] = useState<{
    tripId: string
    trip: Trip | null
    expenses: Expense[]
  } | null>(null)

  // El flete y sus gastos llegan de la API después del primer render; la bandera `active` descarta
  // la respuesta que llegue cuando la pantalla ya se desmontó o cambió el `id`. Un fallo deja el
  // aviso de flete inexistente, igual que un 404, y termina la carga.
  useEffect(() => {
    let active = true

    Promise.all([getTripFromApi(tripId), listExpensesFromApi()])
      .then(([trip, expenses]) => {
        if (!active) return
        setLoaded({
          tripId,
          trip,
          expenses: trip === null ? [] : expenses.filter((expense) => expense.tripId === trip.id),
        })
      })
      .catch(() => {
        if (active) setLoaded({ tripId, trip: null, expenses: [] })
      })

    return () => {
      active = false
    }
  }, [tripId])

  if (loaded === null || loaded.tripId !== tripId) {
    return (
      <div className="px-4 py-6 lg:px-0 lg:py-0">
        <LoadingState label="Cargando flete" />
      </div>
    )
  }

  const { trip } = loaded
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

  return <TripForm trip={trip} expenses={loaded.expenses} />
}
