import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { AuthError } from '@supabase/supabase-js'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { ForgotPasswordPage } from '@/pages/forgot-password-page'
import { ResetPasswordPage } from '@/pages/reset-password-page'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'

import { AuthContext, type AuthActionResult, type AuthContextValue } from './auth-context'
import { AuthProvider } from './auth-provider'
import { PasswordChangeForm } from './password-change-form'
import { useAuth } from './use-auth'

type Listener = (event: AuthChangeEvent, session: Session | null) => void | Promise<void>

function clientWithAuthEvents() {
  const client = testClient()
  let listener: Listener | null = null
  vi.spyOn(client.auth, 'onAuthStateChange').mockImplementation((callback: Listener) => {
    listener = callback
    return { data: { subscription: { id: 'inscricao-teste', callback, unsubscribe: vi.fn() } } }
  })
  return {
    client,
    emit: (event: AuthChangeEvent, session: Session | null) => void listener?.(event, session),
  }
}

/** Expõe as ações de senha do contexto real como botões. */
function Probe({ onResult }: { onResult: (result: AuthActionResult) => void }) {
  const auth = useAuth()
  return (
    <>
      <p>recuperando: {String(auth.recovering)}</p>
      <button onClick={() => void auth.requestPasswordReset('ana@exemplo.com').then(onResult)}>
        pedir
      </button>
      <button
        onClick={() =>
          void auth
            .changePassword({ currentPassword: 'velha-123', newPassword: 'nova-1234' })
            .then(onResult)
        }
      >
        trocar
      </button>
      <button onClick={() => void auth.setNewPassword('nova-1234').then(onResult)}>definir</button>
    </>
  )
}

function mountProvider() {
  const { client, emit } = clientWithAuthEvents()
  const onResult = vi.fn()
  render(
    <AuthProvider client={client}>
      <Probe onResult={onResult} />
    </AuthProvider>,
  )
  act(() => emit('INITIAL_SESSION', fakeSession()))
  return { client, emit, onResult }
}

async function press(name: string) {
  await act(async () => {
    screen.getByRole('button', { name }).click()
  })
}

describe('AuthProvider: senha', () => {
  it('pede o link com retorno para /redefinir-senha', async () => {
    const { client, onResult } = mountProvider()
    const reset = vi.spyOn(client.auth, 'resetPasswordForEmail').mockResolvedValue({
      data: {},
      error: null,
    })
    await press('pedir')
    expect(reset).toHaveBeenCalledWith('ana@exemplo.com', {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    })
    expect(onResult).toHaveBeenCalledWith({ ok: true })
  })

  it('alterar senha confere a atual e avisa quando está errada, sem trocar', async () => {
    const { client, onResult } = mountProvider()
    vi.spyOn(client.auth, 'signInWithPassword').mockResolvedValue({
      data: { user: null, session: null },
      error: new AuthError('Invalid login credentials', 400, 'invalid_credentials'),
    })
    const update = vi.spyOn(client.auth, 'updateUser')
    await press('trocar')
    expect(update).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledWith({ ok: false, message: 'Senha atual incorreta.' })
  })

  it('alterar senha com a atual certa troca e traduz "mesma senha"', async () => {
    const { client, onResult } = mountProvider()
    const session = fakeSession()
    const signIn = vi.spyOn(client.auth, 'signInWithPassword').mockResolvedValue({
      data: { user: session.user, session },
      error: null,
    })
    vi.spyOn(client.auth, 'updateUser').mockResolvedValue({
      data: { user: null },
      error: new AuthError('same', 422, 'same_password'),
    })
    await press('trocar')
    expect(signIn).toHaveBeenCalledWith({ email: 'pessoa@exemplo.com', password: 'velha-123' })
    expect(onResult).toHaveBeenCalledWith({
      ok: false,
      message: 'A senha nova precisa ser diferente da atual.',
    })
  })

  it('definir senha sem o link de recuperação é recusado', async () => {
    const { client, onResult } = mountProvider()
    const update = vi.spyOn(client.auth, 'updateUser')
    await press('definir')
    expect(update).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ ok: false }))
  })

  it('PASSWORD_RECOVERY libera definir a senha; depois de salvar, volta a fechar', async () => {
    const { client, emit, onResult } = mountProvider()
    const session = fakeSession()
    const update = vi
      .spyOn(client.auth, 'updateUser')
      .mockResolvedValue({ data: { user: session.user }, error: null })
    act(() => emit('PASSWORD_RECOVERY', session))
    expect(screen.getByText('recuperando: true')).toBeInTheDocument()
    await press('definir')
    expect(update).toHaveBeenCalledWith({ password: 'nova-1234' })
    expect(onResult).toHaveBeenCalledWith({ ok: true })
    expect(screen.getByText('recuperando: false')).toBeInTheDocument()
  })

  it('SIGNED_OUT encerra a recuperação', () => {
    const { emit } = mountProvider()
    act(() => emit('PASSWORD_RECOVERY', fakeSession()))
    act(() => emit('SIGNED_OUT', null))
    expect(screen.getByText('recuperando: false')).toBeInTheDocument()
  })
})

