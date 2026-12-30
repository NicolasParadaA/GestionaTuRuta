import { createBrowserRouter } from 'react-router'
import {
  ForgotPasswordScreen,
  LoginRoute,
  RequireAuth,
  ResetPasswordScreen,
  VerifyEmailScreen,
} from '../features/auth'
import { HomeScreen } from './HomeScreen'
import { RootLayout } from './RootLayout'
import {
  AdminUsersRoute,
  CreditsRoute,
  EditTripRoute,
  ExpensesRoute,
  FinishedTripsRoute,
  NewTripRoute,
  TrashRoute,
  TripListRoute,
  UtilityRoute,
} from './routeScreens'

/**
 * Application routes: the home screen, the new trip form, the trip list, the trip opened
 * for editing and the expense list. The «Ver mis fletes» action of the home screen points at
 * `/fletes`.
 *
 * La dirección de un flete guardado (P6a) es `/fletes/:tripId/editar`. Lleva el `id` tal como
 * se generó al guardarlo —un UUID— porque es la única identidad que el flete ya tiene: no se
 * inventa un slug a partir de los datos, que cambiarían al corregirlos y romperían el enlace
 * guardado en el teléfono. El segmento `editar` dice qué se hace con el flete y, de paso, deja
 * la dirección fuera del espacio de `fletes/nuevo`, sin depender del orden en que el router
 * resuelve un segmento fijo contra uno variable.
 *
 * `/gastos` es la lista propia de gastos (Historia 3b) y vive fuera de `/fletes` porque un gasto
 * puede no ser de ningún viaje: colgarla de un flete diría lo contrario.
 */
export const router = createBrowserRouter([
  { path: '/login', Component: LoginRoute },
  { path: '/recuperar', Component: ForgotPasswordScreen },
  { path: '/restablecer', Component: ResetPasswordScreen },
  { path: '/verificar-correo', Component: VerifyEmailScreen },
  {
    path: '/',
    Component: RequireAuth,
    children: [
      {
        Component: RootLayout,
        children: [
          { index: true, Component: HomeScreen },
          { path: 'fletes', Component: TripListRoute },
          { path: 'fletes/terminados', Component: FinishedTripsRoute },
          { path: 'fletes/nuevo', Component: NewTripRoute },
          { path: 'fletes/papelera', Component: TrashRoute },
          { path: 'fletes/:tripId/editar', Component: EditTripRoute },
          { path: 'gastos', Component: ExpensesRoute },
          { path: 'creditos', Component: CreditsRoute },
          { path: 'utilidad', Component: UtilityRoute },
          { path: 'usuarios', Component: AdminUsersRoute },
        ],
      },
    ],
  },
])
