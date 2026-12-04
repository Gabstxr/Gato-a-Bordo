import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { toDateOnly } from '@/lib/dates'
import { TripFinancePage } from '@/pages/trip-finance-page'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { NOTICE_DURATION_MS } from '@/hooks/use-transient-notice'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ANA = fakeSession().user.id
const BETO = '00000000-0000-4000-8000-0000000000b2'
const CAIO = '00000000-0000-4000-8000-0000000000c3'
const COUPLE = '22222222-2222-4222-8222-222222222222'
const PATH = {
  members: '/rest/v1/trip_members',
  households: '/rest/v1/trip_households',
  expenses: '/rest/v1/expenses',
  settlements: '/rest/v1/settlements',
}

type Role = 'owner' | 'editor' | 'viewer'

const BASE_TRIP: Trip = {
  id: TRIP_ID,
  title: 'Lisboa',
  destination: 'Lisboa',
  startDate: '2026-11-01',
  endDate: '2026-11-20',
  currency: 'BRL',
  budgetCents: null,
}

function member(
  userId: string,
  name: string,
  role: Role,
  joined: string,
  household: string | null,
) {
  return {
    user_id: userId,
    role,
    joined_at: `2026-11-0${joined}T00:00:00Z`,
    household_id: household,
    profiles: { display_name: name },
  }
}

/** Jantar de R$ 300 pago por Caio, dividido em 3: Ana -100, Beto -100, Caio +200. */
const DINNER = {
  id: 'e1',
  paid_by: CAIO,
  paid_by_household_id: null,
  amount_cents: 30000,
  description: 'Jantar',
  category: 'alimentacao',
  spent_on: '2026-11-10',
  split_mode: 'equal',
  created_at: '2026-11-10T20:00:00Z',
  updated_at: '2026-11-10T20:00:00Z',
  created_by: CAIO,
  updated_by: null,
  expense_splits: [ANA, BETO, CAIO].map((user_id) => ({
    user_id,
    amount_cents: 10000,
    shares: null,
  })),
}

function settlementRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    from_user_id: ANA,
    to_user_id: CAIO,
    amount_cents: 2500,
    paid_at: '2026-11-12',
    note: 'Pix',
    created_by: ANA,
    created_at: '2026-11-12T10:00:00Z',
    confirmed_at: '2026-11-12T10:00:00Z',
    ...overrides,
  }
}

type Setup = {
  myRole?: Role
  /** Papel de quem NÃO sou eu: Beto/Caio. */
  expenses?: unknown[]
  settlements?: unknown[]
  withHousehold?: boolean
}

/** Eu sou Ana; Ana e Beto formam o "Casal AB"; Caio está sozinho. */
function routes({
  myRole = 'owner',
  expenses = [DINNER],
  settlements = [],
  withHousehold = true,
}: Setup = {}): FakeRoute[] {
  const household = withHousehold ? COUPLE : null
  return [
    {
      method: 'GET',
      path: PATH.members,
      respond: {
        status: 200,
        body: [
          member(ANA, 'Ana', myRole, '1', household),
          member(BETO, 'Beto', 'editor', '2', household),
          member(CAIO, 'Caio', 'editor', '3', null),
        ],
      },
    },
    {
      method: 'GET',
      path: PATH.households,
      respond: {
        status: 200,
        body: withHousehold ? [{ id: COUPLE, name: 'Casal AB', kind: 'couple' }] : [],
      },
    },
    { method: 'GET', path: PATH.expenses, respond: { status: 200, body: expenses } },
    { method: 'GET', path: PATH.settlements, respond: { status: 200, body: settlements } },
  ]
}

