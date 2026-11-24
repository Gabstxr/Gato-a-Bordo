import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'

import { fakeAuth } from '@/test/fake-auth'

import { AuthContext, type AuthContextValue } from './auth-context'
import { RequireAuth } from './require-auth'

function SignInProbe() {
  const location = useLocation()
  return <p>Página de entrada: {`${location.pathname}${location.search}`}</p>
}

function renderAt(path: string, auth: AuthContextValue) {
  const router = createMemoryRouter(
    [
      {
        element: <RequireAuth />,
        children: [{ path: 'viagens', element: <p>Lista de viagens</p> }],
      },
      { path: 'entrar', element: <SignInProbe /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <AuthContext.Provider value={auth}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

describe('RequireAuth', () => {
  it('leva o usuário deslogado para /entrar com o destino codificado', async () => {
    const router = renderAt('/viagens', fakeAuth('signed-out'))

    expect(await screen.findByText(/Página de entrada/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
    expect(router.state.location.search).toBe('?para=%2Fviagens')
    expect(screen.queryByText('Lista de viagens')).not.toBeInTheDocument()
  })

  it('sem backend configurado, mostra o aviso em vez de redirecionar', () => {
    const router = renderAt('/viagens', fakeAuth('unconfigured'))

    expect(
      screen.getByRole('heading', { name: 'Backend ainda não configurado' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/viagens')
    expect(screen.queryByText('Lista de viagens')).not.toBeInTheDocument()
  })

  it('enquanto verifica a sessão, não redireciona nem mostra o conteúdo', () => {
    const router = renderAt('/viagens', fakeAuth('loading'))

    expect(screen.getByText('Verificando sua sessão…')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/viagens')
    expect(screen.queryByText('Lista de viagens')).not.toBeInTheDocument()
  })
})
