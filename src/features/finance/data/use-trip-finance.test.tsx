import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { testClient } from '@/test/fake-auth'
import { fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { useTripFinance } from './use-trip-finance'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const C = '00000000-0000-4000-8000-00000000000c'
const COUPLE = '22222222-2222-4222-8222-222222222222'

function member(userId: string, role: string, joined: string, householdId: string | null) {
  return {
    user_id: userId,
    role,
    joined_at: `2026-11-0${joined}T00:00:00Z`,
    household_id: householdId,
    profiles: { display_name: userId.slice(-1).toUpperCase() },
  }
}

function expense(splits: { user_id: string; amount_cents: number }[]) {
  return {
    id: 'e1',
    paid_by: C,
    paid_by_household_id: null,
    amount_cents: 30000,
    description: 'Jantar',
    category: 'alimentacao',
    spent_on: '2026-11-10',
    split_mode: 'equal',
    created_at: '2026-11-10T20:00:00Z',
    updated_at: '2026-11-10T20:00:00Z',
    created_by: C,
    updated_by: null,
    expense_splits: splits.map((split) => ({ ...split, shares: null })),
  }
}

const COUPLE_DINNER = [
  { user_id: A, amount_cents: 10000 },
  { user_id: B, amount_cents: 10000 },
  { user_id: C, amount_cents: 10000 },
]

function routes(expenses: unknown[] = [expense(COUPLE_DINNER)], settlements: unknown[] = []) {
  return [
    {
      method: 'GET',
      path: '/rest/v1/trip_members',
      respond: {
        status: 200,
        body: [
          member(A, 'owner', '1', COUPLE),
          member(B, 'viewer', '2', COUPLE),
          member(C, 'editor', '3', null),
        ],
      },
    },
    {
      method: 'GET',
      path: '/rest/v1/trip_households',
      respond: { status: 200, body: [{ id: COUPLE, name: 'A e B', kind: 'couple' }] },
    },
    { method: 'GET', path: '/rest/v1/expenses', respond: { status: 200, body: expenses } },
    { method: 'GET', path: '/rest/v1/settlements', respond: { status: 200, body: settlements } },
  ] satisfies FakeRoute[]
}

function balancesByUser(
  balances: readonly { userId: string; balanceCents: number }[] | undefined,
): Record<string, number> {
  return Object.fromEntries((balances ?? []).map((b) => [b.userId, b.balanceCents]))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useTripFinance', () => {
  it('começa carregando, sem dados derivados', () => {
    const client = testClient(fakeFetch(routes()))
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))
    expect(result.current.status).toBe('loading')
    expect(result.current.derived).toBeNull()
    expect(result.current.engineError).toBeNull()
  })

  it('deriva saldos, casal e sugestões do exemplo R$300 (casal A,B + C, pago por C)', async () => {
    const client = testClient(fakeFetch(routes()))
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))
    await waitFor(() => expect(result.current.status).toBe('ready'))

    const derived = result.current.derived
    expect(balancesByUser(derived?.balances)).toEqual({ [A]: -10000, [B]: -10000, [C]: 20000 })

    const couple = derived?.householdBalances.find((unit) => unit.householdId === COUPLE)
    expect(couple?.balanceCents).toBe(-20000)
    expect(couple?.memberIds).toEqual([A, B])
    const solo = derived?.householdBalances.find((unit) => unit.key === `person:${C}`)
    expect(solo?.balanceCents).toBe(20000)

    expect(derived?.suggestions).toHaveLength(2)
    expect(derived?.suggestions.every((t) => t.toUserId === C && t.amountCents === 10000)).toBe(
      true,
    )
    expect(derived?.householdSuggestions).toHaveLength(1)
    expect(derived?.householdSuggestions[0]).toMatchObject({
      from: { householdId: COUPLE, memberIds: [A, B] },
      to: { key: `person:${C}` },
      amountCents: 20000,
    })

    expect(derived?.totalSpentCents).toBe(30000)
    expect(derived?.myRole).toBe('owner')
    expect(derived?.canEditExpenses).toBe(true)
    expect(result.current.engineError).toBeNull()
  })

  it('leitor não edita despesas; usuário fora da lista tem papel nulo', async () => {
    const client = testClient(fakeFetch(routes()))
    const viewer = renderHook(() => useTripFinance(client, B, TRIP_ID))
    await waitFor(() => expect(viewer.result.current.status).toBe('ready'))
    expect(viewer.result.current.derived).toMatchObject({
      myRole: 'viewer',
      canEditExpenses: false,
    })

    const stranger = renderHook(() => useTripFinance(client, 'estranho', TRIP_ID))
    await waitFor(() => expect(stranger.result.current.status).toBe('ready'))
    expect(stranger.result.current.derived).toMatchObject({ myRole: null, canEditExpenses: false })
  })

  it('acertos entram no saldo', async () => {
    const settlement = {
      id: 's1',
      from_user_id: A,
      to_user_id: C,
      amount_cents: 10000,
      paid_at: '2026-11-11',
      note: null,
      created_by: A,
      created_at: '2026-11-11T10:00:00Z',
    }
    const client = testClient(fakeFetch(routes([expense(COUPLE_DINNER)], [settlement])))
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(balancesByUser(result.current.derived?.balances)).toEqual({
      [A]: 0,
      [B]: -10000,
      [C]: 10000,
    })
  })

  it('partes que não fecham com o total viram engineError, sem lançar', async () => {
    const client = testClient(fakeFetch(routes([expense([{ user_id: A, amount_cents: 100 }])])))
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(result.current.derived).toBeNull()
    expect(result.current.engineError).not.toBeNull()
  })

  it('erro de pertencimento refaz a busca UMA vez e, persistindo, expõe o engineError', async () => {
    const ghost = expense([{ user_id: 'fantasma', amount_cents: 30000 }])
    const fetch = fakeFetch(routes([ghost]))
    const client = testClient(fetch)
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))

    await waitFor(() => expect(result.current.engineError).not.toBeNull())
    expect(result.current.engineError).toMatchObject({ type: 'not_member' })
    const expenseReads = fetch.mock.calls.filter(([url]) => String(url).includes('/expenses'))
    expect(expenseReads).toHaveLength(2)
    // Sem laço: nada de novas buscas depois.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/expenses'))).toHaveLength(2)
  })

  it('durante a nova busca automática não expõe o erro (carregando) e se recupera', async () => {
    const ghost = expense([{ user_id: 'fantasma', amount_cents: 30000 }])
    const bad = fakeFetch(routes([ghost]))
    const good = fakeFetch(routes())
    let reads = 0
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/expenses') && reads++ === 0) return bad(input, init)
      return good(input, init)
    })
    const client = testClient(fetch)
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))

    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current.engineError).toBeNull()
    expect(result.current.derived).not.toBeNull()
    expect(reads).toBe(2)
  })

  it('household_id que não existe nos núcleos conta como sem núcleo', async () => {
    const orphan = routes().map((route) =>
      route.path === '/rest/v1/trip_households'
        ? { ...route, respond: { status: 200, body: [] } }
        : route,
    )
    const client = testClient(fakeFetch(orphan))
    const { result } = renderHook(() => useTripFinance(client, A, TRIP_ID))
    await waitFor(() => expect(result.current.status).toBe('ready'))

    expect(result.current.data?.members.every((m) => m.householdId === null)).toBe(true)
    expect(result.current.derived?.householdMap.size).toBe(0)
    expect(result.current.derived?.householdBalances).toHaveLength(3)
  })

  it('erro do servidor vira status error e retry refaz a busca', async () => {
    const fetch = fakeFetch([
      {
        method: 'GET',
        path: '/rest/v1/trip_members',
        respond: { status: 500, body: { message: 'x' } },
      },
    ])
    const { result } = renderHook(() => useTripFinance(testClient(fetch), A, TRIP_ID))
    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current.derived).toBeNull()

    const callsBefore = fetch.mock.calls.length
    result.current.retry()
    await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(callsBefore))
  })
})
