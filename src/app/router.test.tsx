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
