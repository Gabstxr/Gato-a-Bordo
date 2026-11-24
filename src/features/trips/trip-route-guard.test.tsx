import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation, useParams } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'
import { fakeAuth } from '@/test/fake-auth'

import { TripRouteGuard } from './trip-route-guard'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

function TripProbe() {
  const { tripId } = useParams()
  return <p>Viagem {tripId}</p>
}

function SignInProbe() {
  const location = useLocation()
  return <p>Entrar: {location.search}</p>
}

function renderAt(path: string, auth: AuthContextValue) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <TripRouteGuard />,
        children: [{ index: true, element: <TripProbe /> }],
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

const PUBLIC_STATUSES = ['signed-out', 'unconfigured', 'loading', 'signed-in'] satisfies Array<
  AuthContextValue['status']
>

describe('TripRouteGuard', () => {
  it.each(PUBLIC_STATUSES)('/viagens/exemplo é pública (%s)', (status) => {
    renderAt('/viagens/exemplo', fakeAuth(status))
    expect(screen.getByText('Viagem exemplo')).toBeInTheDocument()
  })

  it('viagem real com sessão: mostra a viagem', () => {
    renderAt(`/viagens/${TRIP_ID}`, fakeAuth('signed-in'))
    expect(screen.getByText(`Viagem ${TRIP_ID}`)).toBeInTheDocument()
  })

  it('viagem real sem sessão: redireciona para /entrar com o destino', async () => {
    const router = renderAt(`/viagens/${TRIP_ID}`, fakeAuth('signed-out'))
    expect(await screen.findByText(/Entrar:/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/entrar')
    expect(router.state.location.search).toBe(`?para=${encodeURIComponent(`/viagens/${TRIP_ID}`)}`)
    expect(screen.queryByText(`Viagem ${TRIP_ID}`)).not.toBeInTheDocument()
  })

  it('viagem real sem backend: mostra o aviso', () => {
    renderAt(`/viagens/${TRIP_ID}`, fakeAuth('unconfigured'))
    expect(
      screen.getByRole('heading', { name: 'Backend ainda não configurado' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(`Viagem ${TRIP_ID}`)).not.toBeInTheDocument()
  })
})
