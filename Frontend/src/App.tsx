import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { router } from './app/router'
import { sessionQueryKey } from './features/auth/data/authQueries'
import { setUnauthorizedHandler } from './features/auth/data/sessionEvents'
import { queryClient } from './lib/queryClient'

// Un 401 de /trips o /expenses significa que la sesión venció: se limpia la caché y se vuelve
// a /login conservando la ruta para que el usuario retome después de entrar.
setUnauthorizedHandler(() => {
  const { pathname, search } = router.state.location
  queryClient.clear()
  queryClient.setQueryData(sessionQueryKey, null)
  if (pathname === '/login') return
  void router.navigate('/login', {
    replace: true,
    state: { reason: 'expired', from: `${pathname}${search}` },
  })
})

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export default App
