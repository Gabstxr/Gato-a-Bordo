import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildExpenseSplitsPayload, MAX_CENTS } from '@/features/finance'
import { testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { EXPENSE_CATEGORY_LABELS } from './category-labels'
import {
  confirmSettlement,
  createExpense,
  createHousehold,
  createSettlements,
  deleteExpense,
  deleteHousehold,
  deleteSettlement,
  EXPENSE_CATEGORIES,
  fetchFinanceSnapshot,
  householdLabel,
  renameHousehold,
  setMemberHousehold,
  updateExpense,
  type ExpenseInput,
} from './finance-api'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ANA = '00000000-0000-4000-8000-00000000000a'
const BIA = '00000000-0000-4000-8000-00000000000b'
const CAIO = '00000000-0000-4000-8000-00000000000c'
const HOUSEHOLD_ID = '22222222-2222-4222-8222-222222222222'
const EXPENSE_ID = '33333333-3333-4333-8333-333333333333'
const SETTLEMENT_ID = '44444444-4444-4444-8444-444444444444'
const PENDING_ID = '55555555-5555-4555-8555-555555555555'
const NEW_EXPENSE_ID = '66666666-6666-4666-8666-666666666666'

const PATHS = {
  members: '/rest/v1/trip_members',
  households: '/rest/v1/trip_households',
  expenses: '/rest/v1/expenses',
  settlements: '/rest/v1/settlements',
  createExpense: '/rest/v1/rpc/create_expense',
  updateExpense: '/rest/v1/rpc/update_expense',
}

type FetchMock = ReturnType<typeof fakeFetch>

function urlOf(input: RequestInfo | URL | undefined): URL {
  return new URL(input instanceof Request ? input.url : String(input))
}

function requestUrl(fetch: FetchMock, index = 0): URL {
  return urlOf(fetch.mock.calls[index]?.[0])
}

function requestBody(fetch: FetchMock, index = 0): unknown {
  return JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
}

function callTo(fetch: FetchMock, path: string): URL {
  const call = fetch.mock.calls.find(([input]) => urlOf(input).pathname.includes(path))
  if (!call) throw new Error(`sem chamada para ${path}`)
  return urlOf(call[0])
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const DINNER = {
  id: EXPENSE_ID,
  paid_by: CAIO,
  paid_by_household_id: null,
  amount_cents: 30000,
  description: 'Jantar',
  category: 'alimentacao',
  spent_on: '2026-11-10',
  split_mode: 'by_share',
  created_at: '2026-11-10T20:00:00Z',
  updated_at: '2026-11-10T20:00:00Z',
  created_by: CAIO,
  updated_by: null,
  expense_splits: [
    { user_id: ANA, amount_cents: 10000, shares: 1 },
    { user_id: BIA, amount_cents: 10000, shares: 1 },
    { user_id: CAIO, amount_cents: 10000, shares: 1 },
  ],
}

const COFFEE = {
  id: 'e2',
  paid_by: ANA,
  paid_by_household_id: HOUSEHOLD_ID,
  amount_cents: 500,
  description: 'Café',
  category: 'categoria-antiga',
  spent_on: '2026-11-09',
  split_mode: 'equal',
  created_at: '2026-11-09T08:00:00Z',
  updated_at: '2026-11-09T08:00:00Z',
  created_by: null,
  updated_by: null,
  expense_splits: [
    { user_id: ANA, amount_cents: 250, shares: null },
    { user_id: CAIO, amount_cents: 250, shares: null },
  ],
}

function snapshotRoutes(
  expenses: { status: number; body: unknown } = { status: 200, body: [DINNER, COFFEE] },
) {
  return [
    {
      method: 'GET',
      path: PATHS.members,
      respond: {
        status: 200,
        body: [
          {
            user_id: CAIO,
            role: 'viewer',
            joined_at: '2026-11-03T00:00:00Z',
            household_id: null,
            profiles: { display_name: ' Caio ' },
          },
          {
            user_id: BIA,
            role: 'editor',
            joined_at: '2026-11-02T00:00:00Z',
            household_id: HOUSEHOLD_ID,
            profiles: null,
          },
          {
            user_id: ANA,
            role: 'owner',
            joined_at: '2026-11-01T00:00:00Z',
            household_id: HOUSEHOLD_ID,
            profiles: { display_name: 'Ana' },
          },
        ],
      },
    },
    {
      method: 'GET',
      path: PATHS.households,
      respond: { status: 200, body: [{ id: HOUSEHOLD_ID, name: 'Casal', kind: 'couple' }] },
    },
    { method: 'GET', path: PATHS.expenses, respond: expenses },
    {
      method: 'GET',
      path: PATHS.settlements,
      respond: {
        status: 200,
        body: [
          {
            id: SETTLEMENT_ID,
            from_user_id: CAIO,
            to_user_id: ANA,
            amount_cents: 700,
            paid_at: '2026-11-11',
            note: 'Pix',
            created_by: CAIO,
            created_at: '2026-11-11T10:00:00Z',
            confirmed_at: '2026-11-11T12:00:00Z',
          },
          {
            id: PENDING_ID,
            from_user_id: ANA,
            to_user_id: CAIO,
            amount_cents: 300,
            paid_at: '2026-11-12',
            note: null,
            created_by: ANA,
            created_at: '2026-11-12T10:00:00Z',
            confirmed_at: null,
          },
        ],
      },
    },
  ] satisfies FakeRoute[]
}

describe('fetchFinanceSnapshot', () => {
  it('pede count exato e falha com "dados incompletos" se a lista foi cortada', async () => {
    const routes = snapshotRoutes().map((route) =>
      route.path === PATHS.expenses
        ? {
            ...route,
            respond: {
              status: 200,
              body: [DINNER],
              headers: { 'content-range': '0-0/1500' },
            },
          }
        : route,
    )
    const fetch = fakeFetch(routes)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(fetchFinanceSnapshot(testClient(fetch), TRIP_ID)).rejects.toThrow(/incompletos/)
    const call = fetch.mock.calls.find(([input]) => urlOf(input).pathname.includes(PATHS.expenses))
    expect(String(new Headers(call?.[1]?.headers).get('prefer'))).toContain('count=exact')
  })

  it('aceita quando o count total bate com as linhas recebidas', async () => {
    const routes = snapshotRoutes().map((route) =>
      route.path === PATHS.settlements
        ? { ...route, respond: { ...route.respond, headers: { 'content-range': '0-0/1' } } }
        : route,
    )
    await expect(
      fetchFinanceSnapshot(testClient(fakeFetch(routes)), TRIP_ID),
    ).resolves.toBeDefined()
  })

  it('pede despesas com partes num único select com embed, ordenado, filtrando a viagem', async () => {
    const fetch = fakeFetch(snapshotRoutes())
    await fetchFinanceSnapshot(testClient(fetch), TRIP_ID)

    expect(calledRoutes(fetch).sort()).toEqual(
      [
        `GET ${PATHS.expenses}`,
        `GET ${PATHS.households}`,
        `GET ${PATHS.members}`,
        `GET ${PATHS.settlements}`,
      ].sort(),
    )
    const expenses = callTo(fetch, PATHS.expenses)
    expect(expenses.searchParams.get('select')).toBe(
      'id,paid_by,paid_by_household_id,amount_cents,description,category,spent_on,split_mode,extra_people,created_at,updated_at,created_by,updated_by,expense_splits(user_id,amount_cents,shares)',
    )
    expect(expenses.searchParams.get('order')).toBe('spent_on.desc,created_at.desc')
    expect(expenses.searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)

    const settlements = callTo(fetch, PATHS.settlements)
    expect(settlements.searchParams.get('select')).toBe(
      'id,from_user_id,to_user_id,amount_cents,paid_at,note,created_by,created_at,confirmed_at',
    )
    expect(settlements.searchParams.get('order')).toMatch(/^paid_at\.desc/)
    expect(callTo(fetch, PATHS.members).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
    expect(callTo(fetch, PATHS.households).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
  })

  it('mapeia membros (dono primeiro, nome de reserva), núcleos, despesas e acertos', async () => {
    const snapshot = await fetchFinanceSnapshot(testClient(fakeFetch(snapshotRoutes())), TRIP_ID)

    expect(snapshot.members).toEqual([
      {
        userId: ANA,
        role: 'owner',
        displayName: 'Ana',
        householdId: HOUSEHOLD_ID,
        joinedAt: '2026-11-01T00:00:00Z',
      },
      {
        userId: BIA,
        role: 'editor',
        displayName: 'Pessoa sem nome',
        householdId: HOUSEHOLD_ID,
        joinedAt: '2026-11-02T00:00:00Z',
      },
      {
        userId: CAIO,
        role: 'viewer',
        displayName: 'Caio',
        householdId: null,
        joinedAt: '2026-11-03T00:00:00Z',
      },
    ])
    expect(snapshot.households).toEqual([
      { id: HOUSEHOLD_ID, name: 'Casal', customName: 'Casal', kind: 'couple' },
    ])
    expect(snapshot.expenses[0]).toEqual({
      id: EXPENSE_ID,
      paidBy: CAIO,
      paidByHouseholdId: null,
      amountCents: 30000,
      shares: [
        { userId: ANA, amountCents: 10000 },
        { userId: BIA, amountCents: 10000 },
        { userId: CAIO, amountCents: 10000 },
      ],
      description: 'Jantar',
      category: 'alimentacao',
      spentOn: '2026-11-10',
      splitMode: 'by_share',
      sharesPerUser: { [ANA]: 1, [BIA]: 1, [CAIO]: 1 },
      createdAt: '2026-11-10T20:00:00Z',
      updatedAt: '2026-11-10T20:00:00Z',
      createdBy: CAIO,
      updatedBy: null,
    })
    // categoria fora da lista cai em "outros"; fora de by_share não há cotas
    expect(snapshot.expenses[1]).toMatchObject({
      category: 'outros',
      sharesPerUser: null,
      paidBy: ANA,
      paidByHouseholdId: HOUSEHOLD_ID,
    })
    expect(snapshot.settlements).toEqual([
      {
        id: SETTLEMENT_ID,
        fromUserId: CAIO,
        toUserId: ANA,
        amountCents: 700,
        paidAt: '2026-11-11',
        note: 'Pix',
        createdBy: CAIO,
        createdAt: '2026-11-11T10:00:00Z',
        pending: false,
        confirmedAt: '2026-11-11T12:00:00Z',
      },
      {
        id: PENDING_ID,
        fromUserId: ANA,
        toUserId: CAIO,
        amountCents: 300,
        paidAt: '2026-11-12',
        note: null,
        createdBy: ANA,
        createdAt: '2026-11-12T10:00:00Z',
        pending: true,
        confirmedAt: null,
      },
    ])
  })

  it('falha em qualquer das consultas lança', async () => {
    const fetch = fakeFetch(snapshotRoutes({ status: 500, body: { message: 'x' } }))
    await expect(fetchFinanceSnapshot(testClient(fetch), TRIP_ID)).rejects.toThrow()
  })
})

describe('categorias', () => {
  it('toda categoria tem rótulo em pt-BR', () => {
    expect(EXPENSE_CATEGORIES).toHaveLength(6)
    for (const category of EXPENSE_CATEGORIES) {
      expect(EXPENSE_CATEGORY_LABELS[category].length).toBeGreaterThan(0)
    }
    expect(EXPENSE_CATEGORY_LABELS.alimentacao).toBe('Alimentação')
  })
})

describe('createExpense / updateExpense', () => {
  function buildInput(): ExpenseInput {
    const payload = buildExpenseSplitsPayload(
      {
        id: 'novo',
        paidBy: CAIO,
        amountCents: 30000,
        splitMode: 'by_share',
        participants: [
          { kind: 'person', userId: ANA, shares: 1 },
          { kind: 'person', userId: BIA, shares: 1 },
          { kind: 'person', userId: CAIO, shares: 1 },
        ],
      },
      { members: [ANA, BIA, CAIO], households: new Map() },
    )
    if (!payload.ok) throw new Error('payload inválido no teste')
    return {
      paidBy: CAIO,
      paidByHouseholdId: null,
      amountCents: 30000,
      description: 'Jantar',
      category: 'alimentacao',
      spentOn: '2026-11-10',
      splitMode: 'by_share',
      splits: payload.value,
      extraPeople: 0,
    }
  }

  it('create_expense: POST com os parâmetros e o p_splits exato do motor; devolve o id', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PATHS.createExpense, respond: { status: 200, body: EXPENSE_ID } },
    ])

    expect(await createExpense(testClient(fetch), TRIP_ID, NEW_EXPENSE_ID, buildInput())).toEqual({
      ok: true,
      id: EXPENSE_ID,
    })
    expect(calledRoutes(fetch)).toEqual([`POST ${PATHS.createExpense}`])
    expect(requestBody(fetch)).toEqual({
      p_expense_id: NEW_EXPENSE_ID,
      p_trip_id: TRIP_ID,
      p_paid_by: CAIO,
      p_amount_cents: 30000,
      p_description: 'Jantar',
      p_category: 'alimentacao',
      p_spent_on: '2026-11-10',
      p_split_mode: 'by_share',
      p_splits: [
        { user_id: ANA, amount_cents: 10000, shares: 1 },
        { user_id: BIA, amount_cents: 10000, shares: 1 },
        { user_id: CAIO, amount_cents: 10000, shares: 1 },
      ],
      p_extra_people: 0,
    })
  })

  it('create_expense: conta conjunta envia o núcleo em p_paid_by_household_id', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PATHS.createExpense, respond: { status: 200, body: EXPENSE_ID } },
    ])
    await createExpense(testClient(fetch), TRIP_ID, NEW_EXPENSE_ID, {
      ...buildInput(),
      paidBy: ANA,
      paidByHouseholdId: HOUSEHOLD_ID,
    })
    expect(requestBody(fetch)).toMatchObject({
      p_paid_by: ANA,
      p_paid_by_household_id: HOUSEHOLD_ID,
    })
  })

  it('update_expense: pessoa pagando omite o parâmetro (default null da RPC) e conjunta o envia', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PATHS.updateExpense, respond: { status: 200, body: EXPENSE_ID } },
    ])
    await updateExpense(testClient(fetch), EXPENSE_ID, buildInput())
    expect(requestBody(fetch)).not.toHaveProperty('p_paid_by_household_id')
    await updateExpense(testClient(fetch), EXPENSE_ID, {
      ...buildInput(),
      paidBy: ANA,
      paidByHouseholdId: HOUSEHOLD_ID,
    })
    expect(requestBody(fetch, 1)).toHaveProperty('p_paid_by_household_id', HOUSEHOLD_ID)
  })

  it('update_expense: POST com o id da despesa em vez da viagem', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PATHS.updateExpense, respond: { status: 200, body: EXPENSE_ID } },
    ])

    expect(await updateExpense(testClient(fetch), EXPENSE_ID, buildInput())).toEqual({
      ok: true,
      id: EXPENSE_ID,
    })
    const body = requestBody(fetch)
    expect(body).toMatchObject({ p_expense_id: EXPENSE_ID, p_amount_cents: 30000 })
    expect(body).not.toHaveProperty('p_trip_id')
  })

  it('traduz o código do servidor e diferencia rede', async () => {
    const mismatch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.createExpense,
        respond: { status: 400, body: { code: 'P0001', message: 'split_sum_mismatch' } },
      },
    ])
    expect(
      await createExpense(testClient(mismatch), TRIP_ID, NEW_EXPENSE_ID, buildInput()),
    ).toEqual({
      ok: false,
      reason: 'server',
      code: 'split_sum_mismatch',
    })

    const notEditor = fakeFetch([
      {
        method: 'POST',
        path: PATHS.updateExpense,
        respond: { status: 403, body: { code: '42501', message: 'not_trip_editor' } },
      },
    ])
    expect(await updateExpense(testClient(notEditor), EXPENSE_ID, buildInput())).toMatchObject({
      ok: false,
      code: 'not_trip_editor',
    })

    const offline = fakeFetch([
      { method: 'POST', path: PATHS.createExpense, respond: 'network-error' },
    ])
    expect(await createExpense(testClient(offline), TRIP_ID, NEW_EXPENSE_ID, buildInput())).toEqual(
      {
        ok: false,
        reason: 'network',
        code: 'unknown',
      },
    )
  })
})

