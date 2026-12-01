import { render, screen, within } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { formatDateRange } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { TripOverviewPage } from './trip-overview-page'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ANA = fakeSession().user.id
const BETO = '00000000-0000-4000-8000-0000000000b2'
const CAIO = '00000000-0000-4000-8000-0000000000c3'

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Férias',
  destination: 'Lisboa',
  startDate: '2027-07-01',
  endDate: '2027-07-10',
  currency: 'EUR',
  budgetCents: null,
}

type Role = 'owner' | 'editor' | 'viewer'

function member(userId: string, name: string, role: Role) {
  return {
    user_id: userId,
    role,
    joined_at: '2027-01-01T00:00:00Z',
    household_id: null,
    profiles: { display_name: name },
  }
}

/** Despesa paga por Caio e dividida igualmente entre Ana, Beto e Caio. */
function expense(id: string, category: string, eachCents: number) {
  return {
    id,
    paid_by: CAIO,
    paid_by_household_id: null,
    amount_cents: eachCents * 3,
    description: id,
    category,
    spent_on: '2027-07-02',
    split_mode: 'equal',
    created_at: '2027-07-02T20:00:00Z',
    updated_at: '2027-07-02T20:00:00Z',
    created_by: CAIO,
    updated_by: null,
    expense_splits: [ANA, BETO, CAIO].map((user_id) => ({
      user_id,
      amount_cents: eachCents,
      shares: null,
    })),
  }
}

/** Jantar 300 + hotel 600 = 900 (EUR), 300 por pessoa; Ana e Beto devem 300 cada a Caio. */
const EXPENSES = [expense('jantar', 'alimentacao', 10_000), expense('hotel', 'hospedagem', 20_000)]

function itineraryRow(id: string, day: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    trip_id: TRIP_ID,
    day,
    starts_at_time: null,
    ends_at_time: null,
    title: id,
    kind: 'activity',
    kind_label: null,
    place_id: null,
    location_text: null,
    booking_ref: null,
    notes: null,
    position: 1,
    created_at: '2027-01-01T00:00:00Z',
    ...extra,
  }
}

function place(id: string, name: string, visitedAt: string | null) {
  return {
    id,
    trip_id: TRIP_ID,
    name,
    category: 'museum',
    address: null,
    area: null,
    google_place_id: null,
    lat: null,
    lng: null,
    notes: null,
    visited_at: visitedAt,
    created_at: '2027-01-01T00:00:00Z',
  }
}

const PLACES = [
  place('p1', 'Museu do Azulejo', null),
  place('p2', 'Torre de Belém', '2027-07-02T10:00:00Z'),
  place('p3', 'Museu Gulbenkian', null),
]

/** Todos os dias planejados (para a dica de dia vazio não aparecer). */
const FULL_ITINERARY = Array.from({ length: 10 }, (_, index) =>
  itineraryRow(`Passeio ${String(index + 1)}`, `2027-07-${String(index + 1).padStart(2, '0')}`),
)

type Respond = FakeRoute['respond']

type Setup = {
  role?: Role
  expenses?: Respond
  settlements?: unknown[]
  items?: Respond
  places?: unknown[]
}

function ok(body: unknown): Respond {
  return { status: 200, body }
}

/**
 * Rotas do painel. `trip_members` atende três leituras: o papel (`select=role`, do link de edição
 * e dos lugares) e a lista de membros do Financeiro.
 */
function setupFetch({
  role = 'owner',
  expenses = ok(EXPENSES),
  settlements = [],
  items = ok(FULL_ITINERARY),
  places = PLACES,
}: Setup = {}) {
  const members = fakeFetch([
    {
      method: 'GET',
      path: '/rest/v1/trip_members',
      respond: ok([
        member(ANA, 'Ana', role),
        member(BETO, 'Beto', 'editor'),
        member(CAIO, 'Caio', 'editor'),
      ]),
    },
  ])
  const rest = fakeFetch([
    { method: 'GET', path: '/rest/v1/trip_households', respond: ok([]) },
    { method: 'GET', path: '/rest/v1/expenses', respond: expenses },
    { method: 'GET', path: '/rest/v1/settlements', respond: ok(settlements) },
    { method: 'GET', path: '/rest/v1/itinerary_items', respond: items },
    { method: 'GET', path: '/rest/v1/trip_places', respond: ok(places) },
    { method: 'GET', path: '/rest/v1/trip_members', respond: ok([{ role }]) },
  ])
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const isMemberList =
      url.pathname.includes('/rest/v1/trip_members') && url.searchParams.get('select') !== 'role'
    return isMemberList ? members(input, init) : rest(input, init)
  })
}

