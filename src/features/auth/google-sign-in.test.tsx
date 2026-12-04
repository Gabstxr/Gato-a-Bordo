import { AuthApiError, AuthImplicitGrantRedirectError } from '@supabase/supabase-js'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { PENDING_INVITE_KEY, savePendingInvite } from '@/features/members/pending-invite'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { waitForRouter } from '@/test/render-route'

import { AuthContext, type AuthContextValue } from './auth-context'
import { AuthProvider } from './auth-provider'
import { useAuth } from './use-auth'

const INVITE_TOKEN = 'a'.repeat(64)

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_SIGN_IN', 'true')
})

afterEach(() => {
  vi.unstubAllEnvs()
  window.history.replaceState(null, '', '/')
  localStorage.removeItem(PENDING_INVITE_KEY)
})

async function renderPage(path: string, auth: AuthContextValue) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthContext.Provider value={auth}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  await waitForRouter(router)
  return router
}

describe('Entrar com o Google: telas', () => {
  it.each(['/entrar', '/criar-conta'])('%s: desligado, só fica o e-mail e senha', async (path) => {
    vi.stubEnv('VITE_GOOGLE_SIGN_IN', '')
    await renderPage(path, fakeAuth('signed-out'))

    expect(screen.getByLabelText('E-mail')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Google/ })).not.toBeInTheDocument()
    expect(screen.queryByText('ou com e-mail')).not.toBeInTheDocument()
  })

  it('Entrar: o botão chama signInWithGoogle com o `para` da URL', async () => {
    const user = userEvent.setup()
    const auth = fakeAuth('signed-out')
    await renderPage('/entrar?para=%2Fconvite', auth)

    await user.click(screen.getByRole('button', { name: 'Entrar com o Google' }))

    expect(auth.signInWithGoogle).toHaveBeenCalledWith('/convite')
    expect(screen.getByRole('button', { name: 'Abrindo o Google…' })).toBeDisabled()
  })

  it('Criar conta: o botão também leva ao Google', async () => {
    const user = userEvent.setup()
    const auth = fakeAuth('signed-out')
    await renderPage('/criar-conta', auth)

    await user.click(screen.getByRole('button', { name: 'Continuar com o Google' }))

    expect(auth.signInWithGoogle).toHaveBeenCalledWith(null)
  })

  it('se não der para ir ao Google, mostra o erro e libera o botão', async () => {
    const user = userEvent.setup()
    const auth = fakeAuth('signed-out')
    vi.mocked(auth.signInWithGoogle).mockResolvedValue({ ok: false, message: 'Falhou.' })
    await renderPage('/entrar', auth)

    await user.click(screen.getByRole('button', { name: 'Entrar com o Google' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Falhou.')
    expect(screen.getByRole('button', { name: 'Entrar com o Google' })).toBeEnabled()
  })

  it('mostra o erro da volta do Google', async () => {
    const auth: AuthContextValue = {
      ...fakeAuth('signed-out'),
      callbackError: 'Você cancelou a entrada com o Google.',
    }
    await renderPage('/entrar', auth)

    expect(screen.getByRole('alert')).toHaveTextContent('Você cancelou a entrada com o Google.')
  })

  it('de volta do Google já logado, um convite pendente leva a /convite', async () => {
    savePendingInvite(INVITE_TOKEN)
    const router = await renderPage('/entrar', fakeAuth('signed-in'))

    // O <Navigate> de /entrar dispara uma segunda navegação (rota lazy, lenta na suíte cheia).
    await waitFor(() => expect(router.state.location.pathname).toBe('/convite'), {
      timeout: 5000,
    })
  })
})

describe('Entrar com o Google: AuthProvider', () => {
  function GoogleProbe({ destination }: { destination: string | null }) {
    const auth = useAuth()
    return (
      <>
        <button onClick={() => void auth.signInWithGoogle(destination)}>Google</button>
        <p>erro: {auth.callbackError ?? 'nenhum'}</p>
      </>
    )
  }

  it('chama signInWithOAuth do Google voltando a /entrar com o `para` e mantém o convite', async () => {
    savePendingInvite(INVITE_TOKEN)
    const client = testClient()
    const signInWithOAuth = vi
      .spyOn(client.auth, 'signInWithOAuth')
      .mockResolvedValue({ data: { provider: 'google', url: 'https://accounts' }, error: null })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination="/convite" />
      </AuthProvider>,
    )

    await act(async () => {
      screen.getByRole('button', { name: 'Google' }).click()
    })

    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/entrar?para=%2Fconvite` },
    })
    expect(localStorage.getItem(PENDING_INVITE_KEY)).not.toBeNull()
  })

  it('`para` inseguro fica fora da URL de volta', async () => {
    const client = testClient()
    const signInWithOAuth = vi
      .spyOn(client.auth, 'signInWithOAuth')
      .mockResolvedValue({ data: { provider: 'google', url: 'https://accounts' }, error: null })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination="https://malicioso.example" />
      </AuthProvider>,
    )

    await act(async () => {
      screen.getByRole('button', { name: 'Google' }).click()
    })

    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/entrar` },
    })
  })

  it('volta com erro na URL: traduz, limpa a URL e mantém o convite', async () => {
    savePendingInvite(INVITE_TOKEN)
    window.history.replaceState(
      null,
      '',
      '/entrar?para=%2Fconvite&error=access_denied&error_code=access_denied&error_description=x',
    )
    const client = testClient()
    vi.spyOn(client.auth, 'initialize').mockResolvedValue({
      error: new AuthImplicitGrantRedirectError('x', {
        error: 'access_denied',
        code: 'access_denied',
      }),
    })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination={null} />
      </AuthProvider>,
    )

    expect(
      await screen.findByText('erro: Você cancelou a entrada com o Google.', {}, { timeout: 5000 }),
    ).toBeVisible()
    expect(window.location.pathname + window.location.search).toBe('/entrar?para=%2Fconvite')
    expect(localStorage.getItem(PENDING_INVITE_KEY)).not.toBeNull()
  })

  it('troca do code recusada: mensagem de expirado e o code sai da URL', async () => {
    window.history.replaceState(null, '', '/entrar?code=abc')
    const client = testClient()
    vi.spyOn(client.auth, 'initialize').mockResolvedValue({
      error: new AuthApiError('flow state not found', 404, 'flow_state_not_found'),
    })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination={null} />
      </AuthProvider>,
    )

    expect(
      await screen.findByText(
        'erro: A entrada demorou demais e expirou. Tente de novo.',
        {},
        { timeout: 5000 },
      ),
    ).toBeVisible()
    expect(window.location.search).toBe('')
  })

  it('link de senha recusado em /redefinir-senha não vira erro de login nem perde o code', async () => {
    window.history.replaceState(null, '', '/redefinir-senha?code=abc')
    const client = testClient()
    const initialize = vi.spyOn(client.auth, 'initialize').mockResolvedValue({
      error: new AuthApiError('flow state not found', 404, 'flow_state_not_found'),
    })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination={null} />
      </AuthProvider>,
    )
    await act(async () => {
      await initialize.mock.results[0]?.value
    })

    expect(screen.getByText('erro: nenhum')).toBeVisible()
    expect(window.location.search).toBe('?code=abc')
  })

  it('erro de inicialização sem volta na URL não aparece na tela', async () => {
    window.history.replaceState(null, '', '/entrar')
    const client = testClient()
    const initialize = vi.spyOn(client.auth, 'initialize').mockResolvedValue({
      error: new AuthImplicitGrantRedirectError('x'),
    })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination={null} />
      </AuthProvider>,
    )
    await act(async () => {
      await initialize.mock.results[0]?.value
    })

    expect(screen.getByText('erro: nenhum')).toBeVisible()
  })

  it('login pelo Google concluído (SIGNED_IN) não limpa o convite pendente', async () => {
    savePendingInvite(INVITE_TOKEN)
    const client = testClient()
    let emit: ((session: ReturnType<typeof fakeSession>) => void) | null = null
    vi.spyOn(client.auth, 'onAuthStateChange').mockImplementation((callback) => {
      emit = (session) => void callback('SIGNED_IN', session)
      return {
        data: { subscription: { id: 'teste', callback, unsubscribe: vi.fn() } },
      }
    })
    render(
      <AuthProvider client={client}>
        <GoogleProbe destination={null} />
      </AuthProvider>,
    )

    act(() => {
      emit?.(fakeSession())
    })

    expect(localStorage.getItem(PENDING_INVITE_KEY)).not.toBeNull()
  })
})