function renderPage(
  fetch: ReturnType<typeof fakeFetch>,
  {
    trip = BASE_TRIP,
    isExample = false,
    auth = 'signed-in',
  }: { trip?: Trip; isExample?: boolean; auth?: 'signed-in' | 'unconfigured' } = {},
) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip, isExample }} />,
        children: [
          { path: 'financeiro', element: <TripFinancePage /> },
          { path: 'financeiro/nova', element: <p>Nova despesa</p> },
          { path: 'financeiro/despesas/:expenseId', element: <p>Editar despesa</p> },
        ],
      },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/financeiro`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth(auth, testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { router }
}

function postedBody(fetch: ReturnType<typeof fakeFetch>, route: string): unknown {
  const index = calledRoutes(fetch).indexOf(route)
  return JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripFinancePage: saldos', () => {
  it('mostra os saldos por pessoa e por casal/família do exemplo do casal', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))

    const people = await screen.findByRole('list', { name: 'Saldos' })
    const ana = within(people).getByText('Ana').closest('li')
    expect(ana).toHaveTextContent('Você')
    expect(ana).toHaveTextContent(/Deve\s*R\$\s*100,00/)
    expect(within(people).getByText('Beto').closest('li')).toHaveTextContent(/Deve\s*R\$\s*100,00/)
    expect(within(people).getByText('Caio').closest('li')).toHaveTextContent(
      /Recebe\s*R\$\s*200,00/,
    )

    await user.click(screen.getByRole('button', { name: 'Por casal e família' }))
    const units = screen.getByRole('list', { name: 'Saldos' })
    const couple = within(units).getByText('Casal AB').closest('li')
    expect(couple).toHaveTextContent(/Deve\s*R\$\s*200,00/)
    expect(couple).toHaveTextContent('Inclui você')
    expect(within(units).getByText('Caio').closest('li')).toHaveTextContent(/Recebe\s*R\$\s*200,00/)
  })

  it('sem núcleo, não oferece a alternância', async () => {
    renderPage(fakeFetch(routes({ withHousehold: false })))
    await screen.findByRole('list', { name: 'Saldos' })
    expect(screen.queryByRole('button', { name: 'Por casal e família' })).not.toBeInTheDocument()
  })

  it('diz "Quite" quando o saldo é zero', async () => {
    renderPage(fakeFetch(routes({ expenses: [], withHousehold: false })))
    const list = await screen.findByRole('list', { name: 'Saldos' })
    expect(within(list).getByText('Ana').closest('li')).toHaveTextContent('Quite')
  })
})

describe('TripFinancePage: registrar pagamento', () => {
  it('registra a sugestão por pessoa com o insert correto', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'POST', path: PATH.settlements, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Você deve .* para Caio/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Valor')).toHaveValue('100,00')
    expect(within(dialog).getByLabelText('Data do pagamento')).toHaveValue(toDateOnly(new Date()))
    await user.type(within(dialog).getByLabelText(/Observação/), 'Pix')
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pagamento' }))

    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain('POST /rest/v1/settlements')
    })
    expect(postedBody(fetch, 'POST /rest/v1/settlements')).toEqual([
      {
        trip_id: TRIP_ID,
        from_user_id: ANA,
        to_user_id: CAIO,
        amount_cents: 10000,
        paid_at: toDateOnly(new Date()),
        note: 'Pix',
      },
    ])
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getAllByText(/Pagamento registrado/).length).toBeGreaterThan(0)
    // Quem paga a outra pessoa fica pendente até o recebedor confirmar.
    expect(screen.getAllByText(/Fica pendente até Caio confirmar/).length).toBeGreaterThan(0)
    // Depois de gravar, a página recarrega os dados.
    await waitFor(() => {
      expect(calledRoutes(fetch).filter((r) => r === 'GET /rest/v1/settlements')).toHaveLength(2)
    })
  })

  it('na visão por núcleo, deixa escolher quem pagou dentro do núcleo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'POST', path: PATH.settlements, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: 'Por casal e família' }))
    const open = await screen.findByRole('button', { name: /Casal AB deve .* para Caio/ })
    await user.click(open)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Valor')).toHaveValue('200,00')
    const from = within(dialog).getByLabelText('Quem pagou')
    expect(
      within(from)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ana (você)', 'Beto'])
    await user.selectOptions(from, BETO)
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pagamento' }))

    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain('POST /rest/v1/settlements')
    })
    expect(postedBody(fetch, 'POST /rest/v1/settlements')).toMatchObject([
      { from_user_id: BETO, to_user_id: CAIO, amount_cents: 20000 },
    ])
  })

  it('valida o valor antes de enviar', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes())
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Você deve .* para Caio/ }))
    const dialog = screen.getByRole('dialog')
    const amount = within(dialog).getByLabelText('Valor')
    await user.clear(amount)
    await user.type(amount, 'abc')
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pagamento' }))

    expect(await within(dialog).findByText(/Digite um valor maior que zero/)).toBeInTheDocument()
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    expect(calledRoutes(fetch)).not.toContain('POST /rest/v1/settlements')
  })

  it('mostra a mensagem do servidor dentro do diálogo e o mantém aberto', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      {
        method: 'POST',
        path: PATH.settlements,
        respond: { status: 400, body: { message: 'invalid_paid_at', code: 'P0001' } },
      },
    ])
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Você deve .* para Caio/ }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pagamento' }))

    expect(await within(dialog).findByText(/data até 1 ano antes ou depois/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('leitor: só registra quando é quem paga, e só como ele mesmo', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes({ myRole: 'viewer' })))

    expect(await screen.findByRole('list', { name: 'Saldos' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Registrar despesa/ })).not.toBeInTheDocument()
    // Sugestões: Ana (eu) -> Caio e Beto -> Caio. Só a minha tem botão.
    const suggestions = screen.getByRole('list', { name: 'Quem deve para quem' })
    expect(within(suggestions).getAllByRole('button')).toHaveLength(1)
    expect(
      within(suggestions).getByRole('button', { name: /Você deve .* para Caio/ }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Registrar outro pagamento' }))
    const from = within(screen.getByRole('dialog')).getByLabelText('Quem pagou')
    expect(
      within(from)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ana (você)'])
  })

  it('leitor na visão por núcleo: só vê o botão do núcleo a que pertence', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes({ myRole: 'viewer' })))

    await user.click(await screen.findByRole('button', { name: 'Por casal e família' }))
    await user.click(await screen.findByRole('button', { name: /Casal AB deve .* para Caio/ }))
    const from = within(screen.getByRole('dialog')).getByLabelText('Quem pagou')
    expect(
      within(from)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Ana (você)'])
  })
})

describe('TripFinancePage: despesas', () => {
  it('editor vê "Registrar despesa" e abre a despesa; mostra categoria, quem pagou e sua parte', async () => {
    renderPage(fakeFetch(routes()))

    expect(await screen.findByRole('link', { name: 'Registrar despesa' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/financeiro/nova`,
    )
    const item = screen.getByRole('link', { name: /Jantar/ })
    expect(item).toHaveAttribute('href', `/viagens/${TRIP_ID}/financeiro/despesas/e1`)
    expect(item).toHaveTextContent('Alimentação')
    expect(item).toHaveTextContent('pago por Caio')
    expect(item).toHaveTextContent(/R\$\s*300,00/)
    expect(item).toHaveTextContent(/sua parte R\$\s*100,00/)
  })

  it('despesa com pessoas fora do app: a linha mostra "+N fora do app" e a parte fica com quem pagou', async () => {
    // R$ 300 pago por Caio entre Ana, Caio e 1 de fora: Ana −100, Caio +100.
    const withOutside = {
      ...DINNER,
      extra_people: 1,
      expense_splits: [ANA, CAIO].map((user_id) => ({
        user_id,
        amount_cents: 10000,
        shares: null,
      })),
    }
    renderPage(fakeFetch(routes({ expenses: [withOutside] })))

    const item = await screen.findByRole('link', { name: /Jantar/ })
    expect(item).toHaveTextContent('Alimentação · +1 fora do app · pago por Caio')
    expect(item).toHaveTextContent(/sua parte R\$\s*100,00/)
  })

  it('leitor vê a despesa sem link', async () => {
    renderPage(fakeFetch(routes({ myRole: 'viewer' })))

    expect(await screen.findByText('Jantar')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Jantar/ })).not.toBeInTheDocument()
  })

  it('vazio: convida o editor a registrar a primeira e explica ao leitor', async () => {
    renderPage(fakeFetch(routes({ expenses: [] })))
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma despesa ainda' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Registrar a primeira despesa' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/financeiro/nova`,
    )
  })

  it('vazio para leitor: sem ação de registrar', async () => {
    renderPage(fakeFetch(routes({ expenses: [], myRole: 'viewer' })))
    expect(
      await screen.findByRole('heading', { name: 'Nenhuma despesa ainda' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/quando o dono ou um editor registrar/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Registrar/ })).not.toBeInTheDocument()
  })
})

describe('TripFinancePage: conta conjunta e seu custo', () => {
  /** R$ 200 pagos pela conta do casal AB, divididos entre Ana e Beto. */
  const JOINT_LUNCH = {
    ...DINNER,
    id: 'e2',
    description: 'Almoço',
    paid_by: ANA,
    paid_by_household_id: COUPLE,
    amount_cents: 20000,
    expense_splits: [ANA, BETO].map((user_id) => ({ user_id, amount_cents: 10000, shares: null })),
  }

  it('rotula "pago por <núcleo> (conta conjunta)" e mostra seu custo na viagem', async () => {
    renderPage(fakeFetch(routes({ expenses: [JOINT_LUNCH, DINNER] })))

    const item = await screen.findByRole('link', { name: /Almoço/ })
    expect(item).toHaveTextContent('pago por Casal AB (conta conjunta)')
    expect(item).toHaveTextContent(/sua parte R\$\s*100,00/)
    expect(screen.getByText(/Seu custo na viagem:/)).toHaveTextContent(/R\$\s*200,00/)
  })

  it('despesa conjunta entre os dois do casal não gera dívida entre eles', async () => {
    renderPage(fakeFetch(routes({ expenses: [JOINT_LUNCH] })))
    await screen.findByRole('heading', { name: 'Saldos' })
    expect(screen.getByText(/Ninguém deve nada/)).toBeInTheDocument()
  })
})

describe('TripFinancePage: viagem de uma pessoa só', () => {
  const SOLO_ROUTES: FakeRoute[] = [
    {
      method: 'GET',
      path: PATH.members,
      respond: { status: 200, body: [member(ANA, 'Ana', 'owner', '1', null)] },
    },
    { method: 'GET', path: PATH.households, respond: { status: 200, body: [] } },
    {
      method: 'GET',
      path: PATH.expenses,
      respond: {
        status: 200,
        body: [
          {
            ...DINNER,
            paid_by: ANA,
            amount_cents: 5000,
            expense_splits: [{ user_id: ANA, amount_cents: 5000, shares: null }],
          },
        ],
      },
    },
    { method: 'GET', path: PATH.settlements, respond: { status: 200, body: [] } },
  ]

  it('esconde saldos, sugestões, pagamentos e grupos; mantém total, orçamento e despesas; convida', async () => {
    renderPage(fakeFetch(SOLO_ROUTES), { trip: { ...BASE_TRIP, budgetCents: 10000 } })

    expect(await screen.findByRole('link', { name: /Jantar/ })).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Orçamento usado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Saldos' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Quem deve para quem' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Casais e famílias' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Pagamentos registrados' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Convide quem vai com você/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para Pessoas' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/pessoas`,
    )
  })
})