function renderOverview(fetch: typeof globalThis.fetch, { trip = TRIP, isExample = false } = {}) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip, isExample }} />,
        children: [{ index: true, element: <TripOverviewPage /> }],
      },
    ],
    { initialEntries: [`/viagens/${trip.id}`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
}

function setToday(isoDay: string) {
  vi.setSystemTime(new Date(`${isoDay}T12:00:00`))
}

/** O Testing Library normaliza espaços (o `Intl` usa espaço fino e não separável). */
const plain = (text: string) => text.replace(/\s+/g, ' ')
const money = (cents: number) => plain(formatCents(cents, 'EUR'))

/** Valor (primeiro `dd`) e detalhe (segundo `dd`) de um cartão da faixa de números. */
function stat(label: string) {
  const term = screen.getByText(label, { selector: 'dt' })
  const card = term.parentElement
  if (!card) throw new Error(`cartão "${label}" sem contêiner`)
  return card
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  setToday('2027-08-01')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('TripOverviewPage: cabeçalho', () => {
  it('mostra nome, destino e quanto falta antes da viagem', () => {
    setToday('2027-06-21')
    renderOverview(setupFetch())
    expect(screen.getByRole('heading', { level: 2, name: 'Férias' })).toBeInTheDocument()
    expect(screen.getByText('Lisboa')).toBeInTheDocument()
    expect(
      screen.getByText(plain(`Faltam 10 dias · ${formatDateRange(TRIP.startDate, TRIP.endDate)}`)),
    ).toBeInTheDocument()
  })

  it('durante a viagem mostra o dia', () => {
    setToday('2027-07-03')
    renderOverview(setupFetch())
    expect(screen.getByText('Dia 3 de 10')).toBeInTheDocument()
  })

  it('depois da viagem, "Viagem encerrada"', () => {
    renderOverview(setupFetch())
    expect(screen.getByText('Viagem encerrada')).toBeInTheDocument()
  })
})

describe('TripOverviewPage: link "Editar viagem"', () => {
  it.each(['owner', 'editor'] as const)('%s vê o link para a edição', async (role) => {
    renderOverview(setupFetch({ role }))
    expect(await screen.findByRole('link', { name: 'Editar viagem' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/editar`,
    )
  })

  it('viewer não vê o link nem o atalho do orçamento', async () => {
    renderOverview(setupFetch({ role: 'viewer' }))
    expect(await screen.findByText('1/3')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Editar viagem' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Definir orçamento' })).not.toBeInTheDocument()
    expect(stat('Orçamento')).toHaveTextContent('não definido')
  })
})

describe('TripOverviewPage: números', () => {
  it('dias, pessoas, orçamento, gasto por pessoa e lugares', async () => {
    renderOverview(setupFetch(), { trip: { ...TRIP, budgetCents: 200_000 } })
    expect(stat('Duração')).toHaveTextContent('10 dias')
    expect(stat('Duração')).toHaveTextContent('9 noites')

    expect(await screen.findByText('1/3')).toBeInTheDocument()
    expect(stat('Lugares visitados')).toHaveTextContent('2 a visitar')

    expect(await within(stat('Pessoas')).findByText('3')).toBeInTheDocument()
    expect(stat('Orçamento')).toHaveTextContent(money(200_000))
    expect(stat('Orçamento')).toHaveTextContent('45% já gasto')
    expect(stat('Gasto por pessoa')).toHaveTextContent(money(30_000))
    expect(stat('Gasto por pessoa')).toHaveTextContent(`de ${money(90_000)} no total`)
  })

  it('sem orçamento, quem edita ganha o atalho para defini-lo', async () => {
    renderOverview(setupFetch())
    expect(stat('Orçamento')).toHaveTextContent('Sem orçamento')
    expect(await screen.findByRole('link', { name: 'Definir orçamento' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/editar`,
    )
  })
})

describe('TripOverviewPage: blocos', () => {
  it('gastos por categoria em ordem decrescente, com o total', async () => {
    renderOverview(setupFetch())
    const list = await screen.findByRole('list', { name: 'Gastos por categoria' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows.map((row) => plain(row.textContent))).toEqual([
      `Hospedagem${money(60_000)}`,
      `Alimentação${money(30_000)}`,
    ])
    const spending = screen.getByRole('region', { name: 'Gastos por categoria' })
    expect(within(spending).getByText('Gasto até agora').parentElement).toHaveTextContent(
      money(90_000),
    )
  })

  it('acertos do motor e pagamentos aguardando confirmação', async () => {
    renderOverview(
      setupFetch({
        settlements: [
          {
            id: 's1',
            from_user_id: BETO,
            to_user_id: CAIO,
            amount_cents: 5_000,
            paid_at: '2027-07-05',
            note: null,
            created_by: BETO,
            created_at: '2027-07-05T10:00:00Z',
            confirmed_at: null,
          },
        ],
      }),
    )
    const panel = await screen.findByRole('region', { name: 'Acertos' })
    expect(
      await within(panel).findByText(`Você deve ${money(30_000)} para Caio`),
    ).toBeInTheDocument()
    expect(within(panel).getByText(`Beto deve ${money(30_000)} para Caio`)).toBeInTheDocument()
    expect(
      within(panel).getByText(`Beto pagou ${money(5_000)} para Caio, aguardando confirmação`),
    ).toBeInTheDocument()
  })

  it('roteiro dia a dia com dias vazios, conflito e "+N dias"', async () => {
    renderOverview(
      setupFetch({
        items: ok([
          itineraryRow('Café', '2027-07-01', {
            starts_at_time: '09:00:00',
            ends_at_time: '10:00:00',
          }),
          itineraryRow('Museu', '2027-07-01', {
            starts_at_time: '09:30:00',
            ends_at_time: '11:00:00',
            position: 2,
          }),
        ]),
      }),
    )
    const panel = screen.getByRole('region', { name: 'Roteiro dia a dia' })
    expect(await within(panel).findByText('Café')).toBeInTheDocument()
    expect(within(panel).getByText('Conflito de horário')).toBeInTheDocument()
    expect(within(panel).getAllByText('Nada planejado')).toHaveLength(1)
    expect(within(panel).getByText('+8 dias')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Ver roteiro' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/roteiro`,
    )
  })

  it('lugares a visitar mostram só os não visitados, com o tipo', async () => {
    renderOverview(setupFetch())
    const panel = screen.getByRole('region', { name: 'Lugares a visitar' })
    expect(await within(panel).findByText('Museu do Azulejo')).toBeInTheDocument()
    expect(within(panel).getByText('Museu Gulbenkian')).toBeInTheDocument()
    expect(within(panel).queryByText('Torre de Belém')).not.toBeInTheDocument()
    expect(within(panel).getAllByText('Museu')).toHaveLength(2)
  })
})

describe('TripOverviewPage: estados', () => {
  it('carregando: cada bloco avisa', () => {
    renderOverview(setupFetch())
    expect(screen.getByText('Carregando o roteiro…')).toBeInTheDocument()
    expect(screen.getByText('Carregando os gastos…')).toBeInTheDocument()
    expect(screen.getByText('Carregando os lugares…')).toBeInTheDocument()
    expect(screen.getByText('Carregando os acertos…')).toBeInTheDocument()
  })

  it('vazio: sem despesas, lugares nem itens', async () => {
    renderOverview(setupFetch({ expenses: ok([]), items: ok([]), places: [] }))
    expect(await screen.findByText('Nenhuma despesa registrada ainda.')).toBeInTheDocument()
    expect(await screen.findByText('Nenhum lugar salvo ainda.')).toBeInTheDocument()
    expect(screen.getByText('Tudo acertado por enquanto.')).toBeInTheDocument()
    expect(screen.getAllByText('Nada planejado')).toHaveLength(2)
  })

  it('erro: os blocos do financeiro e do roteiro mostram o erro com nova tentativa', async () => {
    renderOverview(setupFetch({ expenses: { status: 500 }, items: { status: 500 } }))
    expect(await screen.findByText('Não conseguimos carregar os gastos')).toBeInTheDocument()
    expect(screen.getByText('Não conseguimos calcular os acertos')).toBeInTheDocument()
    expect(await screen.findByText('Não conseguimos carregar o roteiro')).toBeInTheDocument()
    expect(screen.getByText('Não conseguimos carregar os lugares')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Tentar de novo' })).toHaveLength(4)
    expect(screen.queryByRole('complementary', { name: 'Dica' })).not.toBeInTheDocument()
  })
})

describe('TripOverviewPage: dica', () => {
  it('dia sem nada planejado vem primeiro e leva ao dia no roteiro', async () => {
    setToday('2027-07-01')
    renderOverview(setupFetch({ items: ok([itineraryRow('Chegada', '2027-07-01')]) }), {
      trip: { ...TRIP, budgetCents: 90_000 },
    })
    const tip = await screen.findByRole('complementary', { name: 'Dica' })
    expect(tip).toHaveTextContent(/9 dias ainda não têm nada planejado, a começar pelo Dia 2 · /)
    // A data termina em "jul." e a frase não ganha um segundo ponto.
    expect(tip).not.toHaveTextContent('..')
    expect(within(tip).getByRole('link', { name: 'Planejar no roteiro' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/roteiro#dia-2027-07-02`,
    )
  })

  it('com um só dia vazio, a dica fala dele', async () => {
    setToday('2027-07-01')
    renderOverview(setupFetch({ items: ok(FULL_ITINERARY.slice(0, 9)) }))
    const tip = await screen.findByRole('complementary', { name: 'Dica' })
    expect(tip).toHaveTextContent(/^Dica\s*Dia 10 · .* ainda não tem nada planejado\.Planejar/)
  })

  it('quem só lê não recebe a dica de planejar o dia', async () => {
    setToday('2027-07-01')
    renderOverview(
      setupFetch({ role: 'viewer', items: ok([itineraryRow('Chegada', '2027-07-01')]) }),
      { trip: { ...TRIP, budgetCents: 89_999 } },
    )
    const tip = await screen.findByRole('complementary', { name: 'Dica' })
    expect(tip).toHaveTextContent('Os gastos passaram do orçamento (100%).')
    expect(within(tip).queryByRole('link', { name: 'Planejar no roteiro' })).not.toBeInTheDocument()
  })

  it('depois, pagamento aguardando confirmação', async () => {
    renderOverview(
      setupFetch({
        settlements: [
          {
            id: 's1',
            from_user_id: BETO,
            to_user_id: ANA,
            amount_cents: 5_000,
            paid_at: '2027-07-05',
            note: null,
            created_by: BETO,
            created_at: '2027-07-05T10:00:00Z',
            confirmed_at: null,
          },
        ],
      }),
      { trip: { ...TRIP, budgetCents: 90_000 } },
    )
    const tip = await screen.findByRole('complementary', { name: 'Dica' })
    expect(tip).toHaveTextContent('1 pagamento aguarda confirmação; 1 depende de você.')
    expect(within(tip).getByRole('link', { name: 'Ver pagamentos' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/financeiro`,
    )
  })

  it('por último, orçamento acima de 90%', async () => {
    renderOverview(setupFetch(), { trip: { ...TRIP, budgetCents: 95_000 } })
    const tip = await screen.findByRole('complementary', { name: 'Dica' })
    expect(tip).toHaveTextContent('Vocês já usaram 94% do orçamento.')
  })

  it('gasto acima do orçamento aparece como estouro no cartão', async () => {
    renderOverview(setupFetch(), { trip: { ...TRIP, budgetCents: 89_999 } })
    expect(await screen.findByText('100% gasto, passou do orçamento')).toBeInTheDocument()
  })

  it('sem motivo, o banner não aparece', async () => {
    renderOverview(setupFetch(), { trip: { ...TRIP, budgetCents: 200_000 } })
    expect(await screen.findByText('45% já gasto')).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Dica' })).not.toBeInTheDocument()
  })
})

describe('TripOverviewPage: viagem de exemplo', () => {
  it('não busca nada, mostra os blocos vazios e não dá dica', () => {
    const fetch = setupFetch()
    renderOverview(fetch, { isExample: true })
    expect(fetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Editar viagem' })).not.toBeInTheDocument()
    expect(screen.getByText('Nenhuma despesa registrada ainda.')).toBeInTheDocument()
    expect(screen.getByText('Nenhum lugar salvo ainda.')).toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Dica' })).not.toBeInTheDocument()
  })
})