describe('deleteExpense / deleteSettlement', () => {
  it('deleteExpense: DELETE filtrado por viagem e id, com select(id)', async () => {
    const fetch = fakeFetch([
      {
        method: 'DELETE',
        path: PATHS.expenses,
        respond: { status: 200, body: [{ id: EXPENSE_ID }] },
      },
    ])

    expect(await deleteExpense(testClient(fetch), TRIP_ID, EXPENSE_ID)).toEqual({ ok: true })
    const url = requestUrl(fetch)
    expect(url.searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
    expect(url.searchParams.get('id')).toBe(`eq.${EXPENSE_ID}`)
    expect(url.searchParams.get('select')).toBe('id')
  })

  it('0 linhas afetadas vira not_allowed_or_missing', async () => {
    const fetch = fakeFetch([
      { method: 'DELETE', path: PATHS.expenses, respond: { status: 200, body: [] } },
    ])
    expect(await deleteExpense(testClient(fetch), TRIP_ID, EXPENSE_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'not_allowed_or_missing',
    })
  })

  it('deleteSettlement: DELETE por id; 0 linhas é erro; rede é rede', async () => {
    const done = fakeFetch([
      {
        method: 'DELETE',
        path: PATHS.settlements,
        respond: { status: 200, body: [{ id: SETTLEMENT_ID }] },
      },
    ])
    expect(await deleteSettlement(testClient(done), TRIP_ID, SETTLEMENT_ID)).toEqual({ ok: true })
    expect(requestUrl(done).searchParams.get('id')).toBe(`eq.${SETTLEMENT_ID}`)

    const none = fakeFetch([
      { method: 'DELETE', path: PATHS.settlements, respond: { status: 200, body: [] } },
    ])
    expect(await deleteSettlement(testClient(none), TRIP_ID, SETTLEMENT_ID)).toMatchObject({
      code: 'not_allowed_or_missing',
    })

    const offline = fakeFetch([
      { method: 'DELETE', path: PATHS.settlements, respond: 'network-error' },
    ])
    expect(await deleteSettlement(testClient(offline), TRIP_ID, SETTLEMENT_ID)).toEqual({
      ok: false,
      reason: 'network',
      code: 'unknown',
    })
  })
})

describe('confirmSettlement', () => {
  const RPC = '/rest/v1/rpc/confirm_settlement'

  it('chama a RPC só com o id; resposta sem corpo (204) é sucesso', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: RPC, respond: { status: 204 } }])
    expect(await confirmSettlement(testClient(fetch), SETTLEMENT_ID)).toEqual({ ok: true })
    expect(requestBody(fetch)).toEqual({ p_settlement_id: SETTLEMENT_ID })
  })

  it.each([
    'not_authenticated',
    'settlement_not_found',
    'not_settlement_recipient',
    'settlement_already_confirmed',
  ])('traduz o erro estável %s', async (message) => {
    const fetch = fakeFetch([
      { method: 'POST', path: RPC, respond: { status: 400, body: { message, code: 'P0001' } } },
    ])
    expect(await confirmSettlement(testClient(fetch), SETTLEMENT_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: message,
    })
  })

  it('falha de rede vira network', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: RPC, respond: 'network-error' }])
    expect(await confirmSettlement(testClient(fetch), SETTLEMENT_ID)).toEqual({
      ok: false,
      reason: 'network',
      code: 'unknown',
    })
  })
})

