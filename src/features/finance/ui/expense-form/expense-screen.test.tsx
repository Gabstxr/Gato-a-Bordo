import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { ExpenseScreen } from './expense-screen'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ME = fakeSession().user.id
const BETO = '00000000-0000-4000-8000-00000000000b'
const CAIO = '00000000-0000-4000-8000-00000000000c'
const COUPLE = '22222222-2222-4222-8222-222222222222'
const LIST_PATH = `/viagens/${TRIP_ID}/financeiro`

const TRIP = { id: TRIP_ID, currency: 'BRL', startDate: '2020-01-01', endDate: '2099-12-31' }

function member(userId: string, role: string, name: string, householdId: string | null) {
  return {
    user_id: userId,
    role,
    joined_at: '2026-11-01T00:00:00Z',
    household_id: householdId,
    profiles: { display_name: name },
  }
}

function financeRoutes(myRole: 'owner' | 'viewer', expenses: unknown[] = []): FakeRoute[] {
  return [
    {
      method: 'GET',
      path: '/rest/v1/trip_members',
      respond: {
        status: 200,
        body: [
          member(ME, myRole, 'Ana', COUPLE),
          member(BETO, 'viewer', 'Beto', COUPLE),
          member(CAIO, 'editor', 'Caio', null),
        ],
      },
    },
    {
      method: 'GET',
      path: '/rest/v1/trip_households',
      respond: { status: 200, body: [{ id: COUPLE, name: 'Ana e Beto', kind: 'couple' }] },
    },
    { method: 'GET', path: '/rest/v1/expenses', respond: { status: 200, body: expenses } },
    { method: 'GET', path: '/rest/v1/settlements', respond: { status: 200, body: [] } },
  ]
}

const SAVED_BY_SHARE = {
  id: 'e1',
  paid_by: CAIO,
  paid_by_household_id: null,
  amount_cents: 40000,
  description: 'Hospedagem',
  category: 'hospedagem',
  spent_on: '2026-11-10',
  split_mode: 'by_share',
  created_at: '2026-11-10T20:00:00Z',
  updated_at: '2026-11-10T20:00:00Z',
  created_by: CAIO,
  updated_by: null,
  expense_splits: [
    { user_id: ME, amount_cents: 20000, shares: 2 },
    { user_id: CAIO, amount_cents: 20000, shares: 2 },
  ],
}

