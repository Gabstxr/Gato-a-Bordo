import { act, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'

import { routes } from '@/app/router'
import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth } from '@/test/fake-auth'

type MemoryRouter = ReturnType<typeof createMemoryRouter>
type RouterState = MemoryRouter['state']

const isSettled = (state: RouterState) => state.initialized && state.navigation.state === 'idle'

/**
 * Espera o router carregar as rotas lazy e terminar a navegação em curso. O `act` assíncrono
 * garante que o React já desenhou a página nova quando a promessa resolve.
 */
export async function waitForRouter(router: MemoryRouter) {
  await act(
    () =>
      new Promise<void>((resolve) => {
        if (isSettled(router.state)) return resolve()
        const unsubscribe = router.subscribe((state) => {
          if (!isSettled(state)) return
          unsubscribe()
          resolve()
        })
      }),
  )
}

/** App inteiro (rotas reais, sem backend configurado) aberto em `path`, sem esperar as rotas lazy. */
export function mountRoute(path: string): MemoryRouter {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthContext.Provider value={fakeAuth('unconfigured')}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

/** Como `mountRoute`, já com a página carregada. */
export async function renderRoute(path: string): Promise<MemoryRouter> {
  const router = mountRoute(path)
  await waitForRouter(router)
  return router
}
