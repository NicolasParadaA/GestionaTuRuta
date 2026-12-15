import { createBrowserRouter } from 'react-router'
import { EditTripScreen } from '../features/fletes/ui/EditTripScreen'
import { ExpensesScreen } from '../features/fletes/ui/ExpensesScreen'
import { NewTripScreen } from '../features/fletes/ui/NewTripScreen'
import { TripListScreen } from '../features/fletes/ui/TripListScreen'
import { HomeScreen } from './HomeScreen'
import { RootLayout } from './RootLayout'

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
  {
    path: '/',
    Component: RootLayout,
    children: [
      { index: true, Component: HomeScreen },
      { path: 'fletes', Component: TripListScreen },
      { path: 'fletes/nuevo', Component: NewTripScreen },
      { path: 'fletes/:tripId/editar', Component: EditTripScreen },
      { path: 'gastos', Component: ExpensesScreen },
    ],
  },
])