function renderScreen(
  routes: readonly FakeRoute[],
  options: { expenseId?: string; path?: string } = {},
) {
  const fetch = fakeFetch(routes)
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId/financeiro/nova',
        element: <ExpenseScreen trip={TRIP} isExample={false} />,
      },
      {
        path: 'viagens/:tripId/financeiro/despesas/:expenseId',
        element: <ExpenseScreen trip={TRIP} isExample={false} expenseId={options.expenseId} />,
      },
      { path: 'viagens/:tripId/financeiro', element: <p>Lista do financeiro</p> },
    ],
    { initialEntries: [options.path ?? `${LIST_PATH}/nova`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { fetch, router }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

/** Corpo de cada chamada à RPC, na ordem. */
function rpcBodies(fetch: ReturnType<typeof fakeFetch>, name: string): unknown[] {
  return fetch.mock.calls
    .filter(([input]) =>
      new URL(input instanceof Request ? input.url : String(input)).pathname.endsWith(
        `/rpc/${name}`,
      ),
    )
    .map(([, init]) => (typeof init?.body === 'string' ? JSON.parse(init.body) : undefined))
}

function rpcBody(fetch: ReturnType<typeof fakeFetch>, name: string): unknown {
  const call = fetch.mock.calls.find(([input]) =>
    new URL(input instanceof Request ? input.url : String(input)).pathname.endsWith(`/rpc/${name}`),
  )
  const body = call?.[1]?.body
  return typeof body === 'string' ? JSON.parse(body) : undefined
}

async function fillBasics(user: ReturnType<typeof userEvent.setup>, amount = '300,00') {
  await user.type(await screen.findByLabelText('Descrição'), 'Jantar')
  await user.type(screen.getByLabelText(/^Valor/), amount)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ExpenseScreen: nova despesa', () => {
  it('prévia: R$ 300 entre casal (Ana, Beto) e Caio dá R$ 100 para cada um', async () => {
    const user = userEvent.setup()
    renderScreen(financeRoutes('owner'))
    await fillBasics(user)

    const list = screen.getByRole('list')
    await waitFor(() => {
      expect(within(list).getAllByText(/R\$\s100,00/)).toHaveLength(3)
    })
    expect(screen.getByText('Dividido entre 3 pessoas.')).toBeInTheDocument()
    // O atalho do casal marca os dois membros.
    expect(screen.getByRole('checkbox', { name: /Casal Ana e Beto/ })).toBeChecked()
  })

  it('atalho do casal desmarca os dois membros e a prévia recalcula', async () => {
    const user = userEvent.setup()
    renderScreen(financeRoutes('owner'))
    await fillBasics(user)

    await user.click(screen.getByRole('checkbox', { name: /Casal Ana e Beto/ }))
    expect(screen.getByRole('checkbox', { name: 'Ana (você)' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Beto' })).not.toBeChecked()
    await waitFor(() => {
      expect(screen.getByText('Dividido entre 1 pessoa.')).toBeInTheDocument()
    })
    expect(within(screen.getByRole('list')).getByText(/R\$\s300,00/)).toBeInTheDocument()
  })

  it('por valor: mostra quanto falta e quanto sobra em tempo real', async () => {
    const user = userEvent.setup()
    renderScreen(financeRoutes('owner'))
    await fillBasics(user)
    await user.click(screen.getByRole('radio', { name: /Por valor/ }))

    await user.type(screen.getByLabelText('Valor de Ana'), '100,00')
    expect(await screen.findByText(/^Falta R\$\s200,00 para fechar o total/)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Valor de Beto'), '250,00')
    expect(await screen.findByText(/^Sobra R\$\s50,00/)).toBeInTheDocument()
  })

  it('envia o p_splits exato à RPC create_expense e volta para o financeiro', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen([
      ...financeRoutes('owner'),
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: { status: 200, body: 'e9' } },
    ])
    await fillBasics(user)
    await user.selectOptions(screen.getByLabelText('Categoria'), 'alimentacao')
    await user.selectOptions(screen.getByLabelText('Quem pagou'), `person:${CAIO}`)
    const date = screen.getByLabelText('Data')
    await user.clear(date)
    await user.type(date, '2026-11-10')
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(calledRoutes(fetch)).toContain('POST /rest/v1/rpc/create_expense')
    expect(rpcBody(fetch, 'create_expense')).toEqual({
      p_expense_id: expect.stringMatching(UUID_RE),
      p_trip_id: TRIP_ID,
      p_paid_by: CAIO,
      p_amount_cents: 30000,
      p_description: 'Jantar',
      p_category: 'alimentacao',
      p_spent_on: '2026-11-10',
      p_split_mode: 'equal',
      p_splits: [
        { user_id: ME, amount_cents: 10000 },
        { user_id: BETO, amount_cents: 10000 },
        { user_id: CAIO, amount_cents: 10000 },
      ],
      p_extra_people: 0,
    })
    // replace: o formulário não fica no histórico
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('pessoas fora do app: entram na prévia e vão em p_extra_people; a parte delas não é enviada', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen([
      ...financeRoutes('owner'),
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: { status: 200, body: 'e9' } },
    ])
    await fillBasics(user)
    const extra = screen.getByLabelText('Pessoas fora do app')
    await user.clear(extra)
    await user.type(extra, '1')
    await waitFor(() => {
      expect(
        screen.getByText(
          /^Dividido entre 3 pessoas e 1 fora do app\. A parte de fora \(R\$\s75,00\) fica com quem pagou\.$/,
        ),
      ).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    const body = rpcBody(fetch, 'create_expense')
    expect(body).toMatchObject({ p_amount_cents: 30000, p_split_mode: 'equal', p_extra_people: 1 })
    expect(body).toHaveProperty('p_splits', [
      expect.objectContaining({ amount_cents: 7500 }),
      expect.objectContaining({ amount_cents: 7500 }),
      expect.objectContaining({ amount_cents: 7500 }),
    ])
  })

  it('pessoas fora do app: número inválido mostra o erro no campo e não chama a RPC', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(financeRoutes('owner'))
    await fillBasics(user)
    const extra = screen.getByLabelText('Pessoas fora do app')
    await user.clear(extra)
    await user.type(extra, '51')
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))

    await waitFor(() => {
      expect(extra).toHaveAttribute('aria-invalid', 'true')
    })
    expect(extra).toHaveAccessibleDescription(/Use um número inteiro de 0 a 50\./)
    expect(calledRoutes(fetch)).not.toContain('POST /rest/v1/rpc/create_expense')
  })

  it('mostra erros dos campos e não chama a RPC com o formulário vazio', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(financeRoutes('owner'))
    await user.click(await screen.findByRole('button', { name: 'Registrar despesa' }))

    expect(await screen.findByText('Descreva a despesa.')).toBeInTheDocument()
    expect(screen.getByText('Digite o valor da despesa.')).toBeInTheDocument()
    expect(screen.getByLabelText('Descrição')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Descrição')).toHaveFocus()
    expect(calledRoutes(fetch).some((route) => route.includes('create_expense'))).toBe(false)
  })

  it('erro do servidor aparece no formulário, que continua preenchido', async () => {
    const user = userEvent.setup()
    renderScreen([
      ...financeRoutes('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_expense',
        respond: { status: 400, body: { message: 'invalid_spent_on', code: '22023' } },
      },
    ])
    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/até 1 ano antes ou depois/)
    expect(screen.getByLabelText('Descrição')).toHaveValue('Jantar')
    expect(screen.getByRole('button', { name: 'Registrar despesa' })).toBeEnabled()
  })

  it('reenvio depois de falha de rede manda o mesmo p_expense_id (não duplica)', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...financeRoutes('owner'),
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: 'network-error' },
    ])
    await fillBasics(user)
    const submit = screen.getByRole('button', { name: 'Registrar despesa' })
    await user.click(submit)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(submit).toBeEnabled())
    await user.click(submit)

    await waitFor(() => expect(rpcBodies(fetch, 'create_expense')).toHaveLength(2))
    const [first, second] = rpcBodies(fetch, 'create_expense') as { p_expense_id: string }[]
    expect(first?.p_expense_id).toMatch(UUID_RE)
    expect(second?.p_expense_id).toBe(first?.p_expense_id)
  })

  it('expense_already_saved explica que a despesa já foi salva', async () => {
    const user = userEvent.setup()
    renderScreen([
      ...financeRoutes('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_expense',
        respond: { status: 400, body: { message: 'expense_already_saved', code: 'P0001' } },
      },
    ])
    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/já foi salva antes/)
  })

  it('leitor vê a explicação de permissão, sem formulário', async () => {
    renderScreen(financeRoutes('viewer'))

    expect(
      await screen.findByRole('heading', { name: 'Só dono e editores registram despesas' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Descrição')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar ao financeiro' })).toHaveAttribute(
      'href',
      LIST_PATH,
    )
  })

  it('erro ao carregar oferece tentar de novo', async () => {
    renderScreen([
      {
        method: 'GET',
        path: '/rest/v1/trip_members',
        respond: { status: 500, body: { message: 'falha' } },
      },
      ...financeRoutes('owner'),
    ])
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})

