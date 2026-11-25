import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth } from '@/test/fake-auth'

import { routes } from './router'

function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthContext.Provider value={fakeAuth('unconfigured')}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

beforeEach(() => {
  // jsdom não implementa rolagem; a ScrollRestoration chama window.scrollTo.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

describe('app sem backend configurado', () => {
  it('Início: apresentação com o aviso de backend, sem botões de acesso', () => {
    renderApp('/')
    expect(
      screen.getByRole('heading', { level: 1, name: /Toda viagem começa/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('Backend ainda não configurado.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Criar conta' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir pré-visualização/ })).toBeInTheDocument()
  })

  it('/viagens: aviso de backend não configurado, sem redirecionar', () => {
    const router = renderApp('/viagens')
    expect(
      screen.getByRole('heading', { name: 'Backend ainda não configurado' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/viagens')
  })

  it('/viagens/exemplo: a pré-visualização funciona', () => {
    renderApp('/viagens/exemplo')
    expect(screen.getByRole('heading', { level: 1, name: 'Viagem de exemplo' })).toBeInTheDocument()
    expect(screen.getByText('Pré-visualização de layout')).toBeInTheDocument()
  })

  it('/viagens/exemplo/pessoas: explica a aba, sem pessoas fictícias', () => {
    renderApp('/viagens/exemplo/pessoas')
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam as pessoas da viagem' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Pessoas' })).toHaveAttribute('aria-current', 'page')
  })

  it('/viagens/exemplo/financeiro: explica a aba, sem dados financeiros fictícios', () => {
    renderApp('/viagens/exemplo/financeiro')
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam as contas da viagem' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByText('Em preparação')).not.toBeInTheDocument()
  })

  it('/viagens/exemplo/financeiro/nova: formulário de nova despesa, aba Financeiro ativa', () => {
    renderApp('/viagens/exemplo/financeiro/nova')
    expect(screen.getByRole('heading', { level: 2, name: 'Nova despesa' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Aqui você registra as despesas' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/saiu do mapa/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'page')
  })

  it('/viagens/exemplo/financeiro/despesas/:id: tela de edição, aba Financeiro ativa', () => {
    renderApp('/viagens/exemplo/financeiro/despesas/qualquer')
    expect(screen.getByRole('heading', { level: 2, name: 'Editar despesa' })).toBeInTheDocument()
    expect(screen.queryByText(/saiu do mapa/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Financeiro' })).toHaveAttribute('aria-current', 'page')
  })

  it('rota inexistente dentro do financeiro cai no 404', () => {
    renderApp('/viagens/exemplo/financeiro/nao-existe')
    expect(screen.getByText(/saiu do mapa/)).toBeInTheDocument()
  })

  it('/convite sem backend: aviso de backend não configurado', () => {
    renderApp('/convite')
    expect(
      screen.getByRole('heading', { name: 'Backend ainda não configurado' }),
    ).toBeInTheDocument()
  })

  it('/entrar: aviso em vez do formulário', () => {
    renderApp('/entrar')
    expect(
      screen.getByRole('heading', { name: 'Backend ainda não configurado' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument()
  })
})
