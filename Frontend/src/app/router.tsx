import { createBrowserRouter } from 'react-router'
import { HomeScreen } from './HomeScreen'
import { RootLayout } from './RootLayout'

/**
 * Rutas de la aplicación. En este ciclo hay una sola: el inicio. Las dos acciones del
 * inicio apuntan a `/fletes/nuevo` y `/fletes`, que se implementan en los ciclos siguientes.
 */
export const router = createBrowserRouter([
  {
    path: '/',
    Component: RootLayout,
    children: [{ index: true, Component: HomeScreen }],
  },
])
