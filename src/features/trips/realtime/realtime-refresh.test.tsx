import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'
import { useTripFinance } from '@/features/finance/data/use-trip-finance'
import { useTripPlaces } from '@/features/places/data/use-trip-places'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'
import { createFakeRealtime } from '@/test/fake-realtime'

import { COALESCE_MS } from './trip-change-bus'
import { useTripRealtime } from './use-trip-realtime'

const hoisted = vi.hoisted(() => ({ fake: null as ReturnType<typeof createFakeRealtime> | null }))

vi.mock('./realtime-client', async (importOriginal) => {
  const original = await importOriginal<typeof import('./realtime-client')>()
  return {
    ...original,
    toRealtimeClient: () => {
      if (!hoisted.fake) throw new Error('fake de Realtime não preparado')
      return hoisted.fake.client
    },
  }
})

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const USER = '00000000-0000-4000-8000-000000000001'

const routes = [
  {
    method: 'GET',
    path: '/rest/v1/trip_members',
    respond: {
      status: 200,
      body: [
        {
          user_id: USER,
          role: 'owner',
          joined_at: '2026-11-01T00:00:00Z',
          household_id: null,
          profiles: { display_name: 'A' },
        },
      ],
    },
  },
  { method: 'GET', path: '/rest/v1/trip_households', respond: { status: 200, body: [] } },
  { method: 'GET', path: '/rest/v1/expenses', respond: { status: 200, body: [] } },
  { method: 'GET', path: '/rest/v1/settlements', respond: { status: 200, body: [] } },
  { method: 'GET', path: '/rest/v1/trip_places', respond: { status: 200, body: [] } },
] satisfies FakeRoute[]

function count(fetchMock: ReturnType<typeof fakeFetch>, path: string): number {
  return calledRoutes(fetchMock).filter((route) => route.endsWith(path)).length
}

function wrapperFor(auth: AuthContextValue) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <StrictMode>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </StrictMode>
    )
  }
}

