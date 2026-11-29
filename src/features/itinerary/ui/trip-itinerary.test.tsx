import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { TripItineraryPage } from '@/pages/trip-itinerary-page'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { moveButtonId } from './move-button-id'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const PATH = {
  items: '/rest/v1/itinerary_items',
  places: '/rest/v1/trip_places',
  members: '/rest/v1/trip_members',
  reorder: '/rest/v1/rpc/reorder_itinerary_day',
}

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Lisboa',
  destination: 'Lisboa',
  startDate: '2026-11-16',
  endDate: '2026-11-18',
  currency: 'BRL',
  budgetCents: null,
}

type Role = 'owner' | 'editor' | 'viewer'

function row(overrides: Record<string, unknown> & { id: string; title: string }) {
  return {
    trip_id: TRIP_ID,
    day: '2026-11-16',
    starts_at_time: null,
    ends_at_time: null,
    kind: 'activity',
    kind_label: null,
    place_id: null,
    location_text: null,
    booking_ref: null,
    notes: null,
    position: 1,
    created_at: '2026-11-01T10:00:00Z',
    ...overrides,
  }
}

const LONG_NOTES = 'Levar documento e o cartão. '.repeat(10)

const ITEMS = [
  row({
    id: 'a',
    title: 'Café da manhã',
    kind: 'meal',
    starts_at_time: '09:00:00',
    ends_at_time: '10:30:00',
    place_id: 'p1',
    position: 1,
  }),
  row({
    id: 'b',
    title: 'Voo noturno',
    kind: 'transport',
    starts_at_time: '22:00:00',
    ends_at_time: '06:00:00',
    booking_ref: 'ABC123',
    notes: LONG_NOTES,
    position: 2,
  }),
  row({ id: 'c', title: 'Passeio', location_text: 'Rua Augusta, 10', position: 3 }),
  row({ id: 'd', title: 'Museu', day: '2026-11-17', position: 1 }),
]

const PLACES = [
  {
    id: 'p1',
    trip_id: TRIP_ID,
    name: 'Pastelaria Central',
    category: 'food',
    address: 'Rua das Flores',
    area: null,
    google_place_id: 'g-pastelaria',
    lat: null,
    lng: null,
    notes: null,
    visited_at: null,
    created_at: '2026-11-01T10:00:00Z',
  },
]

function routes({
  role = 'owner',
  items = ITEMS,
  writes = [],
}: { role?: Role; items?: unknown[]; writes?: FakeRoute[] } = {}): FakeRoute[] {
  return [
    { method: 'GET', path: PATH.items, respond: { status: 200, body: items } },
    { method: 'GET', path: PATH.places, respond: { status: 200, body: PLACES } },
    { method: 'GET', path: PATH.members, respond: { status: 200, body: { role } } },
    ...writes,
  ]
}

const OPEN_DAYS_KEY = `tripbook-roteiro-dias:${TRIP_ID}`
const ALL_DAYS = ['2026-11-16', '2026-11-17', '2026-11-18']

