import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { ItineraryScreen } from './itinerary-screen'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const LIST_PATH = `/viagens/${TRIP_ID}/roteiro`
const PATH = {
  items: '/rest/v1/itinerary_items',
  places: '/rest/v1/trip_places',
  members: '/rest/v1/trip_members',
}

const EXISTING = {
  id: 'i1',
  trip_id: TRIP_ID,
  day: '2026-11-17',
  starts_at_time: '09:00:00',
  ends_at_time: '10:00:00',
  title: 'Museu',
  kind: 'activity',
  place_id: null,
  location_text: 'Rua A',
  booking_ref: null,
  notes: null,
  position: 3,
  created_at: '2026-11-01T10:00:00Z',
}

const OUTSIDE = { ...EXISTING, id: 'i2', day: '2026-12-05', title: 'Jantar antigo' }

const PLACES = [
  {
    id: 'p1',
    trip_id: TRIP_ID,
    name: 'Pastelaria Central',
    category: 'food',
    address: null,
    area: null,
    google_place_id: null,
    lat: null,
    lng: null,
    notes: null,
    visited_at: null,
    created_at: '2026-11-01T10:00:00Z',
  },
]

function baseRoutes(role: 'owner' | 'viewer' = 'owner'): FakeRoute[] {
  return [
    { method: 'GET', path: PATH.items, respond: { status: 200, body: [EXISTING, OUTSIDE] } },
    { method: 'GET', path: PATH.places, respond: { status: 200, body: PLACES } },
    { method: 'GET', path: PATH.members, respond: { status: 200, body: { role } } },
  ]
}