describe('createSettlements', () => {
  const BASE = { fromUserId: CAIO, toUserId: ANA, paidAt: '2026-11-11' }

  it('um valor normal vira uma linha (array) com note nulo quando em branco', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.settlements,
        respond: { status: 201, body: [{ id: SETTLEMENT_ID }] },
      },
    ])

    expect(
      await createSettlements(testClient(fetch), TRIP_ID, {
        ...BASE,
        amountCents: 5000,
        note: '  ',
      }),
    ).toEqual({ ok: true, ids: [SETTLEMENT_ID] })
    expect(requestBody(fetch)).toEqual([
      {
        trip_id: TRIP_ID,
        from_user_id: CAIO,
        to_user_id: ANA,
        amount_cents: 5000,
        paid_at: '2026-11-11',
        note: null,
      },
    ])
  })

  it('valor acima de 10^12 é fatiado em várias linhas num único insert', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.settlements,
        respond: { status: 201, body: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
      },
    ])

    const result = await createSettlements(testClient(fetch), TRIP_ID, {
      ...BASE,
      amountCents: 2 * MAX_CENTS + 500,
      note: ' Pix ',
    })
    expect(result).toEqual({ ok: true, ids: ['a', 'b', 'c'] })
    expect(calledRoutes(fetch)).toEqual([`POST ${PATHS.settlements}`])
    expect(requestBody(fetch)).toMatchObject([
      { amount_cents: MAX_CENTS, note: 'Pix' },
      { amount_cents: MAX_CENTS, note: 'Pix' },
      { amount_cents: 500, note: 'Pix' },
    ])
  })

  it('valor inválido não chama a rede', async () => {
    const fetch = fakeFetch([])
    expect(
      await createSettlements(testClient(fetch), TRIP_ID, { ...BASE, amountCents: 0 }),
    ).toEqual({ ok: false, reason: 'server', code: 'invalid_amount' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('valor que geraria mais de 10 fatias é recusado sem chamar a rede', async () => {
    const fetch = fakeFetch([])
    const tooMuch = 10 * MAX_CENTS + 1
    expect(
      await createSettlements(testClient(fetch), TRIP_ID, { ...BASE, amountCents: tooMuch }),
    ).toEqual({ ok: false, reason: 'server', code: 'invalid_amount' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('RLS 42501 vira recusa genérica', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.settlements,
        respond: {
          status: 403,
          body: { code: '42501', message: 'new row violates row-level security policy' },
        },
      },
    ])
    expect(
      await createSettlements(testClient(fetch), TRIP_ID, { ...BASE, amountCents: 100 }),
    ).toEqual({ ok: false, reason: 'server', code: 'not_allowed' })
  })

  it('invalid_paid_at (trigger) é reconhecido', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.settlements,
        respond: { status: 400, body: { code: '22023', message: 'invalid_paid_at' } },
      },
    ])
    expect(
      await createSettlements(testClient(fetch), TRIP_ID, { ...BASE, amountCents: 100 }),
    ).toMatchObject({ code: 'invalid_paid_at' })
  })
})

