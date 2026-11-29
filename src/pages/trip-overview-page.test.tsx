import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { TripOverviewPage } from './trip-overview-page'

const TRIP: Trip = {
  id: '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab',
  title: 'Férias',
  destination: 'Lisboa',
  startDate: '2027-07-01',
  endDate: '2027-07-10',
  currency: 'EUR',
  budgetCents: null,
}

function renderOverview(routes: FakeRoute[], isExample = false) {
  const fetch = fakeFetch(routes)
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip: TRIP, isExample }} />,
        children: [{ index: true, element: <TripOverviewPage /> }],
      },
    ],
    { initialEntries: [`/viagens/${TRIP.id}`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return fetch
}

function role(value: string): FakeRoute {
  return {
    method: 'GET',
    path: '/rest/v1/trip_members',
    respond: { status: 200, body: [{ role: value }] },
  }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripOverviewPage: link "Editar viagem"', () => {
  it.each(['owner', 'editor'])('%s vê o link para a edição', async (value) => {
    renderOverview([role(value)])
    expect(await screen.findByRole('link', { name: 'Editar viagem' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP.id}/editar`,
    )
  })

  it('viewer não vê o link', async () => {
    const fetch = renderOverview([role('viewer')])
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalled()
    })
    await screen.findByText('Lisboa')
    expect(screen.queryByRole('link', { name: 'Editar viagem' })).not.toBeInTheDocument()
  })

  it('viagem de exemplo: sem link e sem buscar o papel', () => {
    const fetch = renderOverview([], true)
    expect(screen.queryByRole('link', { name: 'Editar viagem' })).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})
