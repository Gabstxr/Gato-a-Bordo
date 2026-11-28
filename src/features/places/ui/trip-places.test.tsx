import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { TripPlacesPage } from '@/pages/trip-places-page'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const PATH = { places: '/rest/v1/trip_places', members: '/rest/v1/trip_members' }

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Lisboa',
  destination: 'Lisboa',
  startDate: '2026-11-01',
  endDate: '2026-11-20',
  currency: 'BRL',
  budgetCents: null,
}

type Role = 'owner' | 'editor' | 'viewer'

function row(overrides: Record<string, unknown> & { id: string; name: string }) {
  return {
    trip_id: TRIP_ID,
    category: 'other',
    address: null,
    area: null,
    google_place_id: null,
    lat: null,
    lng: null,
    notes: null,
    visited_at: null,
    created_at: '2026-11-01T10:00:00Z',
    ...overrides,
  }
}

const PLACES = [
  row({
    id: 'p1',
    name: 'Time Out Market',
    category: 'food',
    area: 'Cais do Sodré',
    address: 'Av. 24 de Julho, Lisboa',
    google_place_id: 'g-market',
    notes: 'Ir cedo',
  }),
  row({
    id: 'p2',
    name: 'Museu do Fado',
    category: 'museum',
    area: 'Alfama',
    visited_at: '2026-11-05T12:00:00Z',
  }),
  row({ id: 'p3', name: 'Miradouro da Graça', category: 'viewpoint', area: 'Alfama' }),
  row({ id: 'p4', name: 'Pastéis de Belém', category: 'food' }),
]

function routes({
  role = 'owner',
  places = PLACES,
  writes = [],
}: { role?: Role; places?: unknown[]; writes?: FakeRoute[] } = {}): FakeRoute[] {
  return [
    { method: 'GET', path: PATH.places, respond: { status: 200, body: places } },
    { method: 'GET', path: PATH.members, respond: { status: 200, body: { role } } },
    ...writes,
  ]
}

