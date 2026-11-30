import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { PointsOfInterestService } from '@/lib/google-places'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'
import { fakePointsOfInterest, FAKE_POINT_DETAILS } from '@/test/fake-places'

import { PlaceScreen } from './place-screen'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const LIST_PATH = `/viagens/${TRIP_ID}/lugares`
const PATH = { places: '/rest/v1/trip_places', members: '/rest/v1/trip_members' }

const EXISTING = {
  id: 'p1',
  trip_id: TRIP_ID,
  name: 'Time Out Market',
  category: 'food',
  address: 'Av. 24 de Julho',
  area: 'Cais do Sodré',
  google_place_id: 'g-market',
  lat: 38.7,
  lng: -9.1,
  notes: 'Ir cedo',
  visited_at: null,
  created_at: '2026-11-01T10:00:00Z',
}

function baseRoutes(role: 'owner' | 'viewer' = 'owner'): FakeRoute[] {
  return [
    { method: 'GET', path: PATH.places, respond: { status: 200, body: [EXISTING] } },
    { method: 'GET', path: PATH.members, respond: { status: 200, body: { role } } },
  ]
}

function renderScreen(
  routes: readonly FakeRoute[],
  {
    points,
    placeId,
    destination,
  }: { points?: PointsOfInterestService | null; placeId?: string; destination?: string } = {},
) {
  const fetch = fakeFetch(routes)
  const screenElement = (
    <PlaceScreen
      tripId={TRIP_ID}
      isExample={false}
      placeId={placeId}
      destination={destination}
      points={points ?? null}
    />
  )
  const router = createMemoryRouter(
    [
      { path: 'viagens/:tripId/lugares/novo', element: screenElement },
      { path: 'viagens/:tripId/lugares/:placeId', element: screenElement },
      { path: 'viagens/:tripId/lugares', element: <p>Lista de lugares</p> },
    ],
    { initialEntries: [`${LIST_PATH}/${placeId ?? 'novo'}`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { fetch, router }
}

function insertBody(fetch: ReturnType<typeof fakeFetch>): unknown {
  const index = calledRoutes(fetch).indexOf(`POST ${PATH.places}`)
  const body = fetch.mock.calls[index]?.[1]?.body
  return typeof body === 'string' ? JSON.parse(body) : undefined
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PlaceScreen: manual (sem o serviço do Google)', () => {
  it('não mostra a busca e cria o lugar só com o nome', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.places, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Nome'), '  Pastéis de Belém ')
    expect(screen.queryByRole('combobox', { name: 'Buscar no Google' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Categoria'), 'food')
    await user.type(screen.getByLabelText(/Bairro ou cidade/), 'Belém')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    // Salvar não pergunta "Sair sem salvar?", mesmo com o formulário alterado.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(insertBody(fetch)).toEqual(
      expect.objectContaining({
        trip_id: TRIP_ID,
        name: 'Pastéis de Belém',
        category: 'food',
        area: 'Belém',
        address: null,
        google_place_id: null,
        lat: null,
        lng: null,
        notes: null,
      }),
    )
  })

  it('cancelar com alterações pergunta antes de sair', async () => {
    const user = userEvent.setup()
    const { router } = renderScreen(baseRoutes())
    await user.type(await screen.findByLabelText('Nome'), 'Mirante')
    await user.click(screen.getByRole('link', { name: 'Cancelar' }))

    expect(screen.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeInTheDocument()
    expect(router.state.location.pathname).not.toBe(LIST_PATH)
    await user.click(screen.getByRole('button', { name: 'Sair sem salvar' }))
    expect(router.state.location.pathname).toBe(LIST_PATH)
  })

  it('não envia created_by, id nem datas', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen([
      ...baseRoutes(),
      { method: 'POST', path: PATH.places, respond: { status: 201, body: [{ id: 'novo' }] } },
    ])
    await user.type(await screen.findByLabelText('Nome'), 'X')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.places}`)
    })
    const sent = JSON.stringify(insertBody(fetch))
    for (const column of ['created_by', '"id"', 'created_at', 'updated_at', 'visited_at']) {
      expect(sent).not.toContain(column)
    }
  })

  it('valida o nome obrigatório e os limites, sem enviar', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(baseRoutes())
    await screen.findByLabelText('Nome')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    expect(await screen.findByText('Digite o nome do lugar.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true')

    await user.type(screen.getByLabelText('Nome'), 'Museu')
    // Cola 2001 caracteres: passa do limite das observações (o textarea não tem maxLength).
    await user.click(screen.getByLabelText(/Observações/))
    await user.paste('a'.repeat(2001))
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    expect(
      await screen.findByText('As observações podem ter até 2000 caracteres.'),
    ).toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain(`POST ${PATH.places}`)
  })

  it('o nome tem maxLength de 120 no campo', async () => {
    renderScreen(baseRoutes())
    expect(await screen.findByLabelText('Nome')).toHaveAttribute('maxlength', '120')
    expect(screen.getByLabelText(/Endereço/)).toHaveAttribute('maxlength', '300')
    expect(screen.getByLabelText(/Bairro ou cidade/)).toHaveAttribute('maxlength', '120')
  })

  it('duplicado: mostra "Esse lugar já está na lista." no alerta e continua na tela', async () => {
    const user = userEvent.setup()
    const { router } = renderScreen([
      ...baseRoutes(),
      {
        method: 'POST',
        path: PATH.places,
        respond: { status: 400, body: { code: 'P0001', message: 'place_already_saved' } },
      },
    ])
    await user.type(await screen.findByLabelText('Nome'), 'Time Out Market')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Esse lugar já está na lista.')
    expect(router.state.location.pathname).toBe(`${LIST_PATH}/novo`)
    expect(screen.getByRole('button', { name: 'Adicionar lugar' })).toBeEnabled()
  })

  it('limite de 500: mostra a mensagem do limite', async () => {
    const user = userEvent.setup()
    renderScreen([
      ...baseRoutes(),
      {
        method: 'POST',
        path: PATH.places,
        respond: { status: 400, body: { code: 'P0001', message: 'too_many_places' } },
      },
    ])
    await user.type(await screen.findByLabelText('Nome'), 'Mais um')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/500 lugares/)
  })

  it('falha de rede: pede para tentar de novo', async () => {
    const user = userEvent.setup()
    renderScreen([...baseRoutes(), { method: 'POST', path: PATH.places, respond: 'network-error' }])
    await user.type(await screen.findByLabelText('Nome'), 'Mais um')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/conexão/)
  })
})

describe('PlaceScreen: busca no Google', () => {
  it('escolher uma sugestão preenche os campos e envia o google_place_id e as coordenadas', async () => {
    const user = userEvent.setup()
    const points = fakePointsOfInterest()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.places, respond: { status: 201, body: [{ id: 'novo' }] } },
      ],
      { points },
    )
    await user.type(await screen.findByRole('combobox', { name: 'Buscar no Google' }), 'mirante')
    const option = await screen.findByRole('option', { name: /Mirante da Sé/ })
    await user.click(option)

    await waitFor(() => {
      expect(screen.getByLabelText('Nome')).toHaveValue('Mirante da Sé')
    })
    expect(points.details).toHaveBeenCalledWith('place-1')
    expect(points.suggest).toHaveBeenCalledWith('mirante')
    expect(screen.getByLabelText(/Endereço/)).toHaveValue('Rua Augusta, Lisboa, Portugal')
    expect(screen.getByLabelText(/Bairro ou cidade/)).toHaveValue('Alfama')
    expect(screen.getByLabelText('Categoria')).toHaveValue('viewpoint')
    expect(screen.getByText(/vindos do Google Maps/)).toBeInTheDocument()

    // Ainda dá para editar o nome e as observações antes de salvar.
    await user.type(screen.getByLabelText(/Observações/), 'Ao pôr do sol')
    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    expect(insertBody(fetch)).toEqual(
      expect.objectContaining({
        name: 'Mirante da Sé',
        category: 'viewpoint',
        area: 'Alfama',
        google_place_id: FAKE_POINT_DETAILS.googlePlaceId,
        lat: FAKE_POINT_DETAILS.lat,
        lng: FAKE_POINT_DETAILS.lng,
        notes: 'Ao pôr do sol',
      }),
    )
  })

  it('usa o destino da viagem como contexto da busca e mostra a atribuição do Google', async () => {
    const user = userEvent.setup()
    const points = fakePointsOfInterest()
    renderScreen(baseRoutes(), { points, destination: 'Lisboa, Portugal' })
    await user.type(await screen.findByRole('combobox', { name: 'Buscar no Google' }), 'mirante')
    await screen.findByRole('option', { name: /Mirante da Sé/ })
    expect(points.suggest).toHaveBeenCalledWith('mirante', { destination: 'Lisboa, Portugal' })
    expect(screen.getByText('Sugestões do Google')).toBeInTheDocument()
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(2)
  })

  it('"Limpar" zera o vínculo com o Google (id e coordenadas)', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'POST', path: PATH.places, respond: { status: 201, body: [{ id: 'novo' }] } },
      ],
      { points: fakePointsOfInterest() },
    )
    await user.type(await screen.findByRole('combobox', { name: 'Buscar no Google' }), 'mirante')
    await user.click(await screen.findByRole('option', { name: /Mirante da Sé/ }))
    await user.click(await screen.findByRole('button', { name: 'Limpar' }))
    expect(screen.queryByText(/vindos do Google Maps/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Adicionar lugar' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`POST ${PATH.places}`)
    })
    expect(insertBody(fetch)).toEqual(
      expect.objectContaining({
        name: 'Mirante da Sé',
        google_place_id: null,
        lat: null,
        lng: null,
      }),
    )
  })

  it('teclado: setas e Enter escolhem; Escape fecha a lista', async () => {
    const user = userEvent.setup()
    renderScreen(baseRoutes(), { points: fakePointsOfInterest() })
    const combobox = await screen.findByRole('combobox', { name: 'Buscar no Google' })
    await user.type(combobox, 'mu')
    await screen.findByRole('listbox', { name: 'Sugestões de lugares' })
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(combobox).toHaveAttribute(
      'aria-activedescendant',
      screen.getByRole('option', { name: /Museu do Fado/ }).id,
    )
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('se o details falhar, avisa e mantém o preenchimento manual', async () => {
    const user = userEvent.setup()
    const points = fakePointsOfInterest()
    points.details.mockRejectedValueOnce(new Error('falhou'))
    renderScreen(baseRoutes(), { points })
    await user.type(await screen.findByRole('combobox', { name: 'Buscar no Google' }), 'mirante')
    await user.click(await screen.findByRole('option', { name: /Mirante da Sé/ }))
    expect(await screen.findByText(/Não achamos os dados desse lugar/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toHaveValue('')
    await user.type(screen.getByLabelText('Nome'), 'Manual')
    expect(screen.getByLabelText('Nome')).toHaveValue('Manual')
  })

  it('se a busca falhar, avisa e o formulário segue manual', async () => {
    const user = userEvent.setup()
    const points = fakePointsOfInterest()
    points.suggest.mockRejectedValueOnce(new Error('falhou'))
    renderScreen(baseRoutes(), { points })
    await user.type(await screen.findByRole('combobox', { name: 'Buscar no Google' }), 'mirante')
    expect(await screen.findByText(/A busca não está funcionando/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nome')).toBeEnabled()
  })
})

describe('PlaceScreen: editar', () => {
  it('carrega os valores do lugar e salva com PATCH sem mexer em visited_at', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p1' }] } },
      ],
      { placeId: 'p1' },
    )
    const name = await screen.findByLabelText('Nome')
    expect(name).toHaveValue('Time Out Market')
    expect(screen.getByLabelText(/Observações/)).toHaveValue('Ir cedo')
    await user.clear(name)
    await user.type(name, 'Mercado da Ribeira')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(LIST_PATH)
    })
    const index = calledRoutes(fetch).indexOf(`PATCH ${PATH.places}`)
    const body: unknown = JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
    expect(body).toMatchObject({ name: 'Mercado da Ribeira', google_place_id: 'g-market' })
    expect(body).not.toHaveProperty('visited_at')
    expect(body).not.toHaveProperty('trip_id')
  })

  it('não envia a categoria se ela não mudou, nem quando o banco tem uma categoria desconhecida', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(
      [
        {
          method: 'GET',
          path: PATH.places,
          respond: { status: 200, body: [{ ...EXISTING, category: 'categoria-futura' }] },
        },
        { method: 'GET', path: PATH.members, respond: { status: 200, body: { role: 'owner' } } },
        { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p1' }] } },
      ],
      { placeId: 'p1' },
    )
    await user.type(await screen.findByLabelText('Nome'), ' 2')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`PATCH ${PATH.places}`)
    })
    const index = calledRoutes(fetch).indexOf(`PATCH ${PATH.places}`)
    const body: unknown = JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
    expect(body).toMatchObject({ name: 'Time Out Market 2' })
    expect(body).not.toHaveProperty('category')
  })

  it('envia a categoria quando a pessoa a muda', async () => {
    const user = userEvent.setup()
    const { fetch } = renderScreen(
      [
        ...baseRoutes(),
        { method: 'PATCH', path: PATH.places, respond: { status: 200, body: [{ id: 'p1' }] } },
      ],
      { placeId: 'p1' },
    )
    await user.selectOptions(await screen.findByLabelText('Categoria'), 'museum')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain(`PATCH ${PATH.places}`)
    })
    const index = calledRoutes(fetch).indexOf(`PATCH ${PATH.places}`)
    const body: unknown = JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
    expect(body).toMatchObject({ category: 'museum' })
  })

  it('lugar inexistente mostra "Lugar não encontrado"', async () => {
    renderScreen(baseRoutes(), { placeId: 'outro' })
    expect(await screen.findByRole('heading', { name: 'Lugar não encontrado' })).toBeInTheDocument()
  })
})

describe('PlaceScreen: leitor', () => {
  it('não vê o formulário, só a explicação e o link de volta', async () => {
    renderScreen(baseRoutes('viewer'))
    expect(
      await screen.findByRole('heading', { name: 'Só dono e editores salvam lugares' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Nome')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar aos lugares' })).toBeInTheDocument()
  })
})
