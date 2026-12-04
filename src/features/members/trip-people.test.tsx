import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { TripPeople } from './trip-people'

// Casais e famílias têm busca e testes próprios (trip-households.test.tsx); aqui ficam fora para
// não somar requisições nem alertas às contas destes testes.
vi.mock('@/features/finance/ui/households/trip-households', () => ({ TripHouseholds: () => null }))

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ME = fakeSession().user.id
const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const MEMBERS_PATH = '/rest/v1/trip_members'

function membersRoute(myRole: 'owner' | 'viewer'): FakeRoute {
  const rows =
    myRole === 'owner'
      ? [
          {
            user_id: ME,
            role: 'owner',
            joined_at: '2026-11-01T00:00:00Z',
            profiles: { display_name: 'Ana' },
          },
          {
            user_id: 'u-beto',
            role: 'editor',
            joined_at: '2026-11-02T00:00:00Z',
            profiles: { display_name: 'Beto' },
          },
        ]
      : [
          {
            user_id: 'u-ana',
            role: 'owner',
            joined_at: '2026-11-01T00:00:00Z',
            profiles: { display_name: 'Ana' },
          },
          {
            user_id: ME,
            role: 'viewer',
            joined_at: '2026-11-02T00:00:00Z',
            profiles: { display_name: 'Caio' },
          },
        ]
  return { method: 'GET', path: MEMBERS_PATH, respond: { status: 200, body: rows } }
}

const NO_INVITES: FakeRoute = {
  method: 'GET',
  path: '/rest/v1/trip_invites',
  respond: { status: 200, body: [] },
}

function renderPeople(routes: readonly FakeRoute[]) {
  return renderWithFetch(fakeFetch(routes))
}