function renderPage(fetch: typeof globalThis.fetch, isExample = false) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip: TRIP, isExample }} />,
        children: [
          { path: 'lugares', element: <TripPlacesPage /> },
          { path: 'lugares/novo', element: <p>Novo lugar</p> },
          { path: 'lugares/:placeId', element: <p>Editar lugar</p> },
        ],
      },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/lugares`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { router }
}

function bodyOf(fetch: ReturnType<typeof fakeFetch>, route: string): unknown {
  const index = calledRoutes(fetch).indexOf(route)
  const body = fetch.mock.calls[index]?.[1]?.body
  return typeof body === 'string' ? JSON.parse(body) : undefined
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripPlacesPage: estados', () => {
  it('mostra o carregando e depois os lugares agrupados por área, com "Outros lugares" no fim', async () => {
    renderPage(fakeFetch(routes()))
    expect(screen.getByText('Carregando os lugares…')).toBeInTheDocument()

    await screen.findByRole('heading', { level: 3, name: 'Alfama' })
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Alfama', 'Cais do Sodré', 'Outros lugares'])

    const alfama = screen.getByRole('region', { name: 'Alfama' })
    const names = within(alfama)
      .getAllByRole('heading', { level: 4 })
      .map((h) => h.textContent)
    expect(names).toEqual(['Miradouro da Graça', 'Museu do Fado'])
  })

  it('cada lugar mostra categoria em português, endereço, observações e link do Maps', async () => {
    renderPage(fakeFetch(routes()))
    const market = (await screen.findByRole('heading', { name: 'Time Out Market' })).closest('li')
    expect(market).not.toBeNull()
    if (!market) return
    expect(within(market).getByText('Comer e beber')).toBeInTheDocument()
    expect(within(market).getByText('Av. 24 de Julho, Lisboa')).toBeInTheDocument()
    expect(within(market).getByText('Ir cedo')).toBeInTheDocument()
    const link = within(market).getByRole('link', { name: /Abrir no Maps/ })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(link).toHaveAccessibleName(/abre em nova aba/)
    expect(link.getAttribute('href')).toContain('query_place_id=g-market')
  })

  it('vazio: EmptyState com o botão "Adicionar lugar"', async () => {
    renderPage(fakeFetch(routes({ places: [] })))
    expect(
      await screen.findByRole('heading', { name: 'Nenhum lugar na lista ainda' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Adicionar lugar' })).toHaveAttribute(
      'href',
      '/viagens/' + TRIP_ID + '/lugares/novo',
    )
  })

  it('erro: mostra a mensagem e "Tentar de novo" refaz a busca', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      { method: 'GET', path: PATH.places, respond: { status: 500, body: {} } },
    ])
    renderPage(fetch)
    expect(await screen.findByText('Não conseguimos carregar os lugares')).toBeInTheDocument()
    const before = calledRoutes(fetch).length
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => {
      expect(calledRoutes(fetch).length).toBeGreaterThan(before)
    })
  })

  it('exemplo: explica a aba sem buscar dados', () => {
    const fetch = fakeFetch([])
    renderPage(fetch, true)
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam os lugares da viagem' }),
    ).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('TripPlacesPage: filtros', () => {
  it('filtra por visitado e por categoria', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    await screen.findByRole('heading', { name: 'Museu do Fado' })

    await user.click(screen.getByRole('button', { name: 'Visitados' }))
    expect(screen.getByRole('button', { name: 'Visitados' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('heading', { name: 'Museu do Fado' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Time Out Market' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'A visitar' }))
    expect(screen.queryByRole('heading', { name: 'Museu do Fado' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Time Out Market' })).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Categoria'), 'viewpoint')
    expect(screen.getByRole('heading', { name: 'Miradouro da Graça' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Time Out Market' })).not.toBeInTheDocument()
  })

  it('sem resultados, oferece limpar os filtros', async () => {
    const user = userEvent.setup()
    renderPage(fakeFetch(routes()))
    await screen.findByRole('heading', { name: 'Museu do Fado' })
    await user.selectOptions(screen.getByLabelText('Categoria'), 'lodging')
    expect(screen.getByText('Nenhum lugar com esses filtros.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(screen.getByRole('heading', { name: 'Museu do Fado' })).toBeInTheDocument()
  })
})

describe('TripPlacesPage: ações', () => {
  it('marcar como visitado envia o PATCH com visited_at e recarrega', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p3' }] } },
        ],
      }),
    )
    renderPage(fetch)
    const card = (await screen.findByRole('heading', { name: 'Miradouro da Graça' })).closest('li')
    if (!card) throw new Error('card não encontrado')
    const button = within(card).getByRole('button', { name: /^Visitado:/ })
    expect(button).toHaveAttribute('aria-pressed', 'false')

    const gets = calledRoutes(fetch).filter((call) => call === `GET ${PATH.places}`).length
    await user.click(button)

    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`PATCH ${PATH.places}`)
    })
    const body = bodyOf(fetch, `PATCH ${PATH.places}`)
    expect(body).toMatchObject({ visited_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) })
    await waitFor(() => {
      expect(calledRoutes(fetch).filter((call) => call === `GET ${PATH.places}`).length).toBe(
        gets + 1,
      )
    })
    expect(screen.getByText('Miradouro da Graça marcado como visitado.')).toBeInTheDocument()
  })

  it('enquanto a lista recarrega, o botão fica ocupado e um segundo clique não manda outro PATCH', async () => {
    const user = userEvent.setup()
    const base = fakeFetch(
      routes({
        writes: [
          { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p3' }] } },
        ],
      }),
    )
    // As leituras depois da primeira ficam presas até `release`: simula a recarga lenta.
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let reads = 0
    const gated: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const isRead =
        (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase() ===
          'GET' && url.pathname.includes(PATH.places)
      if (isRead && ++reads > 1) await gate
      return base(input, init)
    }
    renderPage(gated)
    const card = (await screen.findByRole('heading', { name: 'Miradouro da Graça' })).closest('li')
    if (!card) throw new Error('card não encontrado')
    const button = within(card).getByRole('button', { name: /^Visitado:/ })

    await user.click(button)
    await waitFor(() => {
      expect(calledRoutes(base).filter((call) => call === `PATCH ${PATH.places}`)).toHaveLength(1)
    })
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-disabled', 'true')
    })
    await user.click(button)
    expect(calledRoutes(base).filter((call) => call === `PATCH ${PATH.places}`)).toHaveLength(1)

    release()
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-disabled', 'false')
    })
  })

  it('apagar o último lugar anuncia o resultado e leva o foco ao estado vazio', async () => {
    const user = userEvent.setup()
    const only = [PLACES[2]]
    const withPlace = fakeFetch(
      routes({
        places: only,
        writes: [
          { method: 'DELETE', path: PATH.places, respond: { status: 200, body: [{ id: 'p3' }] } },
        ],
      }),
    )
    const empty = fakeFetch(routes({ places: [] }))
    let deleted = false
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const method = (
        init?.method ?? (input instanceof Request ? input.method : 'GET')
      ).toUpperCase()
      if (method === 'DELETE') {
        const response = await withPlace(input, init)
        deleted = true
        return response
      }
      return (deleted ? empty : withPlace)(input, init)
    }
    renderPage(fetch)
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })
    await user.click(screen.getByRole('button', { name: 'Apagar Miradouro da Graça' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))

    const title = await screen.findByRole('heading', { name: 'Nenhum lugar na lista ainda' })
    expect(screen.getByRole('status')).toHaveTextContent('Miradouro da Graça foi apagado da lista.')
    await waitFor(() => {
      expect(title.closest('[tabindex="-1"]')).toHaveFocus()
    })
  })

  it('desmarcar um visitado envia visited_at null', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p2' }] } },
        ],
      }),
    )
    renderPage(fetch)
    const card = (await screen.findByRole('heading', { name: 'Museu do Fado' })).closest('li')
    if (!card) throw new Error('card não encontrado')
    const button = within(card).getByRole('button', { name: /^Visitado:/ })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    await user.click(button)
    await waitFor(() => {
      expect(bodyOf(fetch, `PATCH ${PATH.places}`)).toEqual({ visited_at: null })
    })
  })

  it('falha ao marcar mostra a mensagem de erro', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          {
            method: 'PATCH',
            path: PATH.places,
            respond: { status: 403, body: { code: '42501', message: 'permission denied' } },
          },
        ],
      }),
    )
    renderPage(fetch)
    const card = (await screen.findByRole('heading', { name: 'Miradouro da Graça' })).closest('li')
    if (!card) throw new Error('card não encontrado')
    await user.click(within(card).getByRole('button', { name: /^Visitado:/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/não tem permissão/)
  })

  it('apagar pede confirmação e só então envia o DELETE', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(
      routes({
        writes: [
          { method: 'DELETE', path: PATH.places, respond: { status: 200, body: [{ id: 'p3' }] } },
        ],
      }),
    )
    renderPage(fetch)
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })

    await user.click(screen.getByRole('button', { name: 'Apagar Miradouro da Graça' }))
    const dialog = await screen.findByRole('dialog', { name: 'Apagar este lugar?' })
    expect(calledRoutes(fetch)).not.toContain(`DELETE ${PATH.places}`)

    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`DELETE ${PATH.places}`)
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('cancelar a confirmação não apaga nada', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch(routes())
    renderPage(fetch)
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })
    await user.click(screen.getByRole('button', { name: 'Apagar Miradouro da Graça' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(calledRoutes(fetch).some((call) => call.startsWith('DELETE'))).toBe(false)
  })

  it('falha ao apagar mostra o erro dentro do diálogo, que continua aberto', async () => {
    const user = userEvent.setup()
    renderPage(
      fakeFetch(
        routes({
          writes: [{ method: 'DELETE', path: PATH.places, respond: { status: 200, body: [] } }],
        }),
      ),
    )
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })
    await user.click(screen.getByRole('button', { name: 'Apagar Miradouro da Graça' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/sumiu/)
  })

  it('editar leva para a tela do lugar', async () => {
    const user = userEvent.setup()
    const { router } = renderPage(fakeFetch(routes()))
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })
    await user.click(screen.getByRole('link', { name: 'Editar Miradouro da Graça' }))
    expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/lugares/p3`)
  })
})

describe('TripPlacesPage: leitor (viewer)', () => {
  it('vê a lista, sem botões de escrita nem "Adicionar lugar"', async () => {
    renderPage(fakeFetch(routes({ role: 'viewer' })))
    await screen.findByRole('heading', { name: 'Miradouro da Graça' })
    expect(screen.queryByRole('link', { name: 'Adicionar lugar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Visitado:/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Apagar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Editar/ })).not.toBeInTheDocument()
    // Continua podendo abrir no Maps e ver o que já foi visitado.
    expect(screen.getAllByRole('link', { name: /Abrir no Maps/ }).length).toBeGreaterThan(0)
    expect(screen.getByText('Visitado')).toBeInTheDocument()
  })

  it('lista vazia explica o papel de leitor, sem CTA', async () => {
    renderPage(fakeFetch(routes({ role: 'viewer', places: [] })))
    expect(await screen.findByText(/quando o dono ou um editor salvar/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Adicionar lugar' })).not.toBeInTheDocument()
  })
})
