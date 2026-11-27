import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/auth-context'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import {
  PENDING_INVITE_KEY,
  readPendingInvite,
  savePendingInvite,
} from '@/features/members/pending-invite'
import { SignInPage } from './sign-in-page'

import { InvitePage } from './invite-page'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const PREVIEW_PATH = '/rest/v1/rpc/get_trip_invite'
const ACCEPT_PATH = '/rest/v1/rpc/accept_trip_invite'

const VALID_ROW = {
  trip_id: TRIP_ID,
  trip_title: 'Férias em Lisboa',
  trip_destination: 'Lisboa',
  start_date: '2027-07-01',
  end_date: '2027-07-10',
  role: 'editor',
  invited_by_name: 'Ana',
  status: 'valid',
  already_member: false,
}

const NULL_TRIP = {
  trip_id: null,
  trip_title: null,
  trip_destination: null,
  start_date: null,
  end_date: null,
  invited_by_name: null,
}

function preview(body: unknown): FakeRoute {
  return { method: 'POST', path: PREVIEW_PATH, respond: { status: 200, body } }
}

function Probe({ label }: { label: string }) {
  const location = useLocation()
  return (
    <p>
      {label}: {`${location.pathname}${location.search}`}
    </p>
  )
}

function renderAt(path: string, auth: AuthContextValue) {
  const router = createMemoryRouter(
    [
      { path: 'convite', element: <InvitePage /> },
      { path: 'viagens/:tripId', element: <Probe label="Viagem" /> },
      { path: 'entrar', element: <SignInPage /> },
    ],
    { initialEntries: [path] },
  )
  render(
    <AuthContext.Provider value={auth}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('InvitePage', () => {
  describe('estados de sessão', () => {
    it('carregando: esqueleto, sem redirecionar nem consultar', () => {
      const fetch = fakeFetch([])
      renderAt(`/convite#${TOKEN}`, fakeAuth('loading'))

      expect(screen.getByText('Verificando sua sessão…')).toBeInTheDocument()
      expect(fetch).not.toHaveBeenCalled()
    })

    it('sem backend: h1 de backend não configurado e título da aba', async () => {
      const router = renderAt(`/convite#${TOKEN}`, fakeAuth('unconfigured'))

      expect(
        screen.getByRole('heading', { level: 1, name: 'Backend ainda não configurado' }),
      ).toBeInTheDocument()
      await waitFor(() => expect(router.state.location.hash).toBe(''))
      expect(document.title).toBe('Backend não configurado · Gato a Bordo')
    })

    it('deslogado: guarda o convite, limpa o hash e oferece entrar/criar conta sem o token', async () => {
      const router = renderAt(`/convite#${TOKEN}`, fakeAuth('signed-out'))

      expect(
        await screen.findByRole('heading', {
          name: 'Entre ou crie uma conta para aceitar o convite',
        }),
      ).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/convite')
      await waitFor(() => expect(router.state.location.hash).toBe(''))
      expect(router.state.location.search).toBe('')

      expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
        'href',
        '/entrar?para=%2Fconvite',
      )
      expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
        'href',
        '/criar-conta?para=%2Fconvite',
      )
      for (const link of screen.getAllByRole('link')) {
        expect(link.getAttribute('href') ?? '').not.toContain(TOKEN)
      }
      expect(document.body.innerHTML).not.toContain(TOKEN)
      expect(document.title).not.toContain(TOKEN)
      expect(readPendingInvite()).toBe(TOKEN)
    })

    it('deslogado sem convite: link inválido e nada guardado', async () => {
      renderAt('/convite', fakeAuth('signed-out'))

      expect(
        await screen.findByRole('heading', { name: 'Link de convite inválido' }),
      ).toBeInTheDocument()
      expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull()
    })

    it('logado: limpa o hash já na abertura, mas o convite continua utilizável', async () => {
      const fetch = fakeFetch([preview([VALID_ROW])])
      const router = renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

      await waitFor(() => expect(router.state.location.hash).toBe(''))
      expect(await screen.findByRole('button', { name: 'Entrar na viagem' })).toBeInTheDocument()
      expect(router.state.location.search).toBe('')
    })

    it('logado sem hash: usa o convite pendente guardado antes do login', async () => {
      savePendingInvite(TOKEN)
      const fetch = fakeFetch([preview([VALID_ROW])])
      renderAt('/convite', fakeAuth('signed-in', testClient(fetch)))

      expect(await screen.findByRole('button', { name: 'Entrar na viagem' })).toBeInTheDocument()
      const body: unknown = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
      expect(body).toEqual({ p_token: TOKEN })
    })

    it('logado: o convite pendente é removido ao aceitar', async () => {
      const user = userEvent.setup()
      savePendingInvite(TOKEN)
      const fetch = fakeFetch([
        preview([VALID_ROW]),
        { method: 'POST', path: ACCEPT_PATH, respond: { status: 200, body: TRIP_ID } },
      ])
      renderAt('/convite', fakeAuth('signed-in', testClient(fetch)))

      await user.click(await screen.findByRole('button', { name: 'Entrar na viagem' }))
      expect(await screen.findByText(/Viagem:/)).toBeInTheDocument()
      expect(readPendingInvite()).toBeNull()
    })

    it.each([
      ['já é membro', [{ ...VALID_ROW, already_member: true }]],
      ['expirado', [{ ...VALID_ROW, ...NULL_TRIP, status: 'expired' }]],
      ['inexistente', []],
    ])('logado: convite pendente %s é removido', async (_name, rows) => {
      savePendingInvite(TOKEN)
      const fetch = fakeFetch([preview(rows)])
      renderAt('/convite', fakeAuth('signed-in', testClient(fetch)))

      await waitFor(() => expect(readPendingInvite()).toBeNull())
    })

    it('voltando de /entrar com convite pendente e sem para: vai para /convite', async () => {
      savePendingInvite(TOKEN)
      const fetch = fakeFetch([preview([VALID_ROW])])
      const router = renderAt('/entrar', fakeAuth('signed-in', testClient(fetch)))

      expect(await screen.findByRole('button', { name: 'Entrar na viagem' })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/convite')
      expect(router.state.location.search).toBe('')
    })
  })

  it('convite válido: mostra a viagem e aceita uma única vez, limpando o token do histórico', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      preview([VALID_ROW]),
      { method: 'POST', path: ACCEPT_PATH, respond: { status: 200, body: TRIP_ID } },
    ])
    const router = renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    expect(await screen.findByRole('heading', { name: 'Férias em Lisboa' })).toBeInTheDocument()
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Editor')).toBeInTheDocument()
    expect(document.title).toBe('Convite · Gato a Bordo')
    expect(document.title).not.toContain(TOKEN)

    await user.dblClick(screen.getByRole('button', { name: 'Entrar na viagem' }))

    expect(await screen.findByText(`Viagem: /viagens/${TRIP_ID}`)).toBeInTheDocument()
    expect(router.state.location.hash).toBe('')
    expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}`)
    expect(calledRoutes(fetch).filter((call) => call.includes('accept_trip_invite'))).toHaveLength(
      1,
    )
  })

  it('durante o envio o botão fica desabilitado', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const inner = fakeFetch([
      preview([VALID_ROW]),
      { method: 'POST', path: ACCEPT_PATH, respond: { status: 200, body: TRIP_ID } },
    ])
    const slow = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input instanceof Request ? input.url : input).includes(ACCEPT_PATH)) await gate
      return inner(input, init)
    })
    renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(slow)))

    await user.click(await screen.findByRole('button', { name: 'Entrar na viagem' }))
    expect(screen.getByRole('button', { name: 'Entrando…' })).toBeDisabled()
    release()
    expect(await screen.findByText(/Viagem:/)).toBeInTheDocument()
  })

  it('já é membro: link direto para a viagem, sem botão de aceitar', async () => {
    const fetch = fakeFetch([preview([{ ...VALID_ROW, already_member: true }])])
    const router = renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    const link = await screen.findByRole('link', { name: /Abrir Férias em Lisboa/ })
    expect(link).toHaveAttribute('href', `/viagens/${TRIP_ID}`)
    expect(screen.queryByRole('button', { name: 'Entrar na viagem' })).not.toBeInTheDocument()
    await waitFor(() => expect(router.state.location.hash).toBe(''))
  })

  it.each([
    ['expired', /expirou/],
    ['revoked', /cancelado/],
    ['used', /já foi usado/],
  ])('convite %s: mensagem clara, sem botão e sem dados da viagem', async (status, message) => {
    const fetch = fakeFetch([preview([{ ...VALID_ROW, ...NULL_TRIP, status }])])
    const router = renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar na viagem' })).not.toBeInTheDocument()
    await waitFor(() => expect(router.state.location.hash).toBe(''))
  })

  it('token inexistente (resposta vazia): convite não encontrado', async () => {
    const fetch = fakeFetch([preview([])])
    renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    expect(await screen.findByText(/Este convite não existe/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar na viagem' })).not.toBeInTheDocument()
  })

  it('sem token no hash: link inválido, sem consultar o servidor', async () => {
    const fetch = fakeFetch([])
    renderAt('/convite', fakeAuth('signed-in', testClient(fetch)))

    expect(
      await screen.findByRole('heading', { name: 'Link de convite inválido' }),
    ).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('hash fora do formato: link inválido, sem consultar o servidor', async () => {
    const fetch = fakeFetch([])
    renderAt('/convite#curto', fakeAuth('signed-in', testClient(fetch)))

    expect(
      await screen.findByRole('heading', { name: 'Link de convite inválido' }),
    ).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('erro ao aceitar (convite usado por outra pessoa): traduz e remove o botão', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      preview([VALID_ROW]),
      {
        method: 'POST',
        path: ACCEPT_PATH,
        respond: { status: 400, body: { code: 'P0001', message: 'invite_used' } },
      },
    ])
    renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    await user.click(await screen.findByRole('button', { name: 'Entrar na viagem' }))

    expect(await screen.findByText(/já foi usado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar na viagem' })).not.toBeInTheDocument()
  })

  it('falha de rede ao aceitar: mantém o botão para tentar de novo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      preview([VALID_ROW]),
      { method: 'POST', path: ACCEPT_PATH, respond: 'network-error' },
    ])
    renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    await user.click(await screen.findByRole('button', { name: 'Entrar na viagem' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/conexão/)
    expect(screen.getByRole('button', { name: 'Entrar na viagem' })).toBeEnabled()
  })

  it('erro ao consultar o convite: estado de erro com nova tentativa', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: PREVIEW_PATH, respond: { status: 500, body: { message: 'x' } } },
    ])
    renderAt(`/convite#${TOKEN}`, fakeAuth('signed-in', testClient(fetch)))

    expect(await screen.findByText('Não foi possível abrir o convite')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })
})