/** Por padrão deixa todos os dias abertos (o recolhimento tem testes próprios mais abaixo). */
function renderPage(
  fetch: typeof globalThis.fetch,
  openDays: string[] | null = ALL_DAYS,
  hash = '',
) {
  if (openDays !== null) window.sessionStorage.setItem(OPEN_DAYS_KEY, JSON.stringify(openDays))
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip: TRIP, isExample: false }} />,
        children: [
          { path: 'roteiro', element: <TripItineraryPage /> },
          { path: 'roteiro/novo', element: <p>Novo item</p> },
          { path: 'roteiro/:itemId', element: <p>Editar item</p> },
        ],
      },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/roteiro${hash}`] },
  )
  const { unmount } = render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { router, unmount }
}

function bodyOf(fetch: ReturnType<typeof fakeFetch>, route: string): unknown {
  const index = calledRoutes(fetch).indexOf(route)
  const body = fetch.mock.calls[index]?.[1]?.body
  return typeof body === 'string' ? JSON.parse(body) : undefined
}

function count(fetch: ReturnType<typeof fakeFetch>, route: string): number {
  return calledRoutes(fetch).filter((call) => call === route).length
}

async function itemCard(title: string): Promise<HTMLElement> {
  const card = (
    await screen.findByRole('heading', { name: new RegExp('^' + title + ',') })
  ).closest('li')
  if (!card) throw new Error('item não encontrado')
  return card
}

const REORDER_OK: FakeRoute = { method: 'POST', path: PATH.reorder, respond: { status: 204 } }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  window.sessionStorage.clear()
})

describe('TripItineraryPage: estados', () => {
  it('mostra o carregando e depois um bloco por dia, com dias vazios e a ordem certa', async () => {
    renderPage(fakeFetch(routes()))
    expect(screen.getByText('Carregando o roteiro…')).toBeInTheDocument()

    await screen.findByRole('heading', { level: 3, name: 'Dia 1 · seg., 16 de nov.' })
    const days = screen.getAllByRole('heading', { level: 3 }).map((h) => h.firstChild?.textContent)
    expect(days).toEqual([
      'Dia 1 · seg., 16 de nov.',
      'Dia 2 · ter., 17 de nov.',
      'Dia 3 · qua., 18 de nov.',
    ])

    const first = screen.getByRole('region', { name: 'Dia 1 · seg., 16 de nov.' })
    const titles = within(first)
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent)
    expect(titles).toEqual([
      'Café da manhã, das 09:00 às 10:30, duração 1 h 30',
      'Voo noturno, das 22:00 às 06:00 do dia seguinte, duração 8 h',
      'Passeio, sem horário definido',
    ])

    const empty = screen.getByRole('region', { name: 'Dia 3 · qua., 18 de nov.' })
    expect(within(empty).getByText('Nada planejado')).toBeInTheDocument()
    expect(within(empty).getByRole('link', { name: /Adicionar neste dia/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/roteiro/novo?dia=2026-11-18`,
    )
  })

  it('cada item mostra horário, +1 dia, tipo, lugar com Maps, endereço e reserva', async () => {
    renderPage(fakeFetch(routes()))
    const cafe = await itemCard('Café da manhã')
    expect(
      within(cafe).getByRole('heading', {
        name: 'Café da manhã, das 09:00 às 10:30, duração 1 h 30',
      }),
    ).toBeInTheDocument()
    expect(within(cafe).getByText('09:00')).toBeInTheDocument()
    expect(within(cafe).getByText('até 10:30')).toBeInTheDocument()
    expect(within(cafe).getByText('1 h 30')).toBeInTheDocument()
    expect(within(cafe).getByText('Refeição')).toBeInTheDocument()
    expect(within(cafe).getByText('Pastelaria Central')).toBeInTheDocument()
    const link = within(cafe).getByRole('link', { name: /Abrir no Maps/ })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link.getAttribute('href')).toContain('query_place_id=g-pastelaria')

    const voo = await itemCard('Voo noturno')
    expect(
      within(voo).getByRole('heading', {
        name: 'Voo noturno, das 22:00 às 06:00 do dia seguinte, duração 8 h',
      }),
    ).toBeInTheDocument()
    expect(within(voo).getByText('+1 dia')).toBeInTheDocument()
    expect(within(voo).getByText('ABC123')).toHaveClass('font-mono')

    const passeio = await itemCard('Passeio')
    expect(
      within(passeio).getByRole('heading', { name: 'Passeio, sem horário definido' }),
    ).toBeInTheDocument()
    expect(within(passeio).queryByText('Sem horário')).not.toBeInTheDocument()
    expect(within(passeio).getByText('Rua Augusta, 10')).toBeInTheDocument()
    expect(within(passeio).queryByRole('link', { name: /Maps/ })).not.toBeInTheDocument()
  })

  it('observações longas ficam recolhidas com "Ver mais"', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    const voo = await itemCard('Voo noturno')
    const button = within(voo).getByRole('button', { name: /Ver mais/ })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(within(voo).getByRole('button', { name: /Ver menos/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('viagem sem itens: EmptyState com "Adicionar ao roteiro"', async () => {
    renderPage(fakeFetch(routes({ items: [] })))
    expect(
      await screen.findByRole('heading', { name: 'O roteiro ainda está em branco' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Adicionar ao roteiro' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/roteiro/novo`,
    )
  })

  it('erro: mostra a mensagem e "Tentar de novo" refaz a busca', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      { method: 'GET', path: PATH.items, respond: { status: 500, body: {} } },
    ])
    renderPage(fetch)
    expect(await screen.findByText('Não conseguimos carregar o roteiro')).toBeInTheDocument()
    const before = calledRoutes(fetch).length
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => {
      expect(calledRoutes(fetch).length).toBeGreaterThan(before)
    })
  })

  it('itens fora das datas ficam num bloco à parte, editáveis e apagáveis', async () => {
    const outside = row({ id: 'z', title: 'Jantar antigo', day: '2026-12-05' })
    const user = userEvent.setup()
    const { router } = renderPage(fakeFetch(routes({ items: [...ITEMS, outside] })))
    const block = await screen.findByRole('region', { name: 'Fora das datas da viagem' })
    expect(within(block).getByText(/As datas da viagem mudaram/)).toBeInTheDocument()
    expect(within(block).getByRole('heading', { name: /^Jantar antigo,/ })).toBeInTheDocument()
    expect(within(block).getByRole('button', { name: 'Apagar Jantar antigo' })).toBeInTheDocument()
    await user.click(within(block).getByRole('link', { name: 'Editar Jantar antigo' }))
    expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/roteiro/z`)
  })

  it('sem itens fora das datas, não mostra o bloco', async () => {
    renderPage(fakeFetch(routes()))
    await itemCard('Museu')
    expect(screen.queryByText('Fora das datas da viagem')).not.toBeInTheDocument()
  })
})

describe('TripItineraryPage: dias recolhíveis', () => {
  const dayButton = (name: string) => screen.findByRole('button', { name: new RegExp('^' + name) })

  it('fora das datas da viagem, abre só o primeiro dia com itens e resume cada dia', async () => {
    renderPage(fakeFetch(routes()), null)
    expect(await dayButton('Dia 1')).toHaveAttribute('aria-expanded', 'true')
    expect(await dayButton('Dia 2')).toHaveAttribute('aria-expanded', 'false')
    expect(await dayButton('Dia 3')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('heading', { name: /^Café da manhã,/ })).toBeInTheDocument()
    // Dia fechado: o conteúdo não fica acessível.
    expect(screen.queryByRole('heading', { name: /^Museu,/ })).not.toBeInTheDocument()

    expect(screen.getByRole('button', { name: /^Dia 1/ })).toHaveAccessibleDescription('3 itens')
    expect(screen.getByRole('button', { name: /^Dia 2/ })).toHaveAccessibleDescription('1 item')
    expect(screen.getByRole('button', { name: /^Dia 3/ })).toHaveAccessibleDescription(
      'Nada planejado',
    )
  })

  it('com a viagem em andamento, abre o dia de hoje', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 17, 10, 0, 0) })
    renderPage(fakeFetch(routes()), null)
    expect(await dayButton('Dia 2')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^Dia 1/ })).toHaveAttribute('aria-expanded', 'false')
    expect(await screen.findByRole('heading', { name: /^Museu,/ })).toBeInTheDocument()
  })

  it('abrir e fechar muda o conteúdo e fica lembrado nesta sessão, por viagem', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes())
    const first = renderPage(fetch, null)
    await user.click(await dayButton('Dia 2'))
    expect(screen.getByRole('button', { name: /^Dia 2/ })).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('heading', { name: /^Museu,/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Dia 1/ }))
    expect(screen.queryByRole('heading', { name: /^Café da manhã,/ })).not.toBeInTheDocument()
    expect(JSON.parse(window.sessionStorage.getItem(OPEN_DAYS_KEY) ?? 'null')).toEqual([
      '2026-11-17',
    ])

    // Uma nova visita na mesma sessão reabre do jeito que foi deixado.
    first.unmount()
    renderPage(fetch, null)
    expect(await dayButton('Dia 2')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^Dia 1/ })).toHaveAttribute('aria-expanded', 'false')
  })

  it('a âncora #dia-<data> abre esse dia mesmo com nenhum dia aberto na sessão', async () => {
    renderPage(fakeFetch(routes()), [], '#dia-2026-11-17')
    expect(await dayButton('Dia 2')).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('heading', { name: /^Museu,/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Dia 1/ })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('heading', { name: /^Café da manhã,/ })).not.toBeInTheDocument()
  })

  it('o dia vazio, quando aberto, oferece adicionar item', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()), null)
    expect(screen.queryByRole('link', { name: /Adicionar neste dia/ })).not.toBeInTheDocument()
    await user.click(await dayButton('Dia 3'))
    expect(screen.getByRole('link', { name: /Adicionar neste dia/ })).toBeInTheDocument()
  })
})

describe('TripItineraryPage: reordenar', () => {
  it('mover para cima manda o dia inteiro na nova ordem, recarrega e mantém o foco', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes({ writes: [REORDER_OK] }))
    renderPage(fetch)
    await itemCard('Voo noturno')
    const gets = count(fetch, `GET ${PATH.items}`)

    await user.click(screen.getByRole('button', { name: 'Mover para cima: Voo noturno' }))
    await waitFor(() => {
      expect(count(fetch, `POST ${PATH.reorder}`)).toBe(1)
    })
    expect(bodyOf(fetch, `POST ${PATH.reorder}`)).toEqual({
      p_trip_id: TRIP_ID,
      p_day: '2026-11-16',
      p_item_ids: ['b', 'a', 'c'],
    })
    await waitFor(() => {
      expect(count(fetch, `GET ${PATH.items}`)).toBe(gets + 1)
    })
    await waitFor(() => {
      expect(document.getElementById(moveButtonId('b', 'up'))).toHaveFocus()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Voo noturno movido para cima')
  })

  it('mover para baixo manda a ordem trocada com o vizinho de baixo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes({ writes: [REORDER_OK] }))
    renderPage(fetch)
    await itemCard('Voo noturno')
    await user.click(screen.getByRole('button', { name: 'Mover para baixo: Voo noturno' }))
    await waitFor(() => {
      expect(bodyOf(fetch, `POST ${PATH.reorder}`)).toEqual({
        p_trip_id: TRIP_ID,
        p_day: '2026-11-16',
        p_item_ids: ['a', 'c', 'b'],
      })
    })
  })

  it('nas pontas, os botões ficam desabilitados e não enviam nada', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes({ writes: [REORDER_OK] }))
    renderPage(fetch)
    await itemCard('Café da manhã')
    const up = screen.getByRole('button', { name: 'Mover para cima: Café da manhã' })
    const down = screen.getByRole('button', { name: 'Mover para baixo: Passeio' })
    expect(up).toHaveAttribute('aria-disabled', 'true')
    expect(down).toHaveAttribute('aria-disabled', 'true')
    // O dia com um item só não tem para onde mover.
    expect(screen.getByRole('button', { name: 'Mover para cima: Museu' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    await user.click(up)
    await user.click(down)
    expect(count(fetch, `POST ${PATH.reorder}`)).toBe(0)
  })

  it('enquanto o pedido está em andamento, outros botões do mesmo dia não enviam de novo', async () => {
    const user = userEvent.setup()
    const base = fakeFetch(routes({ writes: [REORDER_OK] }))
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    const gated: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase()
      if (method === 'GET' && url.pathname.includes(PATH.items) && ++reads > 1) await gate
      return base(input, init)
    }
    renderPage(gated)
    await itemCard('Voo noturno')

    await user.click(screen.getByRole('button', { name: 'Mover para cima: Voo noturno' }))
    await waitFor(() => {
      expect(count(base, `POST ${PATH.reorder}`)).toBe(1)
    })
    const other = screen.getByRole('button', { name: 'Mover para baixo: Café da manhã' })
    await waitFor(() => {
      expect(other).toHaveAttribute('aria-disabled', 'true')
    })
    await user.click(other)
    expect(count(base, `POST ${PATH.reorder}`)).toBe(1)

    release()
    await waitFor(() => {
      expect(other).toHaveAttribute('aria-disabled', 'false')
    })
  })

  it('enquanto reordena, os botões de mover de todos os dias ficam inertes', async () => {
    const user = userEvent.setup()
    const items = [...ITEMS, row({ id: 'e', title: 'Almoço', day: '2026-11-17', position: 2 })]
    const base = fakeFetch(routes({ items, writes: [REORDER_OK] }))
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    const gated: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase()
      if (method === 'GET' && url.pathname.includes(PATH.items) && ++reads > 1) await gate
      return base(input, init)
    }
    renderPage(gated)
    await itemCard('Museu')
    const otherDay = screen.getByRole('button', { name: 'Mover para baixo: Museu' })
    expect(otherDay).toHaveAttribute('aria-disabled', 'false')

    await user.click(screen.getByRole('button', { name: 'Mover para cima: Voo noturno' }))
    await waitFor(() => {
      expect(otherDay).toHaveAttribute('aria-disabled', 'true')
    })
    await user.click(otherDay)
    expect(count(base, `POST ${PATH.reorder}`)).toBe(1)

    release()
    await waitFor(() => {
      expect(otherDay).toHaveAttribute('aria-disabled', 'false')
    })
  })

  it('se a recarga depois de mover falha, não deixa foco nem bloqueio pendentes', async () => {
    const user = userEvent.setup()
    const base = fakeFetch(routes({ writes: [REORDER_OK] }))
    let reads = 0
    const flaky: typeof globalThis.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase()
      if (method === 'GET' && url.pathname.includes(PATH.items) && ++reads === 2) {
        return Promise.resolve(new Response('{}', { status: 500 }))
      }
      return base(input, init)
    }
    renderPage(flaky)
    await itemCard('Voo noturno')
    await user.click(screen.getByRole('button', { name: 'Mover para cima: Voo noturno' }))
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }))

    const moved = await screen.findByRole('button', { name: 'Mover para cima: Voo noturno' })
    expect(moved).toHaveAttribute('aria-disabled', 'false')
    expect(moved).not.toHaveFocus()
    expect(screen.getByRole('button', { name: 'Mover para baixo: Café da manhã' })).toHaveAttribute(
      'aria-disabled',
      'false',
    )
  })

  it('mismatch: avisa que o dia mudou e recarrega', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          {
            method: 'POST',
            path: PATH.reorder,
            respond: {
              status: 400,
              body: { code: 'P0001', message: 'itinerary_reorder_mismatch' },
            },
          },
        ],
      }),
    )
    renderPage(fetch)
    await itemCard('Voo noturno')
    const gets = count(fetch, `GET ${PATH.items}`)
    await user.click(screen.getByRole('button', { name: 'Mover para cima: Voo noturno' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O dia mudou enquanto você reordenava; confira e tente de novo.',
    )
    await waitFor(() => {
      expect(count(fetch, `GET ${PATH.items}`)).toBe(gets + 1)
    })
  })
})

describe('TripItineraryPage: ordenar por horário', () => {
  const CONFLICT = [
    row({ id: 'x', title: 'Jantar', starts_at_time: '19:00:00', position: 1 }),
    row({ id: 'n', title: 'Passeio livre', position: 2 }),
    row({ id: 'y', title: 'Museu cedo', starts_at_time: '10:00:00', position: 3 }),
  ]

  it('não aparece quando a ordem respeita os horários', async () => {
    renderPage(fakeFetch(routes()))
    await itemCard('Museu')
    expect(screen.queryByRole('button', { name: /Ordenar por horário/ })).not.toBeInTheDocument()
  })

  it('aparece só no dia em conflito e manda a ordem cronológica à RPC', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes({ items: CONFLICT, writes: [REORDER_OK] }))
    renderPage(fetch)
    await itemCard('Jantar')
    const buttons = screen.getAllByRole('button', { name: /Ordenar por horário/ })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0] as HTMLElement)
    await waitFor(() => {
      expect(bodyOf(fetch, `POST ${PATH.reorder}`)).toEqual({
        p_trip_id: TRIP_ID,
        p_day: '2026-11-16',
        p_item_ids: ['y', 'n', 'x'],
      })
    })
  })

  it('leitor não vê o botão', async () => {
    renderPage(fakeFetch(routes({ role: 'viewer', items: CONFLICT })))
    await itemCard('Jantar')
    expect(screen.queryByRole('button', { name: /Ordenar por horário/ })).not.toBeInTheDocument()
  })
})

describe('TripItineraryPage: ações', () => {
  it('"Copiar" põe o código da reserva na área de transferência e anuncia', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    const voo = await itemCard('Voo noturno')
    await user.click(within(voo).getByRole('button', { name: /^Copiar/ }))
    expect(await navigator.clipboard.readText()).toBe('ABC123')
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Código da reserva de Voo noturno copiado.',
      )
    })
  })

  it('copiar o mesmo código duas vezes limpa o anúncio antes de repeti-lo', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    const voo = await itemCard('Voo noturno')
    const message = 'Código da reserva de Voo noturno copiado.'
    const copy = within(voo).getByRole('button', { name: /^Copiar/ })

    await user.click(copy)
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(message)
    })

    const texts: string[] = []
    const observer = new MutationObserver(() => {
      texts.push(screen.getByRole('status').textContent)
    })
    observer.observe(screen.getByRole('status'), {
      childList: true,
      characterData: true,
      subtree: true,
    })
    await user.click(copy)
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(message)
    })
    observer.disconnect()
    // Passou por vazio antes de voltar ao texto: o leitor de tela anuncia de novo.
    expect(texts).toContain('')
    expect(texts.at(-1)).toBe(message)
  })

  it('apagar pede confirmação e só então envia o DELETE', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          { method: 'DELETE', path: PATH.items, respond: { status: 200, body: [{ id: 'd' }] } },
        ],
      }),
    )
    renderPage(fetch)
    await screen.findByRole('heading', { name: /^Museu,/ })
    await user.click(screen.getByRole('button', { name: 'Apagar Museu' }))
    const dialog = await screen.findByRole('dialog', { name: 'Apagar este item?' })
    expect(count(fetch, `DELETE ${PATH.items}`)).toBe(0)

    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => {
      expect(count(fetch, `DELETE ${PATH.items}`)).toBe(1)
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Museu foi apagado do roteiro.')
  })

  it('cancelar a confirmação não apaga nada', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes())
    renderPage(fetch)
    await screen.findByRole('heading', { name: /^Museu,/ })
    await user.click(screen.getByRole('button', { name: 'Apagar Museu' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(calledRoutes(fetch).some((call) => call.startsWith('DELETE'))).toBe(false)
  })

  it('editar leva para a tela do item', async () => {
    const user = userEvent.setup()
    const { router } = renderPage(fakeFetch(routes()))
    await screen.findByRole('heading', { name: /^Museu,/ })
    await user.click(screen.getByRole('link', { name: 'Editar Museu' }))
    expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/roteiro/d`)
  })
})

describe('TripItineraryPage: leitor (viewer)', () => {
  it('vê o roteiro, sem botões de escrita nem links de adicionar', async () => {
    renderPage(fakeFetch(routes({ role: 'viewer' })))
    await screen.findByRole('heading', { name: /^Museu,/ })
    expect(screen.queryByRole('link', { name: /Adicionar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mover/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Apagar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Editar/ })).not.toBeInTheDocument()
    // Continua podendo abrir no Maps e copiar o código.
    expect(screen.getAllByRole('link', { name: /Abrir no Maps/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /^Copiar/ })).toBeInTheDocument()
    expect(screen.getAllByText('Nada planejado').length).toBeGreaterThan(0)
  })

  it('roteiro vazio explica o papel de leitor, sem CTA', async () => {
    renderPage(fakeFetch(routes({ role: 'viewer', items: [] })))
    expect(await screen.findByText(/quando o dono ou um editor montar/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Adicionar/ })).not.toBeInTheDocument()
  })
})