function renderScreen(
  routes: readonly FakeRoute[],
  { itemId, search = '' }: { itemId?: string; search?: string } = {},
) {
  const fetch = fakeFetch(routes)
  const screenElement = (
    <ItineraryScreen
      tripId={TRIP_ID}
      startDate="2026-11-16"
      endDate="2026-11-18"
      isExample={false}
      itemId={itemId}
    />
  )
  const router = createMemoryRouter(
    [
      { path: 'viagens/:tripId/roteiro/novo', element: screenElement },
      { path: 'viagens/:tripId/roteiro/:itemId', element: screenElement },
      { path: 'viagens/:tripId/roteiro', element: <p>Lista do roteiro</p> },
    ],
    { initialEntries: [`${LIST_PATH}/${itemId ?? 'novo'}${search}`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { fetch, router }
}

function bodyOf(fetch: ReturnType<typeof fakeFetch>, route: string): Record<string, unknown> {
  const index = calledRoutes(fetch).indexOf(route)
  const body = fetch.mock.calls[index]?.[1]?.body
  const parsed: unknown = typeof body === 'string' ? JSON.parse(body) : undefined
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('corpo ausente')
  }
  return Object.fromEntries(Object.entries(parsed))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ItineraryScreen: novo item', () => {
  it('o dia vem de ?dia= e o seletor lista os dias da viagem', async () => {
    renderScreen(baseRoutes(), { search: '?dia=2026-11-18' })
    const select = await screen.findByLabelText('Dia')
    expect(select).toHaveValue('2026-11-18')
    const labels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(labels).toEqual(['Dia 1 · 16/11', 'Dia 2 · 17/11', 'Dia 3 · 18/11'])
  })

  it('?dia= fora da viagem ou inválido cai no primeiro dia', async () => {
    renderScreen(baseRoutes(), { search: '?dia=2030-01-01' })
    expect(await screen.findByLabelText('Dia')).toHaveValue('2026-11-16')
  })

  it('oferece o link "Salvar um lugar novo" para a aba Lugares', async () => {
    renderScreen(baseRoutes())
    expect(await screen.findByRole('link', { name: 'Salvar um lugar novo' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/lugares/novo`,
    )
  })

  it('cria só com título e dia; o corpo não tem position, created_by, id nem datas', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
      ],
      { search: '?dia=2026-11-17' },
    )
    await user.type(await screen.findByLabelText('Título'), '  Voo para Lisboa ')
    await user.selectOptions(screen.getByLabelText('Tipo'), 'transport')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(router.state.location.hash).toBe('#dia-2026-11-17')
    expect(bodyOf(fetch, `POST ${PATH.items}`)).toEqual({
      trip_id: TRIP_ID,
      day: '2026-11-17',
      title: 'Voo para Lisboa',
      kind: 'transport',
      starts_at_time: null,
      ends_at_time: null,
      place_id: null,
      location_text: null,
      booking_ref: null,
      notes: null,
    })
  })

  it('manda horários HH:MM, endereço, reserva e observações', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Voo')
    await user.type(screen.getByLabelText(/Início/), '22:00')
    await user.type(screen.getByLabelText(/Fim/), '06:15')
    expect(screen.getByText(/termina no dia seguinte/)).toBeInTheDocument()
    await user.type(screen.getByLabelText(/Endereço ou local/), 'Aeroporto')
    await user.type(screen.getByLabelText(/Código da reserva/), 'ABC123')
    await user.type(screen.getByLabelText(/Observações/), 'Chegar cedo')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.items}`)
    })
    expect(bodyOf(fetch, `POST ${PATH.items}`)).toMatchObject({
      starts_at_time: '22:00',
      ends_at_time: '06:15',
      location_text: 'Aeroporto',
      booking_ref: 'ABC123',
      notes: 'Chegar cedo',
    })
  })

  it('fim sem início mostra o erro no campo e não envia', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Voo')
    await user.type(screen.getByLabelText(/Fim/), '10:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    const field = await screen.findByLabelText(/Fim/)
    expect(await screen.findByText('Informe o início para definir o fim.')).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
  })

  it('título vazio mostra o erro e não envia', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(baseRoutes())
    await user.click(await screen.findByRole('button', { name: 'Adicionar ao roteiro' }))
    expect(await screen.findByText('Informe o título.')).toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
  })

  it('escolher um lugar salvo esconde o endereço e manda location_text null', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Café')
    await user.type(screen.getByLabelText(/Endereço ou local/), 'Rua digitada')
    await user.selectOptions(screen.getByLabelText(/Lugar salvo/), 'p1')
    expect(screen.queryByLabelText(/Endereço ou local/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.items}`)
    })
    expect(bodyOf(fetch, `POST ${PATH.items}`)).toMatchObject({
      place_id: 'p1',
      location_text: null,
    })
  })

  it('traduz day_out_of_trip e mantém o formulário', async () => {
    const user = userEvent.setup()
    renderScreen([
      ...baseRoutes(),
      {
        method: 'POST',
        path: PATH.items,
        respond: { status: 400, body: { code: 'P0001', message: 'itinerary_day_out_of_trip' } },
      },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Café')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Escolha um dia dentro das datas da viagem.',
    )
    expect(screen.getByLabelText('Título')).toHaveValue('Café')
  })

  it('erro de rede mostra a mensagem própria', async () => {
    const user = userEvent.setup()
    renderScreen([...baseRoutes(), { method: 'POST', path: PATH.items, respond: 'network-error' }])
    await user.type(await screen.findByLabelText('Título'), 'Café')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/conexão/)
  })
})

describe('ItineraryScreen: editar item', () => {
  it('preenche o formulário e manda PATCH sem position nem trip_id ao trocar o dia', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'PATCH', path: PATH.items, respond: { status: 200, body: [{ id: 'i1' }] } },
      ],
      { itemId: 'i1' },
    )
    expect(await screen.findByLabelText('Título')).toHaveValue('Museu')
    expect(screen.getByLabelText(/Início/)).toHaveValue('09:00')
    expect(screen.getByLabelText(/Fim/)).toHaveValue('10:00')
    expect(screen.getByLabelText(/Endereço ou local/)).toHaveValue('Rua A')

    await user.selectOptions(screen.getByLabelText('Dia'), '2026-11-18')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(router.state.location.hash).toBe('#dia-2026-11-18')
    const body = bodyOf(fetch, `PATCH ${PATH.items}`)
    expect(body).toEqual({
      day: '2026-11-18',
      title: 'Museu',
      kind: 'activity',
      starts_at_time: '09:00',
      ends_at_time: '10:00',
      place_id: null,
      location_text: 'Rua A',
      booking_ref: null,
      notes: null,
    })
    expect(body).not.toHaveProperty('position')
    expect(body).not.toHaveProperty('trip_id')
  })

  it('item fora das datas: o dia atual aparece marcado e dá para trocar por um dia válido', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'PATCH', path: PATH.items, respond: { status: 200, body: [{ id: 'i2' }] } },
      ],
      { itemId: 'i2' },
    )
    const select = await screen.findByLabelText('Dia')
    expect(select).toHaveValue('2026-12-05')
    const labels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(labels).toContain('05/12/2026 (fora das datas)')
    await user.selectOptions(select, '2026-11-16')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => {
      expect(bodyOf(fetch, `PATCH ${PATH.items}`)).toMatchObject({ day: '2026-11-16' })
    })
  })

  it('item inexistente mostra o aviso com volta ao roteiro', async () => {
    renderScreen(baseRoutes(), { itemId: 'nao-existe' })
    expect(await screen.findByRole('heading', { name: 'Item não encontrado' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar ao roteiro' })).toHaveAttribute(
      'href',
      LIST_PATH,
    )
  })
})

describe('ItineraryScreen: leitor (viewer)', () => {
  it('novo: mostra o aviso de permissão, sem formulário', async () => {
    renderScreen(baseRoutes('viewer'))
    expect(
      await screen.findByRole('heading', { name: 'Só dono e editores montam o roteiro' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument()
  })

  it('editar: também mostra o aviso de permissão', async () => {
    renderScreen(baseRoutes('viewer'), { itemId: 'i1' })
    expect(
      await screen.findByRole('heading', { name: 'Só dono e editores montam o roteiro' }),
    ).toBeInTheDocument()
  })
})