function renderWithFetch(fetch: ReturnType<typeof fakeFetch>) {
  const router = createMemoryRouter(
    [
      { path: 'viagens/:tripId/pessoas', element: <TripPeople tripId={TRIP_ID} /> },
      { path: 'viagens', element: <p>Lista de viagens</p> },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/pessoas`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { fetch, router }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripPeople como dono', () => {
  it('lista as pessoas com papel em pt-BR e "você", e mostra convite e controles', async () => {
    renderPeople([membersRoute('owner'), NO_INVITES])

    expect(await screen.findByText('Beto')).toBeInTheDocument()
    expect(screen.getByText('Dono')).toBeInTheDocument()
    expect(screen.getByText('você')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Papel de Beto' })).toHaveValue('editor')
    expect(screen.getByRole('button', { name: 'Remover Beto da viagem' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Convidar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gerar link de convite' })).toBeInTheDocument()
    expect(await screen.findByText(/Nenhum convite esperando/)).toBeInTheDocument()
    // O dono não vê "Sair da viagem" nem controles sobre si mesmo.
    expect(screen.queryByRole('button', { name: 'Sair da viagem' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Papel de Ana' })).not.toBeInTheDocument()
  })

  it('gera o link, mostra uma vez com aviso e copia pela Clipboard API', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderPeople([
      membersRoute('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_trip_invite',
        respond: {
          status: 200,
          body: [{ invite_id: 'i1', token: TOKEN, expires_at: '2026-12-01T00:00:00Z' }],
        },
      },
      NO_INVITES,
    ])

    await screen.findByText('Beto')
    await user.selectOptions(screen.getByLabelText('Papel de quem vai entrar'), 'viewer')
    await user.click(screen.getByRole('button', { name: 'Gerar link de convite' }))

    const input = await screen.findByLabelText('Link do convite')
    const expected = `${window.location.origin}/convite#${TOKEN}`
    expect(input).toHaveValue(expected)
    expect(screen.getByText(/7 dias/)).toBeInTheDocument()
    expect(screen.getByText(/não será mostrado de novo/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Copiar' }))
    expect(writeText).toHaveBeenCalledWith(expected)
    expect(await screen.findByText(/Link copiado/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ocultar link' }))
    expect(screen.queryByLabelText('Link do convite')).not.toBeInTheDocument()
  })

  it('sem Clipboard API: seleciona o texto e orienta a copiar manualmente', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => Promise.reject(new Error('negado'))) },
      configurable: true,
    })
    renderPeople([
      membersRoute('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_trip_invite',
        respond: {
          status: 200,
          body: [{ invite_id: 'i1', token: TOKEN, expires_at: '2026-12-01T00:00:00Z' }],
        },
      },
      NO_INVITES,
    ])

    await screen.findByText('Beto')
    await user.click(screen.getByRole('button', { name: 'Gerar link de convite' }))
    await screen.findByLabelText('Link do convite')
    await user.click(screen.getByRole('button', { name: 'Copiar' }))

    expect(await screen.findByText(/Ctrl\+C/)).toBeInTheDocument()
    expect(screen.getByLabelText('Link do convite')).toHaveFocus()
  })

  it('traduz erro ao criar convite (limite de pendentes)', async () => {
    const user = userEvent.setup()
    renderPeople([
      membersRoute('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_trip_invite',
        respond: { status: 400, body: { code: 'P0001', message: 'too_many_pending_invites' } },
      },
      NO_INVITES,
    ])

    await screen.findByText('Beto')
    await user.click(screen.getByRole('button', { name: 'Gerar link de convite' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Cancele alguns/)
  })

  it.each([
    ['', 0],
    ['https://central.test/billing/gato-a-bordo', 1],
  ])('viagem cheia: explica; com a cobrança em "%s", %i link para o plano', async (url, links) => {
    vi.stubEnv('VITE_BILLING_URL', url)
    const user = userEvent.setup()
    renderPeople([
      membersRoute('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_trip_invite',
        respond: { status: 400, body: { code: 'P0001', message: 'trip_full' } },
      },
      NO_INVITES,
    ])

    await screen.findByText('Beto')
    await user.click(screen.getByRole('button', { name: 'Gerar link de convite' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/chegou ao limite de pessoas/)
    expect(screen.queryAllByRole('link', { name: 'Ver o plano anual' })).toHaveLength(links)
    vi.unstubAllEnvs()
  })

  it('lista convites pendentes e revoga com confirmação', async () => {
    const user = userEvent.setup()
    const { fetch } = renderPeople([
      membersRoute('owner'),
      {
        method: 'GET',
        path: '/rest/v1/trip_invites',
        respond: {
          status: 200,
          body: [
            {
              id: 'inv-1',
              trip_id: TRIP_ID,
              role: 'viewer',
              created_at: '2026-11-24T10:00:00Z',
              expires_at: '2099-12-01T10:00:00Z',
              accepted_at: null,
              revoked_at: null,
            },
          ],
        },
      },
      { method: 'PATCH', path: '/rest/v1/trip_invites', respond: { status: 204 } },
    ])

    const revoke = await screen.findByRole('button', { name: /Revogar convite de Leitor/ })
    await user.click(revoke)
    const dialog = screen.getByRole('dialog', { name: 'Revogar este convite?' })
    await user.click(within(dialog).getByRole('button', { name: 'Revogar convite' }))

    await waitFor(() => expect(calledRoutes(fetch)).toContain('PATCH /rest/v1/trip_invites'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('mudar papel pede confirmação e só então faz o PATCH', async () => {
    const user = userEvent.setup()
    const { fetch } = renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'PATCH', path: MEMBERS_PATH, respond: { status: 204 } },
    ])

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Papel de Beto' }),
      'viewer',
    )

    const dialog = screen.getByRole('dialog', { name: 'Mudar o papel?' })
    expect(dialog).toHaveAccessibleDescription(/Beto passará a ser Leitor/)
    expect(calledRoutes(fetch)).not.toContain(`PATCH ${MEMBERS_PATH}`)
    // O foco inicial é o botão seguro.
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Mudar papel' }))
    await waitFor(() => expect(calledRoutes(fetch)).toContain(`PATCH ${MEMBERS_PATH}`))
    expect(
      JSON.parse(String(fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[1]?.body)),
    ).toEqual({
      role: 'viewer',
    })
  })

  it('remover: Esc cancela sem chamar a API; confirmar faz o DELETE', async () => {
    const user = userEvent.setup()
    const { fetch } = renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } },
    ])

    await user.click(await screen.findByRole('button', { name: 'Remover Beto da viagem' }))
    fireEvent(
      screen.getByRole('dialog', { name: 'Remover da viagem?' }),
      new Event('cancel', { cancelable: true }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain(`DELETE ${MEMBERS_PATH}`)

    await user.click(screen.getByRole('button', { name: 'Remover Beto da viagem' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }))
    await waitFor(() => expect(calledRoutes(fetch)).toContain(`DELETE ${MEMBERS_PATH}`))
  })

  it('falha ao remover mantém o diálogo aberto com a mensagem', async () => {
    const user = userEvent.setup()
    renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'DELETE', path: MEMBERS_PATH, respond: 'network-error' },
    ])

    await user.click(await screen.findByRole('button', { name: 'Remover Beto da viagem' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/conexão/)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('TripPeople como leitor', () => {
  it('vê só a lista e "Sair da viagem": sem convite nem controles do dono', async () => {
    renderPeople([membersRoute('viewer')])

    expect(await screen.findByText('Caio')).toBeInTheDocument()
    expect(screen.getByText('Leitor')).toBeInTheDocument()
    expect(screen.getByText('você')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Convidar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Remover/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sair da viagem' })).toBeInTheDocument()
  })

  it('sair: confirma, apaga a própria linha e volta para /viagens', async () => {
    const user = userEvent.setup()
    const { fetch, router } = renderPeople([
      membersRoute('viewer'),
      { method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } },
    ])

    await user.click(await screen.findByRole('button', { name: 'Sair da viagem' }))
    const dialog = screen.getByRole('dialog', { name: 'Sair desta viagem?' })
    await user.click(within(dialog).getByRole('button', { name: 'Sair da viagem' }))

    expect(await screen.findByText('Lista de viagens')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/viagens')
    const url = new URL(String(fetch.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[0]))
    expect(url.searchParams.get('user_id')).toBe(`eq.${ME}`)
    expect(url.searchParams.get('trip_id')).toBe(`eq.${TRIP_ID}`)
  })
})

describe('TripPeople: estados', () => {
  it('carregando mostra o aviso para leitores de tela', () => {
    renderPeople([membersRoute('owner'), NO_INVITES])
    expect(screen.getByText('Carregando pessoas…')).toBeInTheDocument()
  })

  it('erro ao carregar: mensagem e nova tentativa', async () => {
    renderPeople([
      { method: 'GET', path: MEMBERS_PATH, respond: { status: 500, body: { message: 'x' } } },
    ])

    expect(await screen.findByText('Não conseguimos carregar as pessoas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('lista vazia: estado vazio', async () => {
    renderPeople([{ method: 'GET', path: MEMBERS_PATH, respond: { status: 200, body: [] } }])
    expect(await screen.findByText('Nenhuma pessoa encontrada')).toBeInTheDocument()
  })
})

const ZERO_ROWS = { 'Content-Range': '*/0' }
const GET_MEMBERS = 'GET /rest/v1/trip_members'

describe('TripPeople: recusas e recarga', () => {
  it.each([
    ['403', { status: 403, body: { code: '42501', message: 'x' } }],
    ['*/0 (RLS filtrou tudo)', { status: 204, headers: ZERO_ROWS }],
  ])(
    'remover recusado (%s): alerta dentro do diálogo, que continua aberto',
    async (_name, respond) => {
      const user = userEvent.setup()
      renderPeople([
        membersRoute('owner'),
        NO_INVITES,
        { method: 'DELETE', path: MEMBERS_PATH, respond },
      ])

      await user.click(await screen.findByRole('button', { name: 'Remover Beto da viagem' }))
      const dialog = screen.getByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: 'Remover' }))

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Não deu certo/)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    },
  )

  it.each([
    ['403', { status: 403, body: { code: '42501', message: 'x' } }],
    ['*/0 (RLS filtrou tudo)', { status: 204, headers: ZERO_ROWS }],
  ])('mudar papel recusado (%s): alerta dentro do diálogo', async (_name, respond) => {
    const user = userEvent.setup()
    renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'PATCH', path: MEMBERS_PATH, respond },
    ])

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Papel de Beto' }),
      'viewer',
    )
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Mudar papel' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Não deu certo/)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('mudar papel com sucesso fecha o diálogo e recarrega a lista', async () => {
    const user = userEvent.setup()
    const { fetch } = renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'PATCH', path: MEMBERS_PATH, respond: { status: 204 } },
    ])

    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Papel de Beto' }),
      'viewer',
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Mudar papel' }),
    )

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(calledRoutes(fetch).filter((call) => call === GET_MEMBERS)).toHaveLength(2),
    )
  })

  it('remover com sucesso fecha o diálogo, recarrega a lista e leva o foco à lista', async () => {
    const user = userEvent.setup()
    const before = fakeFetch([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'DELETE', path: MEMBERS_PATH, respond: { status: 204 } },
    ])
    const afterRemoval = fakeFetch([
      {
        method: 'GET',
        path: MEMBERS_PATH,
        respond: {
          status: 200,
          body: [
            {
              user_id: ME,
              role: 'owner',
              joined_at: '2026-11-01T00:00:00Z',
              profiles: { display_name: 'Ana' },
            },
          ],
        },
      },
      NO_INVITES,
    ])
    let removed = false
    const switching = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      if (method === 'DELETE') removed = true
      return (removed && method === 'GET' ? afterRemoval : before)(input, init)
    })
    renderWithFetch(switching)

    await user.click(await screen.findByRole('button', { name: 'Remover Beto da viagem' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }))

    await waitFor(() => expect(screen.queryByText('Beto')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('list', { name: 'Pessoas da viagem' })).toHaveFocus(),
    )
  })

  it('revogar o convite do link recém-gerado esconde o painel do link', async () => {
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => {}) },
      configurable: true,
    })
    renderPeople([
      membersRoute('owner'),
      {
        method: 'POST',
        path: '/rest/v1/rpc/create_trip_invite',
        respond: {
          status: 200,
          body: [{ invite_id: 'inv-1', token: TOKEN, expires_at: '2099-12-01T00:00:00Z' }],
        },
      },
      {
        method: 'GET',
        path: '/rest/v1/trip_invites',
        respond: {
          status: 200,
          body: [
            {
              id: 'inv-1',
              trip_id: TRIP_ID,
              role: 'viewer',
              created_at: '2026-11-24T10:00:00Z',
              expires_at: '2099-12-01T10:00:00Z',
              accepted_at: null,
              revoked_at: null,
            },
          ],
        },
      },
      { method: 'PATCH', path: '/rest/v1/trip_invites', respond: { status: 204 } },
    ])

    await screen.findByText('Beto')
    await user.selectOptions(screen.getByLabelText('Papel de quem vai entrar'), 'viewer')
    await user.click(screen.getByRole('button', { name: 'Gerar link de convite' }))
    await screen.findByLabelText('Link do convite')
    expect(screen.getByText(/Papel do convite/)).toHaveTextContent('Leitor')

    await user.click(await screen.findByRole('button', { name: /Revogar convite de Leitor/ }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Revogar convite' }),
    )

    await waitFor(() => expect(screen.queryByLabelText('Link do convite')).not.toBeInTheDocument())
  })
})

describe('TripPeople: P0001 member_has_finance', () => {
  const HAS_FINANCE = {
    status: 409,
    body: { code: 'P0001', message: 'member_has_finance' },
  }

  it('remover: o diálogo explica que a pessoa tem lançamentos e continua aberto', async () => {
    const user = userEvent.setup()
    renderPeople([
      membersRoute('owner'),
      NO_INVITES,
      { method: 'DELETE', path: MEMBERS_PATH, respond: HAS_FINANCE },
    ])

    await user.click(await screen.findByRole('button', { name: 'Remover Beto da viagem' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Remover' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta pessoa tem despesas ou pagamentos. Edite ou apague antes de tirar ela.',
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('sair: a mensagem fica em primeira pessoa', async () => {
    const user = userEvent.setup()
    renderPeople([
      membersRoute('viewer'),
      { method: 'DELETE', path: MEMBERS_PATH, respond: HAS_FINANCE },
    ])

    await user.click(await screen.findByRole('button', { name: 'Sair da viagem' }))
    const dialog = screen.getByRole('dialog', { name: 'Sair desta viagem?' })
    await user.click(within(dialog).getByRole('button', { name: 'Sair da viagem' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /^Você tem despesas ou pagamentos\./,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