describe('ExpenseScreen: conta conjunta', () => {
  const editPath = `${LIST_PATH}/despesas/e1`

  it('oferece "<núcleo> (conta conjunta)" em um grupo próprio, depois das pessoas', async () => {
    renderScreen(financeRoutes('owner'))
    const select = await screen.findByLabelText('Quem pagou')
    expect(within(select).getByRole('group', { name: 'Pessoas' })).toBeInTheDocument()
    const joint = within(select).getByRole('group', { name: 'Contas conjuntas' })
    expect(within(joint).getByRole('option', { name: 'Ana e Beto (conta conjunta)' })).toBeVisible()
  })

  it('escolher a conta conjunta: paid_by = usuário atual, núcleo enviado e nota na prévia', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...financeRoutes('owner'),
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: { status: 200, body: 'e9' } },
    ])
    await fillBasics(user, '200,00')
    await user.selectOptions(screen.getByLabelText('Quem pagou'), `household:${COUPLE}`)
    // Só o casal divide: sem dívida entre eles.
    await user.click(screen.getByRole('checkbox', { name: 'Caio' }))
    expect(
      (
        await screen.findAllByText(
          /Pago pela conta conjunta de Ana e Beto — sem dívida entre vocês/,
        )
      ).length,
    ).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))
    await waitFor(() => {
      expect(rpcBody(fetch, 'create_expense')).toMatchObject({
        p_paid_by: ME,
        p_paid_by_household_id: COUPLE,
        p_amount_cents: 20000,
        p_splits: [
          { user_id: ME, amount_cents: 10000 },
          { user_id: BETO, amount_cents: 10000 },
        ],
      })
    })
  })

  it('com participantes além do núcleo, a nota não diz "sem dívida"', async () => {
    const user = userEvent.setup()
    renderScreen(financeRoutes('owner'))
    await fillBasics(user, '300,00')
    await user.selectOptions(screen.getByLabelText('Quem pagou'), `household:${COUPLE}`)
    expect(
      (await screen.findAllByText(/Pago pela conta conjunta de Ana e Beto:/)).length,
    ).toBeGreaterThan(0)
    expect(screen.queryByText(/sem dívida entre vocês/)).not.toBeInTheDocument()
  })

  it('voltar para uma pessoa limpa o núcleo (não envia p_paid_by_household_id)', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...financeRoutes('owner'),
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: { status: 200, body: 'e9' } },
    ])
    await fillBasics(user)
    await user.selectOptions(screen.getByLabelText('Quem pagou'), `household:${COUPLE}`)
    await user.selectOptions(screen.getByLabelText('Quem pagou'), `person:${CAIO}`)
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))
    await waitFor(() => {
      expect(rpcBody(fetch, 'create_expense')).toMatchObject({ p_paid_by: CAIO })
    })
    expect(rpcBody(fetch, 'create_expense')).not.toHaveProperty('p_paid_by_household_id')
  })

  it('edição preenche a conta conjunta e reenvia o núcleo', async () => {
    const user = userEvent.setup()
    const saved = {
      ...SAVED_BY_SHARE,
      paid_by: BETO,
      paid_by_household_id: COUPLE,
      split_mode: 'equal',
      amount_cents: 20000,
      expense_splits: [
        { user_id: ME, amount_cents: 10000, shares: null },
        { user_id: BETO, amount_cents: 10000, shares: null },
      ],
    }
    const { fetch } = renderScreen(
      [
        ...financeRoutes('owner', [saved]),
        {
          method: 'POST',
          path: '/rest/v1/rpc/update_expense',
          respond: { status: 200, body: 'e1' },
        },
      ],
      { expenseId: 'e1', path: editPath },
    )
    const select = await screen.findByLabelText('Quem pagou')
    expect(select).toHaveValue(`household:${COUPLE}`)
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => {
      expect(rpcBody(fetch, 'update_expense')).toMatchObject({
        p_paid_by: BETO,
        p_paid_by_household_id: COUPLE,
      })
    })
  })

  it('paid_by_not_in_household tem mensagem em pt-BR', async () => {
    const user = userEvent.setup()
    renderScreen([
      ...financeRoutes('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_expense',
        respond: { status: 400, body: { message: 'paid_by_not_in_household', code: 'P0001' } },
      },
    ])
    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /precisa ser do casal\/família da conta conjunta/,
    )
  })
})

