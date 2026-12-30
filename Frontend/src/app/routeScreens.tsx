import { Component, lazy, Suspense, type ReactNode } from 'react'
import {
  loadCreditsScreen,
  loadEditTripScreen,
  loadExpensesScreen,
  loadFinishedTripsScreen,
  loadNewTripScreen,
  loadTrashScreen,
  loadTripListScreen,
  loadUtilityScreen,
} from '../features/fletes'
import { loadAdminUsersScreen, RequireAdmin } from '../features/users'
import { LoadErrorState } from '../shared/ui/LoadErrorState'
import { LoadingState } from '../shared/ui/LoadingSpinner'

/**
 * Pantallas cargadas bajo demanda: Inicio sigue en el paquete inicial y las demás rutas se piden
 * al entrar, con un respaldo accesible mientras llega su código. El `Suspense` vive dentro de la
 * ruta hija para que el armazón —barra superior y enlace de salto— no se desmonte al navegar.
 */
const LazyTripListScreen = lazy(async () => {
  const { TripListScreen } = await loadTripListScreen()
  return { default: TripListScreen }
})

const LazyFinishedTripsScreen = lazy(async () => {
  const { FinishedTripsScreen } = await loadFinishedTripsScreen()
  return { default: FinishedTripsScreen }
})

const LazyNewTripScreen = lazy(async () => {
  const { NewTripScreen } = await loadNewTripScreen()
  return { default: NewTripScreen }
})

const LazyEditTripScreen = lazy(async () => {
  const { EditTripScreen } = await loadEditTripScreen()
  return { default: EditTripScreen }
})

const LazyExpensesScreen = lazy(async () => {
  const { ExpensesScreen } = await loadExpensesScreen()
  return { default: ExpensesScreen }
})

const LazyTrashScreen = lazy(async () => {
  const { TrashScreen } = await loadTrashScreen()
  return { default: TrashScreen }
})

const LazyCreditsScreen = lazy(async () => {
  const { CreditsScreen } = await loadCreditsScreen()
  return { default: CreditsScreen }
})

const LazyAdminUsersScreen = lazy(async () => {
  const { AdminUsersScreen } = await loadAdminUsersScreen()
  return { default: AdminUsersScreen }
})

const LazyUtilityScreen = lazy(async () => {
  const { UtilityScreen } = await loadUtilityScreen()
  return { default: UtilityScreen }
})

/** Respaldo accesible de una ruta perezosa, con el mismo margen que el contenido de las pantallas. */
function RouteFallback({ label }: { label: string }) {
  return (
    <div className="px-4 py-6 lg:px-0 lg:py-0">
      <LoadingState label={label} />
    </div>
  )
}

/**
 * Si la descarga del chunk de una ruta falla (por ejemplo, sin conexión antes de la primera
 * visita), muestra el mismo estado de error con «Reintentar» en vez de dejar la pantalla en el
 * error genérico del router. El reintento recarga la ruta actual cuando la red vuelve.
 */
class RouteErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (this.state.failed) {
      const message =
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
          : 'Revisa tu conexión e inténtalo de nuevo. Tus datos guardados siguen ahí.'

      return (
        <div className="px-4 py-6 lg:px-0 lg:py-0">
          <LoadErrorState
            headingLevel={1}
            title="No pudimos cargar la pantalla"
            message={message}
            onRetry={() => window.location.reload()}
          />
        </div>
      )
    }

    return this.props.children
  }
}

function RouteFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <RouteErrorBoundary>
      <Suspense fallback={<RouteFallback label={label} />}>{children}</Suspense>
    </RouteErrorBoundary>
  )
}

export function TripListRoute() {
  return (
    <RouteFrame label="Cargando fletes">
      <LazyTripListScreen />
    </RouteFrame>
  )
}

export function FinishedTripsRoute() {
  return (
    <RouteFrame label="Cargando fletes terminados">
      <LazyFinishedTripsScreen />
    </RouteFrame>
  )
}

export function NewTripRoute() {
  return (
    <RouteFrame label="Cargando">
      <LazyNewTripScreen />
    </RouteFrame>
  )
}

export function EditTripRoute() {
  return (
    <RouteFrame label="Cargando flete">
      <LazyEditTripScreen />
    </RouteFrame>
  )
}

export function ExpensesRoute() {
  return (
    <RouteFrame label="Cargando gastos">
      <LazyExpensesScreen />
    </RouteFrame>
  )
}

export function TrashRoute() {
  return (
    <RouteFrame label="Cargando papelera">
      <LazyTrashScreen />
    </RouteFrame>
  )
}

export function CreditsRoute() {
  return (
    <RouteFrame label="Cargando créditos">
      <LazyCreditsScreen />
    </RouteFrame>
  )
}

export function UtilityRoute() {
  return (
    <RouteFrame label="Cargando utilidad">
      <LazyUtilityScreen />
    </RouteFrame>
  )
}

export function AdminUsersRoute() {
  return (
    <RequireAdmin>
      <RouteFrame label="Cargando usuarios">
        <LazyAdminUsersScreen />
      </RouteFrame>
    </RequireAdmin>
  )
}
