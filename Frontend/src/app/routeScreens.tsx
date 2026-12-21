import { lazy, Suspense } from 'react'
import { LoadingState } from '../components/ui/LoadingSpinner'

/**
 * Pantallas cargadas bajo demanda: Inicio sigue en el paquete inicial y las demás rutas se piden
 * al entrar, con un respaldo accesible mientras llega su código. El `Suspense` vive dentro de la
 * ruta hija para que el armazón —barra superior y enlace de salto— no se desmonte al navegar.
 */
const LazyTripListScreen = lazy(async () => {
  const { TripListScreen } = await import('../features/fletes/ui/TripListScreen')
  return { default: TripListScreen }
})

const LazyNewTripScreen = lazy(async () => {
  const { NewTripScreen } = await import('../features/fletes/ui/NewTripScreen')
  return { default: NewTripScreen }
})

const LazyEditTripScreen = lazy(async () => {
  const { EditTripScreen } = await import('../features/fletes/ui/EditTripScreen')
  return { default: EditTripScreen }
})

const LazyExpensesScreen = lazy(async () => {
  const { ExpensesScreen } = await import('../features/fletes/ui/ExpensesScreen')
  return { default: ExpensesScreen }
})

/** Respaldo accesible de una ruta perezosa, con el mismo margen que el contenido de las pantallas. */
function RouteFallback({ label }: { label: string }) {
  return (
    <div className="px-4 py-6 lg:px-0 lg:py-0">
      <LoadingState label={label} />
    </div>
  )
}

export function TripListRoute() {
  return (
    <Suspense fallback={<RouteFallback label="Cargando fletes" />}>
      <LazyTripListScreen />
    </Suspense>
  )
}

export function NewTripRoute() {
  return (
    <Suspense fallback={<RouteFallback label="Cargando" />}>
      <LazyNewTripScreen />
    </Suspense>
  )
}

export function EditTripRoute() {
  return (
    <Suspense fallback={<RouteFallback label="Cargando flete" />}>
      <LazyEditTripScreen />
    </Suspense>
  )
}

export function ExpensesRoute() {
  return (
    <Suspense fallback={<RouteFallback label="Cargando gastos" />}>
      <LazyExpensesScreen />
    </Suspense>
  )
}
