import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthActionResult } from '@/features/auth/auth-context'
import { ACCOUNT_DELETED_STATE, isAccountDeletedState } from '@/features/auth/account-deleted'
import { ThemeProvider } from '@/features/theme/theme-provider'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { fakeFetch } from '@/test/fake-fetch'

import { AccountPage } from './account-page'
import { HomePage } from './home-page'

function HomeProbe() {
  const location = useLocation()
  return <p>início, conta excluída: {String(isAccountDeletedState(location.state))}</p>
}

function renderAccount(
  deleteAccount: (password: string) => Promise<AuthActionResult>,
  providers: string[] = ['email'],
) {
  const client = testClient(
    fakeFetch([
      {
        method: 'GET',
        path: '/rest/v1/profiles',
        respond: { status: 200, body: { display_name: 'Ana' } },
      },
    ]),
  )
  const auth = { ...fakeAuth('signed-in', client), deleteAccount: vi.fn(deleteAccount) }
  if (auth.user) auth.user.app_metadata = { providers }
  render(
    <ThemeProvider>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={['/conta']}>
          <Routes>
            <Route path="/conta" element={<AccountPage />} />
            <Route path="/" element={<HomeProbe />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>,
  )
  return auth
}

async function openAndSubmit(password: string) {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Excluir minha conta…' }))
  if (password) await user.type(screen.getByLabelText('Senha atual'), password)
  await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
  return user
}

describe('AccountPage: excluir conta', () => {
  it('fechado por padrão; abre com o aviso do que acontece e Cancelar fecha', async () => {
    const auth = renderAccount(async () => ({ ok: true }))
    const user = userEvent.setup()
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Excluir minha conta…' }))
    expect(screen.getByText(/Viagens só suas são apagadas/)).toBeInTheDocument()
    expect(screen.getByText(/seu nome vira “Conta excluída”/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByLabelText('Senha atual')).not.toBeInTheDocument()
    expect(auth.deleteAccount).not.toHaveBeenCalled()
  })

  it('sem senha não envia', async () => {
    const auth = renderAccount(async () => ({ ok: true }))
    await openAndSubmit('')
    expect(screen.getByText('Digite sua senha atual.')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha atual')).toHaveAttribute('aria-invalid', 'true')
    expect(auth.deleteAccount).not.toHaveBeenCalled()
  })

  it('mostra "Excluindo…" e, com sucesso, vai para o Início com o aviso', async () => {
    let finish: (result: AuthActionResult) => void = () => {}
    const auth = renderAccount(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await openAndSubmit('minha-senha')

    expect(auth.deleteAccount).toHaveBeenCalledWith('minha-senha')
    expect(screen.getByRole('button', { name: 'Excluindo…' })).toBeDisabled()

    finish({ ok: true })
    expect(await screen.findByText('início, conta excluída: true')).toBeInTheDocument()
  })

  it('erro (senha errada) fica na tela e deixa tentar de novo', async () => {
    const auth = renderAccount(async () => ({ ok: false, message: 'Senha atual incorreta.' }))
    await openAndSubmit('errada')

    expect(await screen.findByText('Senha atual incorreta.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toBeEnabled()
    expect(auth.deleteAccount).toHaveBeenCalledTimes(1)
  })
})

describe('HomePage: aviso de conta excluída', () => {
  it('aparece só sem sessão e vindo da exclusão', () => {
    render(
      <AuthContext.Provider value={fakeAuth('signed-out')}>
        <ThemeProvider>
          <MemoryRouter initialEntries={[{ pathname: '/', state: ACCOUNT_DELETED_STATE }]}>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>
      </AuthContext.Provider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Sua conta foi excluída.')
  })

  it('não aparece numa visita comum', () => {
    render(
      <AuthContext.Provider value={fakeAuth('signed-out')}>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/']}>
            <HomePage />
          </MemoryRouter>
        </ThemeProvider>
      </AuthContext.Provider>,
    )
    expect(screen.queryByText('Sua conta foi excluída.')).not.toBeInTheDocument()
  })
})

describe('AccountPage: quem entra só pelo Google', () => {
  it('vê como criar uma senha em Senha e em Excluir conta', async () => {
    renderAccount(async () => ({ ok: true }), ['google'])
    expect(screen.getByRole('link', { name: 'Criar uma senha' })).toHaveAttribute(
      'href',
      '/esqueci-senha',
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Excluir minha conta…' }))
    expect(screen.getAllByRole('link', { name: 'Criar uma senha' })).toHaveLength(2)
  })

  it.each([[['email']], [['email', 'google']]])(
    '%j: já tem senha, sem aviso',
    async (providers) => {
      renderAccount(async () => ({ ok: true }), providers)
      await userEvent.setup().click(screen.getByRole('button', { name: 'Excluir minha conta…' }))
      expect(screen.queryByRole('link', { name: 'Criar uma senha' })).not.toBeInTheDocument()
    },
  )
})

describe('AccountPage: sair', () => {
  it('pede confirmação; Cancelar não sai', async () => {
    const auth = renderAccount(async () => ({ ok: true }))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    expect(screen.getByRole('dialog', { name: 'Sair da sua conta?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('confirma e sai; se o servidor recusar, avisa e mantém o diálogo', async () => {
    const auth = renderAccount(async () => ({ ok: true }))
    vi.mocked(auth.signOut).mockResolvedValueOnce(false)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await user.click(screen.getByRole('button', { name: 'Sim, sair' }))
    expect(auth.signOut).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText('Não conseguimos sair agora. Tente de novo.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Sair da sua conta?' })).toBeInTheDocument()
  })
})
