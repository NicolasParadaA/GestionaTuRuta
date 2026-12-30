import { Link } from 'react-router'
import { LogoutButton, useSessionQuery } from '../features/auth'
import {
  MonthlyExpenseChartCard,
  countLabelOf,
  latestDraftOf,
  monthlyExpenseChartOf,
  monthlyProfitChartOf,
  monthlySummaryOf,
  tripCountsOf,
  useExpensesQuery,
  useTripsQuery,
} from '../features/fletes'
import { canAccessAdminUsers } from '../features/users'
import { LoadErrorState } from '../shared/ui/LoadErrorState'
import { LoadingState } from '../shared/ui/LoadingSpinner'
import { useLoadErrorState } from '../shared/lib/useLoadErrorState'
import { formatMonthName, formatSavedTime } from '../shared/lib/date'
import { formatMoney } from '../shared/lib/number'
import { cn } from '../shared/lib/utils'

/** Texto con el que se nombra un dato que todavía falta en la ruta o el producto. */
const pendingText = 'Por completar'

/** El valor tal como se muestra, o «Por completar» cuando el campo está vacío. */
const pendingIfEmpty = (value: string): string => {
  const text = value.trim()
  return text === '' ? pendingText : text
}

/**
 * Inicio: saludo con el `name` de la sesión, accesos a las tareas del cuaderno y
 * «Cerrar sesión» con confirmación solo en esta pantalla. En móvil cada tarjeta es un enlace
 * local; en escritorio la grilla de 12 columnas deja los accesos en 8 y «Para retomar» en 4.
 *
 * Los contadores y el gasto del mes salen de los fletes y los gastos de la API con los helpers de
 * dominio: la pantalla no escribe ni inventa datos. «Para retomar» muestra el borrador guardado
 * más recientemente y desaparece si no hay ninguno.
 */