describe('ExpenseScreen: viagem de uma pessoa só', () => {
  const soloRoutes: FakeRoute[] = [
    {
      method: 'GET',
      path: '/rest/v1/trip_members',
      respond: { status: 200, body: [member(ME, 'owner', 'Ana', null)] },
    },
    { method: 'GET', path: '/rest/v1/trip_households', respond: { status: 200, body: [] } },
    { method: 'GET', path: '/rest/v1/expenses', respond: { status: 200, body: [] } },
    { method: 'GET', path: '/rest/v1/settlements', respond: { status: 200, body: [] } },
  ]

  it('esconde quem pagou, participantes e modo; mostra o convite com link para Pessoas', async () => {
    renderScreen(soloRoutes)
    await screen.findByLabelText('Descrição')
    expect(screen.queryByLabelText('Quem pagou')).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByText(/Convide quem vai com você para dividir as despesas/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ir para Pessoas' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/pessoas`,
    )
  })

  it('grava a despesa toda sua: paid_by = você e split igual só com você', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...soloRoutes,
      { method: 'POST', path: '/rest/v1/rpc/create_expense', respond: { status: 200, body: 'e9' } },
    ])
    await fillBasics(user, '50,00')
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))
    await waitFor(() => {
      expect(rpcBody(fetch, 'create_expense')).toMatchObject({
        p_paid_by: ME,
        p_split_mode: 'equal',
        p_splits: [{ user_id: ME, amount_cents: 5000 }],
      })
    })
  })
})