/** Avança o relógio falso (coalescência) e deixa as buscas terminarem. */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  hoisted.fake = createFakeRealtime()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('tempo real nos cadernos', () => {
  it('mudança em expenses recarrega só o Financeiro, sem voltar ao skeleton', async () => {
    const fetchMock = fakeFetch(routes)
    const client = testClient(fetchMock)
    const fake = hoisted.fake
    const { result } = renderHook(
      () => {
        useTripRealtime(TRIP_ID)
        return {
          finance: useTripFinance(client, USER, TRIP_ID),
          places: useTripPlaces(client, USER, TRIP_ID),
        }
      },
      { wrapper: wrapperFor(fakeAuth('signed-in', client)) },
    )
    await waitFor(() => {
      expect(result.current.finance.status).toBe('ready')
      expect(result.current.places.status).toBe('ready')
    })
    await waitFor(() => {
      expect(fake?.open()).toHaveLength(1)
    })
    const financeBefore = count(fetchMock, '/expenses')
    const placesBefore = count(fetchMock, '/trip_places')

    vi.useFakeTimers()
    const statuses: string[] = []
    fake?.open()[0]?.emitChange({ table: 'expenses', op: 'INSERT' })
    await advance(COALESCE_MS - 1)
    statuses.push(result.current.finance.status) // ainda dentro da janela de coalescência
    await advance(1)
    statuses.push(result.current.finance.status)
    await advance(50)
    statuses.push(result.current.finance.status)

    expect(statuses).toEqual(['ready', 'ready', 'ready'])
    expect(count(fetchMock, '/expenses')).toBe(financeBefore + 1)
    expect(count(fetchMock, '/trip_places')).toBe(placesBefore)
  })

  it('confirmação de pagamento feita por outra pessoa aparece nos saldos, sem voltar ao skeleton', async () => {
    const OTHER = '00000000-0000-4000-8000-000000000002'
    const pendingRow = {
      id: 's1',
      from_user_id: OTHER,
      to_user_id: USER,
      amount_cents: 2000,
      paid_at: '2026-11-12',
      note: null,
      created_by: OTHER,
      created_at: '2026-11-12T10:00:00Z',
      confirmed_at: null,
    }
    const withSettlement = (row: Record<string, unknown>) =>
      fakeFetch([
        {
          method: 'GET',
          path: '/rest/v1/trip_members',
          respond: {
            status: 200,
            body: [USER, OTHER].map((id, index) => ({
              user_id: id,
              role: index === 0 ? 'owner' : 'editor',
              joined_at: `2026-11-0${index + 1}T00:00:00Z`,
              household_id: null,
              profiles: { display_name: index === 0 ? 'A' : 'B' },
            })),
          },
        },
        { method: 'GET', path: '/rest/v1/trip_households', respond: { status: 200, body: [] } },
        {
          method: 'GET',
          path: '/rest/v1/expenses',
          respond: {
            status: 200,
            body: [
              {
                id: 'e1',
                paid_by: USER,
                paid_by_household_id: null,
                amount_cents: 10000,
                description: 'Jantar',
                category: 'alimentacao',
                spent_on: '2026-11-10',
                split_mode: 'equal',
                created_at: '2026-11-10T20:00:00Z',
                updated_at: '2026-11-10T20:00:00Z',
                created_by: USER,
                updated_by: null,
                expense_splits: [USER, OTHER].map((user_id) => ({
                  user_id,
                  amount_cents: 5000,
                  shares: null,
                })),
              },
            ],
          },
        },
        { method: 'GET', path: '/rest/v1/settlements', respond: { status: 200, body: [row] } },
      ])
    const pendingFetch = withSettlement(pendingRow)
    const confirmedFetch = withSettlement({ ...pendingRow, confirmed_at: '2026-11-13T09:00:00Z' })
    let confirmed = false
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      (confirmed ? confirmedFetch : pendingFetch)(input, init),
    )
    const client = testClient(fetchMock)
    const fake = hoisted.fake
    const { result } = renderHook(
      () => {
        useTripRealtime(TRIP_ID)
        return useTripFinance(client, USER, TRIP_ID)
      },
      { wrapper: wrapperFor(fakeAuth('signed-in', client)) },
    )
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
      expect(fake?.open()).toHaveLength(1)
    })
    const owed = () => result.current.derived?.balances.find((b) => b.userId === OTHER)
    expect(result.current.derived?.pendingSettlements).toHaveLength(1)
    expect(owed()?.balanceCents).toBe(-5000)

    // O recebedor confirma em outro dispositivo: o banco faz UPDATE em settlements.
    confirmed = true
    vi.useFakeTimers()
    const statuses: string[] = []
    fake?.open()[0]?.emitChange({ table: 'settlements', op: 'UPDATE' })
    await advance(COALESCE_MS + 50)
    statuses.push(result.current.status)

    expect(statuses).toEqual(['ready'])
    expect(result.current.derived?.pendingSettlements).toHaveLength(0)
    expect(owed()?.balanceCents).toBe(-3000)
  })

  it('uma rajada vira uma única recarga', async () => {
    const fetchMock = fakeFetch(routes)
    const client = testClient(fetchMock)
    const fake = hoisted.fake
    const { result } = renderHook(
      () => {
        useTripRealtime(TRIP_ID)
        return useTripFinance(client, USER, TRIP_ID)
      },
      { wrapper: wrapperFor(fakeAuth('signed-in', client)) },
    )
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
      expect(fake?.open()).toHaveLength(1)
    })
    const before = count(fetchMock, '/expenses')

    vi.useFakeTimers()
    for (let i = 0; i < 8; i += 1) {
      fake?.open()[0]?.emitChange({ table: 'expenses', op: 'UPDATE' })
      await advance(50)
    }
    await advance(COALESCE_MS)

    expect(count(fetchMock, '/expenses')).toBe(before + 1)
  })

  it('reconexão recarrega os cadernos', async () => {
    const fetchMock = fakeFetch(routes)
    const client = testClient(fetchMock)
    const fake = hoisted.fake
    const { result } = renderHook(
      () => {
        useTripRealtime(TRIP_ID)
        return useTripPlaces(client, USER, TRIP_ID)
      },
      { wrapper: wrapperFor(fakeAuth('signed-in', client)) },
    )
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
      expect(fake?.open()).toHaveLength(1)
    })
    const channel = fake?.open()[0]
    const before = count(fetchMock, '/trip_places')

    vi.useFakeTimers()
    channel?.emitStatus('SUBSCRIBED')
    channel?.emitStatus('TIMED_OUT')
    channel?.emitStatus('SUBSCRIBED')
    await advance(COALESCE_MS)

    expect(count(fetchMock, '/trip_places')).toBe(before + 1)
    expect(result.current.status).toBe('ready')
  })

  it('falha numa recarga em segundo plano mantém os dados na tela', async () => {
    let failing = false
    const flaky = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (failing) throw new TypeError('Failed to fetch')
      return fakeFetch(routes)(input, init)
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = testClient(flaky)
    const fake = hoisted.fake
    const { result } = renderHook(
      () => {
        useTripRealtime(TRIP_ID)
        return useTripPlaces(client, USER, TRIP_ID)
      },
      { wrapper: wrapperFor(fakeAuth('signed-in', client)) },
    )
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
      expect(fake?.open()).toHaveLength(1)
    })

    failing = true
    vi.useFakeTimers()
    fake?.open()[0]?.emitChange({ table: 'trip_places', op: 'UPDATE' })
    await advance(COALESCE_MS + 100)

    expect(result.current.status).toBe('ready')
  })

  it('desmontar remove o canal (StrictMode incluso)', async () => {
    const client = testClient(fakeFetch(routes))
    const fake = hoisted.fake
    const { unmount } = renderHook(() => useTripRealtime(TRIP_ID), {
      wrapper: wrapperFor(fakeAuth('signed-in', client)),
    })
    await waitFor(() => {
      expect(fake?.open()).toHaveLength(1)
    })
    unmount()
    expect(fake?.open()).toHaveLength(0)
  })

  it('assina o tópico da viagem, autenticando antes', async () => {
    const client = testClient(fakeFetch(routes))
    const fake = hoisted.fake
    renderHook(() => useTripRealtime(TRIP_ID), {
      wrapper: wrapperFor(fakeAuth('signed-in', client)),
    })
    await waitFor(() => {
      expect(fake?.channels.map((channel) => channel.topic)).toEqual([`trip:${TRIP_ID}`])
    })
    expect(fake?.order.slice(0, 2)).toEqual(['authenticate', 'open'])
  })

  it('não assina no exemplo (sem id), deslogado nem sem backend configurado', async () => {
    const fake = hoisted.fake
    const client = testClient(fakeFetch(routes))
    const cases: AuthContextValue[] = [
      fakeAuth('signed-in', client),
      fakeAuth('signed-out', client),
      fakeAuth('unconfigured'),
    ]
    const ids = [undefined, TRIP_ID, TRIP_ID]
    for (const [index, auth] of cases.entries()) {
      const { result, unmount } = renderHook(() => useTripRealtime(ids[index]), {
        wrapper: wrapperFor(auth),
      })
      await act(async () => {
        await Promise.resolve()
      })
      expect(result.current).toBeNull()
      unmount()
    }
    expect(fake?.channels).toHaveLength(0)
    expect(fake?.authenticate).not.toHaveBeenCalled()
  })

  it('expõe o status da conexão', async () => {
    const client = testClient(fakeFetch(routes))
    const fake = hoisted.fake
    const { result } = renderHook(() => useTripRealtime(TRIP_ID), {
      wrapper: wrapperFor(fakeAuth('signed-in', client)),
    })
    await waitFor(() => {
      expect(fake?.open()).toHaveLength(1)
    })
    expect(result.current).toBe('connecting')
    act(() => {
      fake?.open()[0]?.emitStatus('SUBSCRIBED')
    })
    expect(result.current).toBe('live')
    act(() => {
      fake?.open()[0]?.emitStatus('CHANNEL_ERROR')
    })
    expect(result.current).toBe('reconnecting')
  })
})
