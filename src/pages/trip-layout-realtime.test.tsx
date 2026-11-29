import { act, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { ThemeProvider } from '@/features/theme/theme-provider'
import { COALESCE_MS } from '@/features/trips/realtime/trip-change-bus'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch } from '@/test/fake-fetch'
import { createFakeRealtime } from '@/test/fake-realtime'

import { TripLayout } from './trip-layout'

const hoisted = vi.hoisted(() => ({ fake: null as ReturnType<typeof createFakeRealtime> | null }))

vi.mock('@/features/trips/realtime/realtime-client', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/features/trips/realtime/realtime-client')>()
  return {
    ...original,
    toRealtimeClient: () => {
      if (!hoisted.fake) throw new Error('fake de Realtime não preparado')
      return hoisted.fake.client
    },
  }
})

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

const TRIP_ROW = {
  id: TRIP_ID,
  title: 'Férias',
  destination: 'Lisboa',
  start_date: '2027-07-01',
  end_date: '2027-07-10',
  currency: 'EUR',
  budget_cents: null,
  cover_path: null,
  cover_url: null,
  cover_credit_name: null,
  cover_credit_url: null,
  created_by: '00000000-0000-4000-8000-000000000001',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

/** Busca da viagem: devolve a linha enquanto a pessoa é membro; depois a RLS esconde. */
function tripFetch(state: { member: boolean }) {
  const visible = fakeFetch([
    { method: 'GET', path: '/rest/v1/trips', respond: { status: 200, body: [TRIP_ROW] } },
  ])
  const hidden = fakeFetch([
    { method: 'GET', path: '/rest/v1/trips', respond: { status: 200, body: [] } },
  ])
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    (state.member ? visible : hidden)(input, init),
  )
  return { fetchMock, visible, hidden }
}

beforeEach(() => {
  hoisted.fake = createFakeRealtime()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TripLayout: membro removido da viagem aberta', () => {
  it('ao ser removido, a viagem some, o canal é removido e não volta a assinar', async () => {
    const state = { member: true }
    const { fetchMock, hidden } = tripFetch(state)
    const client = testClient(fetchMock)
    const router = createMemoryRouter(
      [
        {
          path: 'viagens/:tripId',
          element: <TripLayout />,
          children: [{ index: true, element: <p>Conteúdo da aba</p> }],
        },
      ],
      { initialEntries: [`/viagens/${TRIP_ID}`] },
    )
    render(
      <AuthContext.Provider value={fakeAuth('signed-in', client)}>
        <ThemeProvider>
          <RouterProvider router={router} />
        </ThemeProvider>
      </AuthContext.Provider>,
    )

    const fake = hoisted.fake
    await screen.findByText('Conteúdo da aba')
    await waitFor(() => {
      expect(fake?.open()).toHaveLength(1)
    })
    const channel = fake?.open()[0]
    expect(channel?.topic).toBe(`trip:${TRIP_ID}`)

    // Outro membro remove esta pessoa: o broadcast de trip_members recarrega a viagem,
    // que agora volta vazia (a RLS esconde).
    state.member = false
    vi.useFakeTimers()
    act(() => {
      channel?.emitChange({ table: 'trip_members', op: 'DELETE' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(COALESCE_MS + 50)
    })
    vi.useRealTimers()

    await waitFor(() => {
      expect(screen.queryByText('Conteúdo da aba')).not.toBeInTheDocument()
    })
    expect(calledRoutes(hidden)).toContain('GET /rest/v1/trips')
    expect(channel?.removed).toBe(true)
    expect(fake?.open()).toHaveLength(0)

    // Renovar o token (SIGNED_IN / TOKEN_REFRESHED) não reabre o canal da viagem perdida.
    const opened = fake?.channels.length
    act(() => {
      fake?.changeToken()
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(fake?.channels.length).toBe(opened)
    expect(fake?.open()).toHaveLength(0)
  })
})