describe('núcleos', () => {
  it('createHousehold: POST só com trip_id, name aparado e kind; devolve o id', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.households,
        respond: { status: 201, body: [{ id: HOUSEHOLD_ID }] },
      },
    ])

    expect(
      await createHousehold(testClient(fetch), TRIP_ID, { name: ' Ana e Bia ', kind: 'couple' }),
    ).toEqual({ ok: true, id: HOUSEHOLD_ID })
    expect(requestBody(fetch)).toEqual({ trip_id: TRIP_ID, name: 'Ana e Bia', kind: 'couple' })
  })

  it('createHousehold: nome repetido (23505) vira duplicate_household_name', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: PATHS.households,
        respond: { status: 409, body: { code: '23505', message: 'duplicate key value' } },
      },
    ])
    expect(
      await createHousehold(testClient(fetch), TRIP_ID, { name: 'Casal', kind: 'couple' }),
    ).toEqual({ ok: false, reason: 'server', code: 'duplicate_household_name' })
  })

  it('renameHousehold: PATCH só com name; 0 linhas é erro', async () => {
    const fetch = fakeFetch([
      {
        method: 'PATCH',
        path: PATHS.households,
        respond: { status: 200, body: [{ id: HOUSEHOLD_ID }] },
      },
    ])
    expect(await renameHousehold(testClient(fetch), TRIP_ID, HOUSEHOLD_ID, ' Novo ')).toEqual({
      ok: true,
    })
    expect(requestBody(fetch)).toEqual({ name: 'Novo' })
    expect(requestUrl(fetch).searchParams.get('id')).toBe(`eq.${HOUSEHOLD_ID}`)
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)

    const none = fakeFetch([
      { method: 'PATCH', path: PATHS.households, respond: { status: 200, body: [] } },
    ])
    expect(await renameHousehold(testClient(none), TRIP_ID, HOUSEHOLD_ID, 'x')).toMatchObject({
      code: 'not_allowed_or_missing',
    })
  })

  it('deleteHousehold: DELETE por viagem e id', async () => {
    const fetch = fakeFetch([
      {
        method: 'DELETE',
        path: PATHS.households,
        respond: { status: 200, body: [{ id: HOUSEHOLD_ID }] },
      },
    ])
    expect(await deleteHousehold(testClient(fetch), TRIP_ID, HOUSEHOLD_ID)).toEqual({ ok: true })
    expect(requestUrl(fetch).searchParams.get('id')).toBe(`eq.${HOUSEHOLD_ID}`)
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
  })

  it('setMemberHousehold: PATCH só com household_id (inclusive null)', async () => {
    const fetch = fakeFetch([
      { method: 'PATCH', path: PATHS.members, respond: { status: 200, body: [{ user_id: ANA }] } },
    ])
    expect(await setMemberHousehold(testClient(fetch), TRIP_ID, ANA, HOUSEHOLD_ID)).toEqual({
      ok: true,
    })
    expect(requestBody(fetch)).toEqual({ household_id: HOUSEHOLD_ID })
    expect(requestUrl(fetch).searchParams.get('user_id')).toBe(`eq.${ANA}`)
    expect(requestUrl(fetch).searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)

    const clear = fakeFetch([
      { method: 'PATCH', path: PATHS.members, respond: { status: 200, body: [{ user_id: ANA }] } },
    ])
    await setMemberHousehold(testClient(clear), TRIP_ID, ANA, null)
    expect(requestBody(clear)).toEqual({ household_id: null })
  })

  it('setMemberHousehold: household_full é reconhecido', async () => {
    const fetch = fakeFetch([
      {
        method: 'PATCH',
        path: PATHS.members,
        respond: { status: 400, body: { code: 'P0001', message: 'household_full' } },
      },
    ])
    expect(await setMemberHousehold(testClient(fetch), TRIP_ID, ANA, HOUSEHOLD_ID)).toEqual({
      ok: false,
      reason: 'server',
      code: 'household_full',
    })
  })
})

