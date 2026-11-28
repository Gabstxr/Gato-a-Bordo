import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth } from '@/test/fake-auth'

import { IMPLEMENTED_NOTEBOOKS, TRIP_NOTEBOOKS } from '@/features/trips/trip-modules'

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

/** O caderno atual aparece na barra de cadernos como link com aria-current. */
async function expectCurrentNotebook(label: string) {
  const nav = await screen.findByRole('navigation', { name: 'Cadernos da viagem' })
  expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page')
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

  it('/viagens/exemplo/pessoas: explica a aba, sem pessoas fictícias', async () => {
    renderApp('/viagens/exemplo/pessoas')
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam as pessoas da viagem' }),
    ).toBeInTheDocument()
    await expectCurrentNotebook('Pessoas')
  })

  it('/viagens/exemplo/financeiro: explica a aba, sem dados financeiros fictícios', async () => {
    renderApp('/viagens/exemplo/financeiro')
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam as contas da viagem' }),
    ).toBeInTheDocument()
    await expectCurrentNotebook('Financeiro')
    expect(screen.queryByText('Em preparação')).not.toBeInTheDocument()
  })

  it('/viagens/exemplo/financeiro/nova: formulário de nova despesa, aba Financeiro ativa', async () => {
    renderApp('/viagens/exemplo/financeiro/nova')
    expect(screen.getByRole('heading', { level: 2, name: 'Nova despesa' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Aqui você registra as despesas' }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/saiu do mapa/)).not.toBeInTheDocument()
    await expectCurrentNotebook('Financeiro')
  })

  it('/viagens/exemplo/financeiro/despesas/:id: tela de edição, aba Financeiro ativa', async () => {
    renderApp('/viagens/exemplo/financeiro/despesas/qualquer')
    expect(screen.getByRole('heading', { level: 2, name: 'Editar despesa' })).toBeInTheDocument()
    expect(screen.queryByText(/saiu do mapa/)).not.toBeInTheDocument()
    await expectCurrentNotebook('Financeiro')
  })

  it('/viagens/exemplo/lugares: explica a aba, sem lugares fictícios nem placeholder', async () => {
    renderApp('/viagens/exemplo/lugares')
    expect(
      screen.getByRole('heading', { name: 'Aqui ficam os lugares da viagem' }),
    ).toBeInTheDocument()
    await expectCurrentNotebook('Lugares')
    expect(screen.queryByText('Em preparação')).not.toBeInTheDocument()
  })

  it('/viagens/exemplo/lugares/novo: formulário de novo lugar, aba Lugares ativa', async () => {
    renderApp('/viagens/exemplo/lugares/novo')
    expect(screen.getByRole('heading', { level: 2, name: 'Novo lugar' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Aqui você salva os lugares' })).toBeInTheDocument()
    await expectCurrentNotebook('Lugares')
  })

  it('/viagens/exemplo/lugares/:id: tela de edição, aba Lugares ativa', async () => {
    renderApp('/viagens/exemplo/lugares/qualquer')
    expect(screen.getByRole('heading', { level: 2, name: 'Editar lugar' })).toBeInTheDocument()
    await expectCurrentNotebook('Lugares')
  })

  it('/viagens/exemplo/roteiro: explica a aba, sem itens fictícios nem placeholder', async () => {
    renderApp('/viagens/exemplo/roteiro')
    expect(
      screen.getByRole('heading', { name: 'Aqui fica o roteiro da viagem' }),
    ).toBeInTheDocument()
    await expectCurrentNotebook('Roteiro')
  })

  it('/viagens/exemplo/roteiro/novo e /:id: formulário e edição, aba Roteiro ativa', async () => {
    renderApp('/viagens/exemplo/roteiro/novo')
    expect(screen.getByRole('heading', { level: 2, name: 'Novo item' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Aqui você monta o roteiro' })).toBeInTheDocument()
    await expectCurrentNotebook('Roteiro')
  })

  it('/viagens/exemplo/roteiro/:id: tela de edição', () => {
    renderApp('/viagens/exemplo/roteiro/qualquer')
    expect(screen.getByRole('heading', { level: 2, name: 'Editar item' })).toBeInTheDocument()
  })

  it('/viagens/exemplo/diario: explica a aba, sem entradas fictícias nem placeholder', async () => {
    renderApp('/viagens/exemplo/diario')
    expect(
      screen.getByRole('heading', { name: 'Aqui fica o diário da viagem' }),
    ).toBeInTheDocument()
    await expectCurrentNotebook('Diário')
    expect(screen.queryByText('Em preparação')).not.toBeInTheDocument()
  })

  it('/viagens/exemplo/diario/nova: formulário de nova memória, aba Diário ativa', async () => {
    renderApp('/viagens/exemplo/diario/nova')
    expect(screen.getByRole('heading', { level: 2, name: 'Nova memória' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Aqui você escreve o diário' })).toBeInTheDocument()
    await expectCurrentNotebook('Diário')
  })

  it('/viagens/exemplo/diario/:id: tela de edição, aba Diário ativa', async () => {
    renderApp('/viagens/exemplo/diario/qualquer')
    expect(screen.getByRole('heading', { level: 2, name: 'Editar memória' })).toBeInTheDocument()
    await expectCurrentNotebook('Diário')
  })

  it('rota inexistente dentro do diário cai no 404', () => {
    renderApp('/viagens/exemplo/diario/a/b')
    expect(screen.getByText(/saiu do mapa/)).toBeInTheDocument()
  })

  it('rota inexistente dentro de lugares cai no 404', () => {
    renderApp('/viagens/exemplo/lugares/a/b')
    expect(screen.getByText(/saiu do mapa/)).toBeInTheDocument()
  })

  it.each(TRIP_NOTEBOOKS.filter((module) => IMPLEMENTED_NOTEBOOKS.has(module.slug)))(
    'caderno pronto /viagens/exemplo/$path não cai no 404 nem no "Em preparação"',
    async (module) => {
      renderApp(`/viagens/exemplo/${module.path}`)
      await expectCurrentNotebook(module.label)
      expect(screen.queryByText(/saiu do mapa/)).not.toBeInTheDocument()
      expect(screen.queryByText('Em preparação')).not.toBeInTheDocument()
    },
  )

  it('rota inexistente dentro do financeiro cai no 404', () => {
    renderApp('/viagens/exemplo/financeiro/nao-existe')
    expect(screen.getByText(/saiu do mapa/)).toBeInTheDocument()
  })

  it('trocar de caderno leva a página ao topo', async () => {
    const user = userEvent.setup()
    renderApp('/viagens/exemplo/roteiro')
    const notebooks = await screen.findByRole('navigation', { name: 'Cadernos da viagem' })
    vi.mocked(window.scrollTo).mockClear()
    await user.click(within(notebooks).getByRole('link', { name: 'Pessoas' }))
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('os cartões da visão geral levam a página ao topo', async () => {
    const user = userEvent.setup()
    renderApp('/viagens/exemplo')
    const main = screen.getByRole('main')
    vi.mocked(window.scrollTo).mockClear()
    await user.click(
      within(within(main).getByRole('heading', { name: 'Diário' })).getByRole('link'),
    )
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('o menu principal leva a página ao topo', async () => {
    const user = userEvent.setup()
    renderApp('/viagens/exemplo/financeiro')
    const [sidebar] = screen.getAllByRole('navigation', { name: 'Principal' })
    vi.mocked(window.scrollTo).mockClear()
    await user.click(within(sidebar!).getByRole('link', { name: 'Início' }))
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('Visão geral: título grande e destino da viagem', async () => {
    renderApp('/viagens/exemplo')
    expect(screen.getAllByText('Destino de exemplo').length).toBeGreaterThan(0)
    // Mesma trilha das outras abas, mas só "‹ Viagens" (o nome já está no título grande).
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Viagens' })).toHaveAttribute('href', '/viagens')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Viagem de exemplo' })).toBeInTheDocument()
  })

  it('aba que não é a Visão geral: só a trilha, com o nome da viagem como h1', async () => {
    renderApp('/viagens/exemplo/pessoas')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Viagem de exemplo' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Destino de exemplo')).not.toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: 'Viagens' })).toHaveAttribute('href', '/viagens')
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
