import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { OfflineRuntime } from './OfflineRuntime'
import { router } from './router'
import { clearCachedSessionOnly, sessionQueryKey } from '../features/auth'
import { setUnauthorizedHandler } from '../shared/api/sessionEvents'
import { queryClient } from '../shared/lib/queryClient'
import { setActiveOfflineAccountId } from '../shared/offline'

// Un 401 de /trips o /expenses significa que la sesión venció: se limpia la caché en memoria y
// se vuelve a /login conservando la ruta. Solo se borra la sesión guardada, nunca los snapshots,
// el outbox ni los conflictos de la cuenta.
setUnauthorizedHandler(() => {
  const { pathname, search } = router.state.location
  queryClient.clear()
  queryClient.setQueryData(sessionQueryKey, null)
  void clearCachedSessionOnly().catch(() => undefined)
  setActiveOfflineAccountId(null)
  if (pathname === '/login') return
  void router.navigate('/login', {
    replace: true,
    state: { reason: 'expired', from: `${pathname}${search}` },
  })
})

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <OfflineRuntime />
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

export default App