describe('TripFinancePage: orçamento', () => {
  it('mostra o usado e o que resta, com barra acessível', async () => {
    renderPage(fakeFetch(routes()), { trip: { ...BASE_TRIP, budgetCents: 120000 } })

    const bar = await screen.findByRole('progressbar', { name: 'Orçamento usado' })
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('Orçamento').parentElement).toHaveTextContent(
      /^Orçamento\s*R\$\s*1\.200,00$/,
    )
    expect(screen.getByText('Restam').parentElement).toHaveTextContent(/^Restam\s*R\$\s*900,00$/)
  })

  it('avisa quanto passou quando estoura', async () => {
    renderPage(fakeFetch(routes()), { trip: { ...BASE_TRIP, budgetCents: 20000 } })

    const bar = await screen.findByRole('progressbar', { name: 'Orçamento usado' })
    expect(bar).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText('Passou do orçamento').parentElement).toHaveTextContent(
      /^Passou do orçamento\s*R\$\s*100,00$/,
    )
    expect(screen.getByText('150%')).toBeInTheDocument()
  })

  it('sem orçamento, não há barra', async () => {
    renderPage(fakeFetch(routes()))
    expect(await screen.findByText(/não tem orçamento definido/)).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
})

describe('TripFinancePage: pagamentos registrados', () => {
  it('confirmado: quem recebeu, sendo leitor, não apaga', async () => {
    const fetch = fakeFetch([
      {
        method: 'GET',
        path: PATH.members,
        respond: {
          status: 200,
          body: [
            member(ANA, 'Ana', 'viewer', '1', null),
            member(BETO, 'Beto', 'owner', '2', null),
            member(CAIO, 'Caio', 'editor', '3', null),
          ],
        },
      },
      { method: 'GET', path: PATH.households, respond: { status: 200, body: [] } },
      { method: 'GET', path: PATH.expenses, respond: { status: 200, body: [] } },
      {
        method: 'GET',
        path: PATH.settlements,
        respond: {
          status: 200,
          body: [
            settlementRow({ from_user_id: CAIO, to_user_id: ANA, created_by: CAIO }),
            settlementRow({ id: 's2', from_user_id: BETO, to_user_id: CAIO, created_by: BETO }),
          ],
        },
      },
      { method: 'DELETE', path: PATH.settlements, respond: { status: 200, body: [{ id: 's1' }] } },
    ])
    renderPage(fetch)

    const list = await screen.findByRole('list', { name: 'Pagamentos registrados' })
    // Confirmado: nem quem recebeu (Caio -> Ana) apaga mais; só owner/editor.
    expect(list).toHaveTextContent(/Você recebeu R\$\s*25,00 de Caio/)
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain('DELETE /rest/v1/settlements')
  })

  it('mostra de, para, valor, data e observação', async () => {
    renderPage(fakeFetch(routes({ settlements: [settlementRow()] })))
    const list = await screen.findByRole('list', { name: 'Pagamentos registrados' })
    expect(list).toHaveTextContent(/Você pagou R\$\s*25,00 para Caio/)
    expect(list).toHaveTextContent('Pix')
    expect(list).toHaveTextContent('quinta-feira, 12 de novembro')
    expect(within(list).getByText('Confirmado')).toBeInTheDocument()
    expect(within(list).queryByText('Pendente')).not.toBeInTheDocument()
    // Apagar é uma lixeira discreta (só ícone), com o nome acessível completo.
    const remove = within(list).getByRole('button', { name: /^Apagar pagamento: / })
    expect(remove).toHaveTextContent('')
  })

  it('mostra o erro do servidor ao apagar sem fechar o diálogo', async () => {
    const user = userEvent.setup()
    renderPage(
      fakeFetch([
        ...routes({ settlements: [settlementRow()] }),
        {
          method: 'DELETE',
          path: PATH.settlements,
          respond: { status: 403, body: { message: 'x', code: '42501' } },
        },
      ]),
    )
    await user.click(await screen.findByRole('button', { name: /Apagar pagamento/ }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Apagar pagamento' }))
    expect(await within(dialog).findByText(/Você não tem permissão/)).toBeInTheDocument()
  })
})

describe('TripFinancePage: estados', () => {
  it('mostra o carregamento', () => {
    renderPage(fakeFetch(routes()))
    expect(screen.getByText('Carregando o financeiro…')).toBeInTheDocument()
  })

  it('erro de rede: mensagem e tentar de novo', async () => {
    const user = userEvent.setup()
    const failing = routes().map((route) =>
      route.path === PATH.expenses
        ? { ...route, respond: { status: 500, body: { message: 'boom' } } }
        : route,
    )
    const fetch = fakeFetch(failing)
    renderPage(fetch)

    expect(await screen.findByText('Não conseguimos carregar o financeiro')).toBeInTheDocument()
    const before = calledRoutes(fetch).length
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => {
      expect(calledRoutes(fetch).length).toBeGreaterThan(before)
    })
  })

  it('dados inconsistentes: busca de novo uma vez e então explica sem culpar o dono', async () => {
    const broken = { ...DINNER, paid_by: '00000000-0000-4000-8000-0000000000ff' }
    const fetch = fakeFetch(routes({ expenses: [broken] }))
    renderPage(fetch)
    expect(await screen.findByText('Não conseguimos calcular os saldos')).toBeInTheDocument()
    expect(screen.getByText(/Os dados mudaram enquanto eram carregados/)).toBeInTheDocument()
    expect(screen.queryByText(/dono da viagem/)).not.toBeInTheDocument()
    expect(calledRoutes(fetch).filter((r) => r === 'GET /rest/v1/expenses')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('sem backend configurado, mostra o aviso', () => {
    renderPage(fakeFetch([]), { auth: 'unconfigured' })
    expect(screen.getByRole('heading', { level: 2, name: /Quanto custou/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument()
  })

  it('viagem de exemplo: explica sem dados fictícios nem chamadas ao servidor', () => {
    const fetch = fakeFetch(routes())
    renderPage(fetch, { isExample: true })
    expect(
      screen.getByRole('heading', { level: 3, name: 'Aqui ficam as contas da viagem' }),
    ).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})

/** `fetch` que responde à leitura de despesas com `first` na primeira vez e `then` depois. */
function flakyExpenses(first: unknown[], then: unknown[]) {
  const bad = fakeFetch(routes({ expenses: first }))
  const good = fakeFetch(routes({ expenses: then }))
  let expenseReads = 0
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input)
    const isExpenses = url.includes(PATH.expenses) && (init?.method ?? 'GET') === 'GET'
    if (isExpenses && expenseReads++ === 0) return bad(input, init)
    return good(input, init)
  })
}

describe('TripFinancePage: snapshot transitório', () => {
  it('uma leitura inconsistente é refeita sozinha e a tela fica normal', async () => {
    const broken = { ...DINNER, paid_by: '00000000-0000-4000-8000-0000000000ff' }
    const fetch = flakyExpenses([broken], [DINNER])
    renderPage(fetch)

    expect(await screen.findByRole('list', { name: 'Saldos' })).toBeInTheDocument()
    expect(screen.queryByText('Não conseguimos calcular os saldos')).not.toBeInTheDocument()
    expect(calledRoutes(fetch).filter((r) => r === 'GET /rest/v1/expenses')).toHaveLength(2)
  })
})

describe('TripFinancePage: orçamento (arredondamento)', () => {
  it('não mostra 100% enquanto sobra algum centavo', async () => {
    renderPage(fakeFetch(routes()), { trip: { ...BASE_TRIP, budgetCents: 30001 } })
    const bar = await screen.findByRole('progressbar', { name: 'Orçamento usado' })
    expect(bar).toHaveAttribute('aria-valuenow', '99')
  })
})

describe('TripFinancePage: aviso de sucesso', () => {
  async function deletePayment(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /Apagar pagamento/ }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Apagar pagamento' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  }

  // O registro continua na resposta falsa depois de apagar: dá para repetir a ação.
  const deleteRoutes = (): FakeRoute[] => [
    ...routes({ settlements: [settlementRow()] }),
    { method: 'DELETE', path: PATH.settlements, respond: { status: 200, body: [{ id: 's1' }] } },
  ]

  it('é reanunciado a cada ação, mesmo com o mesmo texto', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(deleteRoutes()))

    await deletePayment(user)
    const status = await screen.findByRole('status')
    await waitFor(() => {
      expect(status).toHaveTextContent('Pagamento apagado.')
    })
    const first = status.firstElementChild

    await deletePayment(user)
    await waitFor(() => {
      expect(status.firstElementChild).not.toBe(first)
    })
    expect(status).toHaveTextContent('Pagamento apagado.')
  })

  it('some depois de alguns segundos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderPage(fakeFetch(deleteRoutes()))
      await deletePayment(user)
      const status = await screen.findByRole('status')
      await waitFor(() => {
        expect(status).toHaveTextContent('Pagamento apagado.')
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(NOTICE_DURATION_MS + 100)
      })
      expect(status).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('TripFinancePage: casais e famílias ficam em Pessoas', () => {
  it('não gerencia grupos aqui e aponta para Pessoas', async () => {
    renderPage(fakeFetch(routes()))
    const link = await screen.findByRole('link', { name: 'Gerenciar casais e famílias em Pessoas' })
    expect(link).toHaveAttribute('href', `/viagens/${TRIP_ID}/pessoas`)
    expect(screen.queryByRole('heading', { name: 'Casais e famílias' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Nome do novo casal\/família/)).not.toBeInTheDocument()
  })

  it('os saldos por casal e família continuam', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    await user.click(await screen.findByRole('button', { name: 'Por casal e família' }))
    expect(screen.getAllByText('Casal AB').length).toBeGreaterThan(0)
  })
})

describe('TripFinancePage: limites do pagamento', () => {
  it('valor digitado acima do teto é recusado com mensagem clara', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes())
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Você deve .* para Caio/ }))
    const dialog = screen.getByRole('dialog')
    const amount = within(dialog).getByLabelText('Valor')
    await user.clear(amount)
    await user.type(amount, '99999999999')
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pagamento' }))

    expect(await within(dialog).findByText(/passa do limite de R\$/)).toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain('POST /rest/v1/settlements')
  })

  it('a data do pagamento tem min e max (1 ano antes do início, 1 ano depois do fim)', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    await user.click(await screen.findByRole('button', { name: /Você deve .* para Caio/ }))
    const date = within(screen.getByRole('dialog')).getByLabelText('Data do pagamento')
    expect(date).toHaveAttribute('min', '2025-11-01')
    expect(date).toHaveAttribute('max', '2027-11-20')
  })
})

describe('TripFinancePage: quem vê "Apagar" no pagamento (matriz)', () => {
  const others = settlementRow({
    id: 's2',
    from_user_id: BETO,
    to_user_id: CAIO,
    created_by: BETO,
  })

  it.each<[Role, number]>([
    ['owner', 2],
    ['editor', 2],
  ])('%s vê o botão em todos os pagamentos', async (myRole, expected) => {
    renderPage(fakeFetch(routes({ myRole, settlements: [settlementRow(), others] })))
    const list = await screen.findByRole('list', { name: 'Pagamentos registrados' })
    expect(within(list).getAllByRole('button', { name: /Apagar pagamento/ })).toHaveLength(expected)
  })

  it('leitor que criou o pagamento confirmado não o apaga mais', async () => {
    renderPage(fakeFetch(routes({ myRole: 'viewer', settlements: [settlementRow(), others] })))
    const list = await screen.findByRole('list', { name: 'Pagamentos registrados' })
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
  })

  it('leitor sem relação com nenhum pagamento não vê botão algum', async () => {
    renderPage(fakeFetch(routes({ myRole: 'viewer', settlements: [others] })))
    const list = await screen.findByRole('list', { name: 'Pagamentos registrados' })
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('TripFinancePage: pagamentos aguardando confirmação', () => {
  const GHOST = '00000000-0000-4000-8000-0000000000ee'
  const RPC = '/rest/v1/rpc/confirm_settlement'
  /** Ana pagou R$ 300 e dividiu em 3: Ana +200, Beto -100, Caio -100. */
  const ANA_DINNER = { ...DINNER, paid_by: ANA, created_by: ANA }
  /** Caio diz que pagou R$ 25 a Ana; Ana ainda não confirmou. */
  const TO_ME = settlementRow({
    id: 's1',
    from_user_id: CAIO,
    to_user_id: ANA,
    created_by: CAIO,
    confirmed_at: null,
  })
  /** Ana diz que pagou R$ 40 a Caio; Caio ainda não confirmou. */
  const FROM_ME = settlementRow({
    id: 's2',
    from_user_id: ANA,
    to_user_id: CAIO,
    amount_cents: 4000,
    created_by: ANA,
    confirmed_at: null,
  })

  function setup(settlements: unknown[], extra: FakeRoute[] = [], myRole: Role = 'owner') {
    return fakeFetch([...routes({ expenses: [ANA_DINNER], settlements, myRole }), ...extra])
  }

  it('lista os pendentes à parte e não os conta nos saldos nem em "Pagamentos registrados"', async () => {
    renderPage(setup([TO_ME, FROM_ME]))

    const pending = await screen.findByRole('list', { name: 'Pagamentos aguardando confirmação' })
    expect(within(pending).getAllByRole('listitem')).toHaveLength(2)
    expect(pending).toHaveTextContent(/Você recebeu R\$\s*25,00 de Caio/)
    expect(pending).toHaveTextContent(/Você pagou R\$\s*40,00 para Caio/)
    expect(within(pending).getAllByText('Pendente')).toHaveLength(2)
    expect(within(pending).queryByText('Confirmado')).not.toBeInTheDocument()
    // Data em DM Mono (font-mono).
    expect(
      within(pending)
        .getAllByText(/12 de novembro/)[0]
        ?.closest('p'),
    ).toHaveClass('font-mono')

    const balances = screen.getByRole('list', { name: 'Saldos' })
    expect(within(balances).getByText('Caio').closest('li')).toHaveTextContent(
      /Deve\s*R\$\s*100,00/,
    )
    expect(within(balances).getByText('Ana').closest('li')).toHaveTextContent(
      /Recebe\s*R\$\s*200,00/,
    )
    expect(screen.getByText('Nenhum pagamento registrado ainda.')).toBeInTheDocument()
  })

  it('só aparece quando há pendente', async () => {
    renderPage(setup([]))
    await screen.findByRole('list', { name: 'Saldos' })
    expect(
      screen.queryByRole('heading', { name: 'Aguardando confirmação' }),
    ).not.toBeInTheDocument()
  })

  it('o recebedor vê Confirmar e Não recebi; os demais veem "aguardando <nome>"', async () => {
    renderPage(setup([TO_ME, FROM_ME]))
    const pending = await screen.findByRole('list', { name: 'Pagamentos aguardando confirmação' })
    const [toMe, fromMe] = within(pending).getAllByRole('listitem')

    const confirm = within(toMe as HTMLElement).getByRole('button', {
      name: /Confirmar recebimento: Você recebeu .*25,00 de Caio/,
    })
    expect(confirm).toHaveTextContent('Confirmar recebimento')
    expect(
      within(toMe as HTMLElement).getByRole('button', { name: /Não recebi/ }),
    ).toBeInTheDocument()

    expect(fromMe).toHaveTextContent('aguardando Caio')
    expect(
      within(fromMe as HTMLElement).queryByRole('button', { name: /Confirmar|Não recebi/ }),
    ).not.toBeInTheDocument()
  })

  it('a sugestão continua visível e avisa "aguardando confirmação de <nome>"', async () => {
    renderPage(setup([TO_ME]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    const row = within(suggestions)
      .getAllByText(/deve\s/)
      .find((element) => element.textContent?.includes('Caio'))
      ?.closest('li')
    expect(row).toHaveTextContent(/Caio deve\s*R\$\s*100,00 para você/)
    expect(row).toHaveTextContent('aguardando confirmação de você')
  })

  it('sem pendente equivalente (outro de->para), a sugestão não tem aviso', async () => {
    renderPage(setup([FROM_ME]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    expect(within(suggestions).queryByText(/aguardando confirmação/)).not.toBeInTheDocument()
  })

  it('pendente parcial: mostra o valor e sugere registrar só a diferença', async () => {
    const user = userEvent.setup()
    renderPage(setup([TO_ME]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    const row = within(suggestions)
      .getAllByText(/deve\s/)
      .find((element) => element.textContent?.includes('Caio'))
      ?.closest('li') as HTMLElement
    expect(row).toHaveTextContent(/R\$\s*25,00 aguardando confirmação de você\. Falta R\$\s*75,00/)
    await user.click(within(row).getByRole('button', { name: /^Registrar R\$\s*75,00: .*75,00/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Valor')).toHaveValue('75,00')
    expect(dialog).toHaveTextContent(/R\$\s*25,00 já estão aguardando confirmação/)
  })

  it('pendente que cobre a dívida: troca o botão pelo selo "Aguardando confirmação"', async () => {
    const covering = { ...TO_ME, amount_cents: 12000 }
    renderPage(setup([covering]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    const row = within(suggestions)
      .getAllByText(/deve\s/)
      .find((element) => element.textContent?.includes('Caio'))
      ?.closest('li') as HTMLElement
    expect(row).toHaveTextContent(/Já cobre o valor/)
    expect(within(row).getByText('Aguardando confirmação')).toBeInTheDocument()
    expect(
      within(row).queryByRole('button', { name: /Registrar pagamento/ }),
    ).not.toBeInTheDocument()
  })

  it('pendente parcial: o botão principal mostra só o que falta', async () => {
    renderPage(setup([TO_ME]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    const row = within(suggestions)
      .getAllByText(/deve\s/)
      .find((element) => element.textContent?.includes('Caio'))
      ?.closest('li') as HTMLElement
    // O nome acessível começa pelo texto visível (WCAG 2.5.3).
    const button = within(row).getByRole('button', { name: /^Registrar R\$\s*75,00: / })
    expect(button).toHaveTextContent(/^Registrar R\$\s*75,00$/)
  })

  it('cada dívida mostra quem deve, quem recebe, o valor e o selo de quem participa', async () => {
    renderPage(setup([]))
    const suggestions = await screen.findByRole('list', { name: 'Quem deve para quem' })
    const row = within(suggestions)
      .getAllByText(/deve\s/)
      .find((element) => element.textContent?.includes('Caio'))
      ?.closest('li') as HTMLElement
    expect(row).toHaveTextContent(/Caio deve R\$\s*100,00 para você/)
    expect(within(row).getByText('Você recebe')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: /Registrar pagamento/ })).toHaveTextContent(
      'Registrar pagamento',
    )
  })

  it('o owner que apaga pelo recebedor que saiu vê o texto de apagar, não "você não recebeu"', async () => {
    const user = userEvent.setup()
    renderPage(
      setup([
        settlementRow({
          id: 's3',
          from_user_id: CAIO,
          to_user_id: '00000000-0000-4000-8000-0000000000ee',
          created_by: CAIO,
          confirmed_at: null,
        }),
      ]),
    )
    await user.click(await screen.findByRole('button', { name: /Não recebi/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).not.toHaveTextContent(/Você não recebeu/)
    expect(dialog).toHaveTextContent(/Apagar este pagamento/)
  })

  it('confirmar chama a RPC, anuncia, recarrega e passa o acerto para os saldos', async () => {
    const user = userEvent.setup()
    const before = setup([TO_ME])
    const after = setup([{ ...TO_ME, confirmed_at: '2026-11-13T09:00:00Z' }])
    let confirmed = false
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (String(input instanceof Request ? input.url : input).includes(RPC)) {
        confirmed = true
        return new Response(null, { status: 204 })
      }
      return (confirmed ? after : before)(input, init)
    })
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Confirmar recebimento:/ }))

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Aguardando confirmação' }),
      ).not.toBeInTheDocument()
    })
    const rpc = fetch.mock.calls.find(([input]) => String(input).includes(RPC))
    expect(JSON.parse(String(rpc?.[1]?.body))).toEqual({ p_settlement_id: 's1' })
    expect(screen.getAllByText(/Recebimento confirmado/).length).toBeGreaterThan(0)

    // Agora conta: Caio devia 100 e pagou 25.
    const balances = screen.getByRole('list', { name: 'Saldos' })
    expect(within(balances).getByText('Caio').closest('li')).toHaveTextContent(/Deve\s*R\$\s*75,00/)
    expect(screen.getByRole('list', { name: 'Pagamentos registrados' })).toHaveTextContent(
      /Você recebeu R\$\s*25,00 de Caio/,
    )
    // O botão que tinha o foco saiu da tela: o foco vai para os pagamentos registrados.
    expect(document.activeElement).toBe(document.getElementById('finance-settlements'))
  })

  it('erro ao confirmar aparece junto do item, em português', async () => {
    const user = userEvent.setup()
    renderPage(
      setup(
        [TO_ME],
        [
          {
            method: 'POST',
            path: RPC,
            respond: {
              status: 400,
              body: { message: 'settlement_already_confirmed', code: 'P0001' },
            },
          },
        ],
      ),
    )
    await user.click(await screen.findByRole('button', { name: /Confirmar recebimento:/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/já foi confirmado/)
    expect(screen.getByRole('button', { name: /Confirmar recebimento:/ })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('"Não recebi" explica que o registro será apagado e só então apaga', async () => {
    const user = userEvent.setup()
    const fetch = setup(
      [TO_ME],
      [
        {
          method: 'DELETE',
          path: PATH.settlements,
          respond: { status: 200, body: [{ id: 's1' }] },
        },
      ],
    )
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Não recebi/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent(/O registro será apagado. Se o pagamento foi feito/)
    expect(calledRoutes(fetch)).not.toContain('DELETE /rest/v1/settlements')

    await user.click(within(dialog).getByRole('button', { name: 'Apagar registro' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain('DELETE /rest/v1/settlements')
    })
    const call = fetch.mock.calls.find(([, init]) => init?.method === 'DELETE')
    expect(String(call?.[0])).toContain('id=eq.s1')
  })

  it('quem pagou pode apagar o próprio registro pendente', async () => {
    const user = userEvent.setup()
    const fetch = setup(
      [FROM_ME],
      [
        {
          method: 'DELETE',
          path: PATH.settlements,
          respond: { status: 200, body: [{ id: 's2' }] },
        },
      ],
    )
    renderPage(fetch)

    await user.click(await screen.findByRole('button', { name: /Apagar pagamento:/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent(/Os saldos não mudam/)
    await user.click(within(dialog).getByRole('button', { name: 'Apagar registro' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain('DELETE /rest/v1/settlements')
    })
  })

  describe('recebedor que saiu da viagem', () => {
    const TO_GHOST = settlementRow({
      id: 's3',
      from_user_id: CAIO,
      to_user_id: GHOST,
      created_by: CAIO,
      confirmed_at: null,
    })

    it('o owner confirma por ele', async () => {
      renderPage(setup([TO_GHOST]))
      const pending = await screen.findByRole('list', { name: 'Pagamentos aguardando confirmação' })
      expect(pending).toHaveTextContent(/Caio pagou R\$\s*25,00 para Ex-participante/)
      expect(
        within(pending).getByRole('button', { name: /Confirmar recebimento:/ }),
      ).toBeInTheDocument()
    })

    it('os outros só veem que aguarda o dono da viagem', async () => {
      renderPage(setup([TO_GHOST], [], 'viewer'))
      const pending = await screen.findByRole('list', { name: 'Pagamentos aguardando confirmação' })
      expect(pending).toHaveTextContent('aguardando o dono da viagem')
      expect(within(pending).queryByRole('button', { name: /Confirmar/ })).not.toBeInTheDocument()
    })
  })

  it('um leitor que é o recebedor também confirma', async () => {
    renderPage(setup([TO_ME], [], 'viewer'))
    expect(
      await screen.findByRole('button', { name: /Confirmar recebimento:/ }),
    ).toBeInTheDocument()
  })
})

describe('TripFinancePage: viagem com muitas despesas e pessoas', () => {
  const PEOPLE = [
    ANA,
    ...Array.from(
      { length: 7 },
      (_, index) => `00000000-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`,
    ),
  ]
  const NAMES = ['Ana', 'Bruno', 'Carla', 'Davi', 'Eva', 'Fábio', 'Gabi', 'Hugo']
  const CATEGORIES = ['alimentacao', 'hospedagem', 'transporte', 'passeios', 'compras', 'outros']

  /** 60 despesas de valores variados, pagas em rodízio e divididas igualmente entre os 8. */
  const MANY = Array.from({ length: 60 }, (_, index) => {
    const amount = 800 * (index + 1) // múltiplo de 8: divisão exata
    const payer = PEOPLE[index % PEOPLE.length] ?? ANA
    const day = String(1 + (index % 18)).padStart(2, '0')
    return {
      id: `e${String(index)}`,
      paid_by: payer,
      paid_by_household_id: null,
      amount_cents: amount,
      description: `Despesa ${String(index + 1)}`,
      category: CATEGORIES[index % CATEGORIES.length],
      spent_on: `2026-11-${day}`,
      split_mode: 'equal',
      created_at: `2026-11-${day}T12:00:00Z`,
      updated_at: `2026-11-${day}T12:00:00Z`,
      created_by: payer,
      updated_by: null,
      expense_splits: PEOPLE.map((user_id) => ({
        user_id,
        amount_cents: amount / 8,
        shares: null,
      })),
    }
  })

  function bigRoutes(): FakeRoute[] {
    return [
      {
        method: 'GET',
        path: PATH.members,
        respond: {
          status: 200,
          body: PEOPLE.map((id, index) =>
            member(id, NAMES[index] ?? 'X', index === 0 ? 'owner' : 'editor', '1', null),
          ),
        },
      },
      { method: 'GET', path: PATH.households, respond: { status: 200, body: [] } },
      { method: 'GET', path: PATH.expenses, respond: { status: 200, body: MANY } },
      { method: 'GET', path: PATH.settlements, respond: { status: 200, body: [] } },
    ]
  }

  it('mostra as 60 despesas, os 8 saldos e no máximo 7 pagamentos para zerar', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(bigRoutes()), { trip: { ...BASE_TRIP, budgetCents: 2_000_000 } })

    // Mostra as 6 primeiras; "Ver todas" abre o resto e "Mostrar menos" recolhe.
    const expenses = await screen.findByRole('region', { name: 'Despesas' })
    expect(within(expenses).getAllByRole('listitem')).toHaveLength(6)
    const toggle = within(expenses).getByRole('button', { name: 'Ver todas as despesas (60)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(within(expenses).getAllByRole('listitem')).toHaveLength(60)
    expect(within(expenses).getByRole('button', { name: 'Mostrar menos' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    // Total: 800 × (1 + … + 60) = R$ 14.640,00.
    expect(screen.getAllByText(/^R\$\s*14\.640,00$/).length).toBeGreaterThan(0)

    expect(
      within(screen.getByRole('list', { name: 'Saldos' })).getAllByRole('listitem'),
    ).toHaveLength(8)
    const debts = within(screen.getByRole('list', { name: 'Quem deve para quem' })).getAllByRole(
      'listitem',
    )
    expect(debts.length).toBeGreaterThan(0)
    expect(debts.length).toBeLessThanOrEqual(7)
  })
})