describe('PasswordChangeForm', () => {
  it('exige a senha atual, o tamanho mínimo e as duas senhas iguais', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async (): Promise<AuthActionResult> => ({ ok: true }))
    render(
      <PasswordChangeForm
        requireCurrent
        submitLabel="Salvar"
        onSubmit={onSubmit}
        onDone={vi.fn()}
      />,
    )
    await user.type(screen.getByLabelText('Senha nova'), 'curta')
    await user.type(screen.getByLabelText('Repita a senha nova'), 'outra')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(screen.getByLabelText('Senha atual')).toHaveAccessibleDescription(
      'Digite sua senha atual.',
    )
    expect(screen.getByLabelText('Senha nova')).toHaveAccessibleDescription(/pelo menos 8/)
    expect(screen.getByLabelText('Repita a senha nova')).toHaveAccessibleDescription(
      'As duas senhas não são iguais.',
    )
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('no link de recuperação não pede a senha atual e mostra o erro do servidor', async () => {
    const user = userEvent.setup()
    const onDone = vi.fn()
    const onSubmit = vi.fn(async (): Promise<AuthActionResult> => ({
      ok: false,
      message: 'Recusado.',
    }))
    render(
      <PasswordChangeForm
        requireCurrent={false}
        submitLabel="Salvar"
        onSubmit={onSubmit}
        onDone={onDone}
      />,
    )
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Senha nova'), 'nova-1234')
    await user.type(screen.getByLabelText('Repita a senha nova'), 'nova-1234')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(onSubmit).toHaveBeenCalledWith({
      currentPassword: '',
      password: 'nova-1234',
      confirm: 'nova-1234',
    })
    expect(screen.getByText('Recusado.')).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })
})

function renderPage(page: React.ReactNode, auth: AuthContextValue, path = '/') {
  window.history.replaceState(null, '', path)
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter>{page}</MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('ForgotPasswordPage', () => {
  it('envia o e-mail e mostra o aviso sem dizer se há conta', async () => {
    const user = userEvent.setup()
    const auth = fakeAuth('signed-out')
    renderPage(<ForgotPasswordPage />, auth)
    await user.type(screen.getByLabelText('E-mail da sua conta'), ' ana@exemplo.com ')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(auth.requestPasswordReset).toHaveBeenCalledWith('ana@exemplo.com')
    expect(screen.getByRole('status')).toHaveTextContent(
      /Se existir uma conta com ana@exemplo\.com, enviamos um link/,
    )
  })
})

describe('ResetPasswordPage', () => {
  it('sem o link de recuperação, explica e oferece pedir outro', () => {
    renderPage(<ResetPasswordPage />, fakeAuth('signed-in'), '/redefinir-senha')
    expect(screen.getByText(/Este link não vale mais/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pedir outro link' })).toHaveAttribute(
      'href',
      '/esqueci-senha',
    )
    expect(screen.queryByLabelText('Senha nova')).not.toBeInTheDocument()
  })

  it('aberto pelo link, espera a recuperação antes de decidir', () => {
    renderPage(<ResetPasswordPage />, fakeAuth('signed-in'), '/redefinir-senha?code=abc')
    expect(screen.getByText('Conferindo o link…')).toBeInTheDocument()
  })

  it('com a recuperação ativa, salva a senha nova e leva às viagens', async () => {
    const user = userEvent.setup()
    const auth = { ...fakeAuth('signed-in'), recovering: true }
    renderPage(<ResetPasswordPage />, auth, '/redefinir-senha')
    await user.type(screen.getByLabelText('Senha nova'), 'nova-1234')
    await user.type(screen.getByLabelText('Repita a senha nova'), 'nova-1234')
    await user.click(screen.getByRole('button', { name: 'Salvar senha nova' }))
    expect(auth.setNewPassword).toHaveBeenCalledWith('nova-1234')
    expect(screen.getByRole('status')).toHaveTextContent('Senha nova salva.')
    expect(screen.getByRole('link', { name: 'Ir para minhas viagens' })).toHaveAttribute(
      'href',
      '/viagens',
    )
  })
})