export function HomeScreen() {
  const session = useSessionQuery()
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const loadError = useLoadErrorState([tripsQuery, expensesQuery])
  const trips = tripsQuery.data ?? []
  const expenses = expensesQuery.data ?? []

  // Los fletes y los gastos llegan de la API después del primer render; la caché compartida los
  // reutiliza al volver. Un fallo requerido sin datos en caché muestra el aviso con reintento;
  // si ya hay datos cacheados, un refetch fallido de fondo no reemplaza los contadores.
  const loading = !loadError.failed && (tripsQuery.isPending || expensesQuery.isPending)

  const counts = tripCountsOf(trips)
  const latestDraft = latestDraftOf(trips)
  const summaryWithBalance = monthlySummaryOf(trips, expenses, undefined, {
    includeBalance: true,
  })
  const summary = summaryWithBalance
  const balance = summaryWithBalance.balance
  const expenseChart = monthlyExpenseChartOf(trips, expenses)
  const profitChart = monthlyProfitChartOf(trips, expenses)
  const maxProfitMagnitude = Math.max(
    ...profitChart.bars.map((bar) => Math.abs(bar.utility)),
    1,
  )

  const greetingName = session.data?.name.trim()
  const greeting =
    greetingName === undefined || greetingName === '' ? 'Hola' : `Hola, ${greetingName}`
  const monthName = formatMonthName()
  const totalSpent = formatMoney(summary.totalSpent)
  const balanceItems = [
    { label: 'Saldo inicial', value: balance.openingBalance },
    { label: 'Abonos', value: balance.advances },
    { label: 'Gastos', value: balance.expenses },
    { label: 'Saldo final', value: balance.closingBalance },
  ] as const

  const fleetMobileSubtitle = `${countLabelOf(
    counts.total,
    'flete registrado',
    'fletes registrados',
  )} · ${counts.drafts} en borrador`
  const fleetDesktopSubtitle = `${countLabelOf(
    counts.total,
    'flete',
    'fletes',
  )} · ${counts.drafts} en borrador`
  const expensesMobileSubtitle = `Combustible y peajes · ${totalSpent}`
  const expensesDesktopSubtitle = `${monthName} · ${totalSpent}`

  const draftRoute =
    latestDraft === null
      ? ''
      : `${pendingIfEmpty(latestDraft.origin)} → ${pendingIfEmpty(latestDraft.destination)}`
  const draftProduct = latestDraft === null ? '' : pendingIfEmpty(latestDraft.product)
  const savedTime = latestDraft === null ? '' : formatSavedTime(latestDraft.updatedAt)
  const draftMobileMeta = savedTime === '' ? draftProduct : `${draftProduct} · ${savedTime}`
  const draftDesktopMeta =
    savedTime === '' ? draftProduct : `${draftProduct} · Guardado ${savedTime}`

  return (
    <div>
      <header className="flex items-start justify-between gap-3 border-b border-gray-200 bg-white px-4 py-4 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-medium text-gray-500 lg:hidden">GestionaTuRuta</span>
          <h1 className="text-2xl font-semibold text-gray-900">{greeting}</h1>
          <p className="hidden text-sm text-gray-600 lg:block">
            Gestiona tus fletes, cargas de combustible, gastos y abonos desde un solo lugar.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="lg:hidden">
            <LogoutButton compact />
          </div>
          <div className="hidden lg:block">
            <LogoutButton />
          </div>
        </div>
      </header>

      <div className="px-4 pb-8 pt-6 lg:px-0 lg:pb-0">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <section
            aria-label="Gestión de fletes"
            className={cn(
              'flex flex-col gap-3 lg:gap-4',
              latestDraft === null ? 'lg:col-span-12' : 'lg:col-span-8',
            )}
          >
            <h2 className="text-base font-semibold text-gray-900">¿Qué quieres hacer hoy?</h2>

            {loading && <LoadingState label="Cargando inicio" />}
            {loadError.failed && (
              <LoadErrorState
                title="No pudimos cargar el inicio"
                message={loadError.message}
                retrying={loadError.retrying}
                onRetry={loadError.retry}
              />
            )}

            <Link
              to="/fletes/nuevo"
              aria-labelledby="inicio-accion-nuevo"
              className="flex min-h-24 items-center justify-between gap-4 rounded-md bg-blue-600 p-4 text-white transition-colors hover:bg-blue-700 lg:p-6"
            >
              <span className="flex min-w-0 items-center gap-3 lg:gap-4">
                <i
                  aria-hidden="true"
                  className="pi pi-plus-circle shrink-0 text-2xl lg:text-3xl"
                />
                <span className="flex min-w-0 flex-col gap-1">
                  <span id="inicio-accion-nuevo" className="text-xl font-semibold">
                    Nuevo flete
                  </span>
                  <span className="text-sm text-blue-100 lg:hidden">
                    Anota los datos que tengas a mano
                  </span>
                </span>
              </span>
              <i aria-hidden="true" className="pi pi-angle-right shrink-0 text-xl lg:text-2xl" />
            </Link>

            <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
              <Link
                to="/fletes"
                aria-labelledby="inicio-accion-fletes"
                className="flex h-full min-h-20 items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i aria-hidden="true" className="pi pi-truck shrink-0 text-2xl text-blue-600" />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span
                      id="inicio-accion-fletes"
                      className="text-base font-semibold text-gray-900"
                    >
                      Ver mis fletes
                    </span>
                    {!loading && !loadError.failed && (
                      <>
                        <span className="text-sm text-gray-600 tabular-nums lg:hidden">
                          {fleetMobileSubtitle}
                        </span>
                        <span className="hidden text-sm text-gray-600 tabular-nums lg:inline">
                          {fleetDesktopSubtitle}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <i
                  aria-hidden="true"
                  className="pi pi-angle-right shrink-0 text-xl text-gray-500"
                />
              </Link>

              <Link
                to="/gastos"
                aria-labelledby="inicio-accion-gastos"
                className="flex h-full min-h-20 items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i
                    aria-hidden="true"
                    className="pi pi-receipt shrink-0 text-2xl text-blue-600"
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span
                      id="inicio-accion-gastos"
                      className="text-base font-semibold text-gray-900"
                    >
                      Ver mis gastos
                    </span>
                    {!loading && !loadError.failed && (
                      <>
                        <span className="text-sm text-gray-600 tabular-nums lg:hidden">
                          {expensesMobileSubtitle}
                        </span>
                        <span className="hidden text-sm text-gray-600 tabular-nums lg:inline">
                          {expensesDesktopSubtitle}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <i
                  aria-hidden="true"
                  className="pi pi-angle-right shrink-0 text-xl text-gray-500"
                />
              </Link>

              <Link
                to="/creditos"
                aria-labelledby="inicio-accion-creditos"
                className="flex h-full min-h-20 items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50 lg:hidden"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i
                    aria-hidden="true"
                    className="pi pi-credit-card shrink-0 text-2xl text-blue-600"
                  />
                  <span
                    id="inicio-accion-creditos"
                    className="text-base font-semibold text-gray-900"
                  >
                    Créditos
                  </span>
                </span>
                <i
                  aria-hidden="true"
                  className="pi pi-angle-right shrink-0 text-xl text-gray-500"
                />
              </Link>

              <Link
                to="/utilidad"
                aria-labelledby="inicio-accion-utilidad"
                className="flex h-full min-h-20 items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50 lg:col-span-2"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i
                    aria-hidden="true"
                    className="pi pi-chart-line shrink-0 text-2xl text-blue-600"
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span
                      id="inicio-accion-utilidad"
                      className="text-base font-semibold text-gray-900"
                    >
                      Utilidad
                    </span>
                    <span className="text-sm text-gray-600">
                      Valor de fletes, gastos reales y utilidad por mes
                    </span>
                  </span>
                </span>
                <i
                  aria-hidden="true"
                  className="pi pi-angle-right shrink-0 text-xl text-gray-500"
                />
              </Link>
            </div>

            {canAccessAdminUsers(session.data) && (
              <Link
                to="/usuarios"
                aria-labelledby="inicio-accion-usuarios"
                className="flex min-h-20 items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 transition-colors hover:bg-gray-50 lg:hidden"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <i aria-hidden="true" className="pi pi-users shrink-0 text-2xl text-blue-600" />
                  <span id="inicio-accion-usuarios" className="text-base font-semibold text-gray-900">
                    Usuarios
                  </span>
                </span>
                <i
                  aria-hidden="true"
                  className="pi pi-angle-right shrink-0 text-xl text-gray-500"
                />
              </Link>
            )}
          </section>

          {latestDraft !== null && (
            <section
              aria-label="Flete reciente"
              className="flex flex-col gap-3 lg:col-span-4 lg:gap-4"
            >
              <h2 className="text-base font-semibold text-gray-900">Para retomar</h2>
              <div className="flex items-center justify-between gap-3 rounded-md border border-gray-200 bg-white p-4 lg:flex-col lg:items-stretch lg:gap-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-xs font-medium text-blue-700">Borrador sin cerrar</span>
                  <span className="text-base font-semibold text-gray-900">{draftRoute}</span>
                  <span className="text-xs font-medium text-gray-600 lg:hidden">
                    {draftMobileMeta}
                  </span>
                  <span className="hidden text-xs font-medium text-gray-600 lg:inline">
                    {draftDesktopMeta}
                  </span>
                </div>
                <Link
                  to={`/fletes/${latestDraft.id}/editar`}
                  className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white px-4 text-xs font-medium text-gray-900 transition-colors hover:bg-gray-50 lg:w-full"
                >
                  <span className="lg:hidden">Continuar</span>
                  <span className="hidden lg:inline">Continuar flete</span>
                </Link>
              </div>
            </section>
          )}
        </div>

        {!loading && !loadError.failed && (
          <div className="mt-6 grid gap-6 lg:mt-8 lg:grid-cols-12 lg:gap-x-6 lg:gap-y-8">
            <section
              aria-label="Saldo del mes"
              className="flex flex-col gap-3 lg:col-span-12 lg:gap-4"
            >
            <h2 className="text-base font-semibold text-gray-900">Saldo del mes</h2>
            <dl className="grid grid-cols-2 gap-4 rounded-md border border-gray-200 bg-white p-4 sm:grid-cols-4 lg:p-6">
              {balanceItems.map((item) => (
                <div key={item.label} className="flex flex-col gap-1">
                  <dt className="text-xs font-medium text-gray-500">{item.label}</dt>
                  <dd
                    className={cn(
                      'font-mono text-base font-semibold tabular-nums',
                      item.value < 0 ? 'text-red-600' : 'text-gray-900',
                    )}
                  >
                    {formatMoney(item.value)}
                  </dd>
                </div>
              ))}
            </dl>
            </section>

            <div className="lg:col-span-12">
              <MonthlyExpenseChartCard chart={expenseChart} />
            </div>

            {profitChart.bars.length > 0 && (
              <section
                aria-label="Ganancia del mes"
                className="flex flex-col gap-3 lg:col-span-12 lg:gap-4"
              >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-gray-900">Ganancia del mes</h2>
              <p className="flex items-baseline gap-2 text-sm text-gray-600">
                <span>Total del mes</span>
                <span className="font-mono text-base font-semibold tabular-nums text-gray-900">
                  {formatMoney(profitChart.total)}
                </span>
              </p>
            </div>
            <ul className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4">
              {profitChart.bars.map((bar) => {
                const width = `${Math.round((Math.abs(bar.utility) / maxProfitMagnitude) * 100)}%`
                return (
                  <li key={bar.tripId} className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-gray-900 wrap-break-word">
                        {bar.label}
                      </span>
                      <span
                        className={cn(
                          'font-mono text-sm font-semibold tabular-nums',
                          bar.utility < 0 ? 'text-red-600' : 'text-gray-900',
                        )}
                      >
                        {formatMoney(bar.utility)}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="h-2 w-full overflow-hidden rounded-full bg-gray-100"
                    >
                      <div
                        className={cn(
                          'h-full rounded-full',
                          bar.utility < 0 ? 'bg-red-500' : 'bg-blue-600',
                        )}
                        style={{ width }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