describe('ExpenseScreen: editar despesa', () => {
  const editPath = `${LIST_PATH}/despesas/e1`

  it('preenche modo, participantes e cotas a partir da despesa gravada', async () => {
    renderScreen(financeRoutes('owner', [SAVED_BY_SHARE]), { expenseId: 'e1', path: editPath })

    expect(await screen.findByLabelText('Descrição')).toHaveValue('Hospedagem')
    expect(screen.getByLabelText(/^Valor/)).toHaveValue('400,00')
    expect(screen.getByRole('radio', { name: /Por cotas/ })).toBeChecked()
    expect(screen.getByLabelText('Quem pagou')).toHaveValue(`person:${CAIO}`)
    expect(screen.getByLabelText('Data')).toHaveValue('2026-11-10')
    expect(screen.getByRole('checkbox', { name: 'Ana (você)' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Beto' })).not.toBeChecked()
    expect(screen.getByLabelText('Cotas de Ana')).toHaveValue('2')
    expect(screen.getByLabelText('Cotas de Caio')).toHaveValue('2')
    expect(screen.queryByLabelText('Cotas de Beto')).not.toBeInTheDocument()
  })

  it('salva as alterações com update_expense mantendo as cotas', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...financeRoutes('owner', [SAVED_BY_SHARE]),
        {
          method: 'POST',
          path: '/rest/v1/rpc/update_expense',
          respond: { status: 200, body: 'e1' },
        },
      ],
      { expenseId: 'e1', path: editPath },
    )
    const shares = await screen.findByLabelText('Cotas de Ana')
    await user.clear(shares)
    await user.type(shares, '3')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(rpcBody(fetch, 'update_expense')).toMatchObject({
      p_expense_id: 'e1',
      p_split_mode: 'by_share',
      p_amount_cents: 40000,
      p_splits: [
        { user_id: ME, amount_cents: 24000, shares: 3 },
        { user_id: CAIO, amount_cents: 16000, shares: 2 },
      ],
    })
  })

  it('by_amount com parte zero: reabrir e salvar sem mudanças envia o mesmo p_splits', async () => {
    const user = userEvent.setup()
    const saved = {
      ...SAVED_BY_SHARE,
      amount_cents: 10000,
      split_mode: 'by_amount',
      expense_splits: [
        { user_id: ME, amount_cents: 0, shares: null },
        { user_id: BETO, amount_cents: 3333, shares: null },
        { user_id: CAIO, amount_cents: 6667, shares: null },
      ],
    }
    const { fetch } = renderScreen(
      [
        ...financeRoutes('owner', [saved]),
        {
          method: 'POST',
          path: '/rest/v1/rpc/update_expense',
          respond: { status: 200, body: 'e1' },
        },
      ],
      { expenseId: 'e1', path: editPath },
    )
    expect(await screen.findByRole('checkbox', { name: 'Ana (você)' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(rpcBody(fetch, 'update_expense')).toBeDefined()
    })
    expect(rpcBody(fetch, 'update_expense')).toMatchObject({
      p_split_mode: 'by_amount',
      p_amount_cents: 10000,
      p_splits: [
        { user_id: ME, amount_cents: 0 },
        { user_id: BETO, amount_cents: 3333 },
        { user_id: CAIO, amount_cents: 6667 },
      ],
    })
  })

  it('equal 10000 entre 3: reabrir e salvar sem mudanças reproduz 3334/3333/3333', async () => {
    const user = userEvent.setup()
    const saved = {
      ...SAVED_BY_SHARE,
      amount_cents: 10000,
      split_mode: 'equal',
      expense_splits: [
        { user_id: ME, amount_cents: 3334, shares: null },
        { user_id: BETO, amount_cents: 3333, shares: null },
        { user_id: CAIO, amount_cents: 3333, shares: null },
      ],
    }
    const { fetch } = renderScreen(
      [
        ...financeRoutes('owner', [saved]),
        {
          method: 'POST',
          path: '/rest/v1/rpc/update_expense',
          respond: { status: 200, body: 'e1' },
        },
      ],
      { expenseId: 'e1', path: editPath },
    )
    expect(await screen.findByRole('checkbox', { name: 'Beto' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(rpcBody(fetch, 'update_expense')).toBeDefined()
    })
    expect(rpcBody(fetch, 'update_expense')).toMatchObject({
      p_split_mode: 'equal',
      p_splits: [
        { user_id: ME, amount_cents: 3334 },
        { user_id: BETO, amount_cents: 3333 },
        { user_id: CAIO, amount_cents: 3333 },
      ],
    })
  })

  it('despesa inexistente mostra "Despesa não encontrada" com link de volta', async () => {
    renderScreen(financeRoutes('owner', []), {
      expenseId: 'zzz',
      path: `${LIST_PATH}/despesas/zzz`,
    })

    expect(await screen.findByRole('heading', { name: 'Despesa não encontrada' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Voltar ao financeiro' })).toHaveAttribute(
      'href',
      LIST_PATH,
    )
  })

  it('apagar pede confirmação, chama o DELETE e volta à lista', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...financeRoutes('owner', [SAVED_BY_SHARE]),
        {
          method: 'DELETE',
          path: '/rest/v1/expenses',
          respond: { status: 200, body: [{ id: 'e1' }] },
        },
      ],
      { expenseId: 'e1', path: editPath },
    )
    await user.click(await screen.findByRole('button', { name: 'Apagar despesa' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Apagar esta despesa?')).toBeInTheDocument()
    // Nada é apagado antes de confirmar.
    expect(calledRoutes(fetch).some((route) => route.startsWith('DELETE'))).toBe(false)

    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(calledRoutes(fetch)).toContain('DELETE /rest/v1/expenses')
  })

  it('falha ao apagar mostra o erro dentro do diálogo e mantém a página', async () => {
    const user = userEvent.setup()
    const { router } = renderScreen(
      [
        ...financeRoutes('owner', [SAVED_BY_SHARE]),
        { method: 'DELETE', path: '/rest/v1/expenses', respond: { status: 200, body: [] } },
      ],
      { expenseId: 'e1', path: editPath },
    )
    await user.click(await screen.findByRole('button', { name: 'Apagar despesa' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/sumiu/)
    expect(router.state.location.pathname).toBe(editPath)
  })
})
