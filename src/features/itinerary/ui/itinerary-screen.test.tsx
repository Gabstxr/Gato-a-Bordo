import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
  kind_label: null,
  place_id: null,
  location_text: 'Rua A',
  booking_ref: null,
  notes: null,
  position: 3,
  created_at: '2026-11-01T10:00:00Z',
}

const OUTSIDE = { ...EXISTING, id: 'i2', day: '2026-12-05', title: 'Jantar antigo' }
const LATER = {
  ...EXISTING,
  id: 'i3',
  title: 'Jantar',
  starts_at_time: '19:00:00',
  ends_at_time: null,
  position: 4,
}

const REORDER_PATH = '/rest/v1/rpc/reorder_itinerary_day'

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
    { method: 'GET', path: PATH.items, respond: { status: 200, body: [EXISTING, LATER, OUTSIDE] } },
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
      points={null}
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

  it('"Criar lugar novo" abre um modal, salva o lugar e já o escolhe no item', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.places, respond: { status: 201, body: [{ id: 'p9' }] } },
    ])
    await user.click(await screen.findByRole('button', { name: 'Criar lugar novo' }))
    const dialog = screen.getByRole('dialog', { name: 'Lugar novo' })
    expect(dialog).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nome'), 'Feira da Ladra')
    await user.click(screen.getByRole('button', { name: 'Salvar lugar' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(bodyOf(fetch, `POST ${PATH.places}`)).toMatchObject({
      trip_id: TRIP_ID,
      name: 'Feira da Ladra',
    })
    const select = screen.getByLabelText(/Lugar salvo/)
    expect(select).toHaveValue('p9')
    expect(screen.getByRole('option', { name: 'Feira da Ladra' })).toBeInTheDocument()
    // Continua no formulário do item (nada foi enviado ao roteiro).
    expect(router.state.location.pathname).toBe(`${LIST_PATH}/novo`)
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
  })

  it('horário que bate com outro item do dia mostra aviso, sem impedir de salvar', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes(), { search: '?dia=2026-11-17' })
    const start = await screen.findByLabelText(/Início/)
    await user.type(start, '09:30')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Este horário bate com “Museu” (09:00–10:00).',
    )
    expect(screen.getByRole('button', { name: 'Adicionar ao roteiro' })).toBeEnabled()

    fireEvent.change(start, { target: { value: '10:00' } })
    await waitFor(() => {
      expect(screen.queryByText(/Este horário bate com/)).not.toBeInTheDocument()
    })
  })

  it('modal de lugar: sem nome não envia; Cancelar fecha sem criar', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(baseRoutes())
    await user.click(await screen.findByRole('button', { name: 'Criar lugar novo' }))
    await user.click(screen.getByRole('button', { name: 'Salvar lugar' }))
    expect(await screen.findByText('Digite o nome do lugar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.places}`)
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
      kind_label: null,
      starts_at_time: null,
      ends_at_time: null,
      place_id: null,
      location_text: null,
      booking_ref: null,
      notes: null,
    })
  })

  it('"Novo tipo…" abre um modal pequeno; o tipo criado já fica escolhido e é gravado', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Show no Coliseu')
    const select = screen.getByLabelText<HTMLSelectElement>('Tipo')
    await user.selectOptions(select, 'Novo tipo…')
    const dialog = await screen.findByRole('dialog', { name: 'Tipo novo' })
    // O select não fica em "Novo tipo…" enquanto o modal está aberto.
    expect(select).toHaveValue('activity')
    expect(within(dialog).getByLabelText('Nome do tipo')).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Criar tipo' }))
    expect(within(dialog).getByText('Dê um nome ao tipo.')).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Nome do tipo'), '  Show ')
    await user.click(within(dialog).getByRole('button', { name: 'Criar tipo' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(select).toHaveValue('custom:Show')
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)

    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.items}`)
    })
    expect(bodyOf(fetch, `POST ${PATH.items}`)).toMatchObject({ kind: 'other', kind_label: 'Show' })
  })

  it('modal de tipo: Cancelar mantém o tipo; nome igual a um tipo fixo escolhe o fixo', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    const select = await screen.findByLabelText<HTMLSelectElement>('Tipo')
    await user.selectOptions(select, 'transport')
    await user.selectOptions(select, 'Novo tipo…')
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(select).toHaveValue('transport')

    await user.selectOptions(select, 'Novo tipo…')
    const dialog = await screen.findByRole('dialog', { name: 'Tipo novo' })
    await user.type(within(dialog).getByLabelText('Nome do tipo'), 'refeição')
    await user.click(within(dialog).getByRole('button', { name: 'Criar tipo' }))
    expect(select).toHaveValue('meal')
    expect(within(select).queryByRole('group')).not.toBeInTheDocument()
  })

  it('tipos já criados na viagem aparecem no select e podem ser reusados', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      {
        method: 'GET',
        path: PATH.items,
        respond: { status: 200, body: [{ ...EXISTING, kind: 'other', kind_label: 'Mergulho' }] },
      },
      ...baseRoutes().slice(1),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Mergulho na costa')
    const group = screen.getByRole('group', { name: 'Criados nesta viagem' })
    expect(group).toHaveTextContent('Mergulho')
    await user.selectOptions(screen.getByLabelText('Tipo'), 'Mergulho')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.items}`)
    })
    expect(bodyOf(fetch, `POST ${PATH.items}`)).toMatchObject({
      kind: 'other',
      kind_label: 'Mergulho',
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
    expect(await screen.findByText('Escolha o início antes do fim.')).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
  })

  it('fim igual ao início mostra o erro no campo e não envia', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Título'), 'Voo')
    await user.type(screen.getByLabelText(/Início/), '10:00')
    await user.type(screen.getByLabelText(/Fim/), '10:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    expect(await screen.findByText('O fim precisa ser diferente do início.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Fim/)).toHaveAttribute('aria-invalid', 'true')
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
  })

  it('mudar o início leva o fim junto, mantendo a duração; mudar o fim muda a duração', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    const start = await screen.findByLabelText(/Início/)
    const end = screen.getByLabelText(/Fim/)
    await user.type(start, '10:00')
    await user.type(end, '11:00')

    await user.clear(start)
    await user.type(start, '12:00')
    expect(end).toHaveValue('13:00')
    expect(screen.getByText('Duração: 1 h')).toBeInTheDocument()

    await user.clear(end)
    await user.type(end, '14:30')
    await user.clear(start)
    await user.type(start, '9')
    await user.tab()
    expect(start).toHaveValue('09:00')
    expect(end).toHaveValue('11:30')
  })

  it('atalhos de duração só aparecem com início e preenchem o fim', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    await screen.findByLabelText('Título')
    expect(screen.queryByRole('button', { name: '2 h' })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Início/)).not.toHaveAttribute('step')

    await user.type(screen.getByLabelText(/Início/), '15:00')
    await user.click(screen.getByRole('button', { name: '2 h' }))
    expect(screen.getByLabelText(/Fim/)).toHaveValue('17:00')
    expect(screen.getByText('Duração: 2 h')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '30 min' }))
    expect(screen.getByLabelText(/Fim/)).toHaveValue('15:30')
    expect(screen.getByText('Duração: 30 min')).toBeInTheDocument()
  })

  it('atalho que passa da meia-noite vira o dia e avisa', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    await user.type(await screen.findByLabelText(/Início/), '23:00')
    await user.click(screen.getByRole('button', { name: '2 h' }))
    expect(screen.getByLabelText(/Fim/)).toHaveValue('01:00')
    expect(screen.getByText(/termina no dia seguinte/)).toBeInTheDocument()
  })

  it('"Limpar horário" zera início e fim e esconde os atalhos', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    await user.type(await screen.findByLabelText(/Início/), '10:00')
    await user.click(screen.getByRole('button', { name: '1 h' }))
    await user.click(screen.getByRole('button', { name: 'Limpar horário' }))
    expect(screen.getByLabelText(/Início/)).toHaveValue('')
    expect(screen.getByLabelText(/Fim/)).toHaveValue('')
    expect(screen.queryByRole('button', { name: 'Limpar horário' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '1 h' })).not.toBeInTheDocument()
  })

  it('item novo com horário entra na ordem cronológica do dia (corpo da RPC)', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
        { method: 'POST', path: REORDER_PATH, respond: { status: 204 } },
      ],
      { search: '?dia=2026-11-17' },
    )
    await user.type(await screen.findByLabelText('Título'), 'Almoço')
    await user.type(screen.getByLabelText(/Início/), '12:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(bodyOf(fetch, `POST ${REORDER_PATH}`)).toEqual({
      p_trip_id: TRIP_ID,
      p_day: '2026-11-17',
      p_item_ids: ['i1', 'novo', 'i3'],
    })
  })

  it('item novo que já cai no fim da ordem, ou sem horário, não chama a RPC', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
        { method: 'POST', path: REORDER_PATH, respond: { status: 204 } },
      ],
      { search: '?dia=2026-11-17' },
    )
    await user.type(await screen.findByLabelText('Título'), 'Ceia')
    await user.type(screen.getByLabelText(/Início/), '22:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(calledRoutes(fetch)).not.toContain(`POST ${REORDER_PATH}`)
  })

  it('se a RPC de ordem falha, o item continua salvo e o fluxo segue para a lista', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.items, respond: { status: 201, body: [{ id: 'novo' }] } },
        {
          method: 'POST',
          path: REORDER_PATH,
          respond: { status: 400, body: { code: 'P0001', message: 'itinerary_reorder_mismatch' } },
        },
      ],
      { search: '?dia=2026-11-17' },
    )
    await user.type(await screen.findByLabelText('Título'), 'Almoço')
    await user.type(screen.getByLabelText(/Início/), '12:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(calledRoutes(fetch)).toContain(`POST ${REORDER_PATH}`)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('título vazio mostra o erro e não envia', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(baseRoutes())
    await user.click(await screen.findByRole('button', { name: 'Adicionar ao roteiro' }))
    expect(await screen.findByText('Digite o título.')).toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.items}`)
    // O primeiro campo com erro recebe o foco (e a tela rola até ele).
    expect(screen.getByLabelText('Título')).toHaveFocus()
  })

  it('erro só no fim leva o foco ao fim, não ao topo', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    await user.type(await screen.findByLabelText('Título'), 'Museu')
    await user.type(screen.getByLabelText(/Fim/), '10:00')
    await user.click(screen.getByRole('button', { name: 'Adicionar ao roteiro' }))
    expect(await screen.findByText('Escolha o início antes do fim.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Fim/)).toHaveFocus()
  })

  it('lugar escolhido com título vazio vira o título; trocar acompanha, título digitado fica', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes())
    const title = await screen.findByLabelText('Título')
    const place = screen.getByLabelText(/Lugar salvo/)
    await user.selectOptions(place, 'p1')
    expect(title).toHaveValue('Pastelaria Central')
    await user.selectOptions(place, '')
    expect(title).toHaveValue('')

    await user.type(title, 'Lanche')
    await user.selectOptions(place, 'p1')
    expect(title).toHaveValue('Lanche')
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
      kind_label: null,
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

  it('editar o horário reposiciona o item no dia (corpo da RPC)', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'PATCH', path: PATH.items, respond: { status: 200, body: [{ id: 'i1' }] } },
        { method: 'POST', path: REORDER_PATH, respond: { status: 204 } },
      ],
      { itemId: 'i1' },
    )
    const start = await screen.findByLabelText(/Início/)
    await user.clear(start)
    await user.type(start, '20:00')
    await user.clear(screen.getByLabelText(/Fim/))
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(bodyOf(fetch, `POST ${REORDER_PATH}`)).toEqual({
      p_trip_id: TRIP_ID,
      p_day: '2026-11-17',
      p_item_ids: ['i3', 'i1'],
    })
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
