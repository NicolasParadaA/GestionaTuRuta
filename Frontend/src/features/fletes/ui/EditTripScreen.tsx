import { Link, useParams } from 'react-router'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import { TripForm } from './TripForm'

/**
 * Pantalla de un flete guardado (P6a): el mismo formulario, con los datos del flete que nombra
 * la dirección. El flete se busca en el puerto —que ya sabía listar— por su `id`, y sus gastos en
 * el repositorio de gastos por el `tripId` del flete (Historia 3b).
 *
 * Si el `id` no está guardado no se dibuja el formulario vacío: un formulario en blanco bajo una
 * dirección de edición se ve como un flete sin datos y, al guardarlo, crearía otro flete encima
 * del que se quería abrir. Se muestra un aviso corto y la vuelta a la lista.
 */
export function EditTripScreen() {
  const { tripId = '' } = useParams()
  const trip = localStorageTripRepository.list().find((saved) => saved.id === tripId)

  if (trip === undefined) {
    return (
      <section aria-labelledby="edit-trip-missing-title">
        <h1 id="edit-trip-missing-title" className="text-headline-medium text-balance text-on-surface">
          No encontramos ese flete
        </h1>
        <p className="mt-md-2 text-body-large text-on-surface-variant">
          Puede que no se haya guardado, o que ya no esté en este teléfono.
        </p>
        <Link
          to="/fletes"
          className="mt-md-4 inline-flex min-h-md-12 items-center rounded-full border border-outline px-md-6 text-title-medium text-primary"
        >
          Volver a Mis fletes
        </Link>
      </section>
    )
  }

  // Los gastos de este flete son los de la lista propia que lo apuntan; la migración ya corrió al
  // leerlos, porque es el repositorio de gastos el que la ejecuta.
  const expenses = localStorageExpenseRepository
    .list()
    .filter((expense) => expense.tripId === trip.id)

  return <TripForm trip={trip} expenses={expenses} />
}