describe('grupo sem nome', () => {
  const people = [
    { householdId: 'h1', displayName: 'Ana' },
    { householdId: 'h1', displayName: 'Beto' },
    { householdId: 'h2', displayName: 'Caio' },
    { householdId: 'h1', displayName: 'Dora' },
  ]

  it('householdLabel: nome escolhido vence; sem nome, as pessoas do grupo', () => {
    expect(householdLabel({ id: 'h1', customName: 'Os Silva', kind: 'family' }, people)).toBe(
      'Os Silva',
    )
    expect(householdLabel({ id: 'h1', customName: null, kind: 'family' }, people)).toBe(
      'Ana, Beto e Dora',
    )
    expect(householdLabel({ id: 'h2', customName: null, kind: 'couple' }, people)).toBe('Caio')
    expect(householdLabel({ id: 'h3', customName: null, kind: 'couple' }, people)).toBe(
      'Casal sem pessoas',
    )
    expect(householdLabel({ id: 'h3', customName: null, kind: 'family' }, [])).toBe(
      'Família sem pessoas',
    )
  })

  it('createHousehold sem nome envia name null', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PATHS.households, respond: { status: 201, body: [{ id: 'h9' }] } },
    ])
    expect(
      await createHousehold(testClient(fetch), TRIP_ID, { name: '   ', kind: 'couple' }),
    ).toEqual({ ok: true, id: 'h9' })
    expect(requestBody(fetch)).toEqual({ trip_id: TRIP_ID, name: null, kind: 'couple' })
  })

  it('renameHousehold com nome vazio tira o nome', async () => {
    const fetch = fakeFetch([
      { method: 'PATCH', path: PATHS.households, respond: { status: 200, body: [{ id: 'h1' }] } },
    ])
    expect(await renameHousehold(testClient(fetch), TRIP_ID, 'h1', '')).toEqual({ ok: true })
    expect(requestBody(fetch)).toEqual({ name: null })
  })
})
