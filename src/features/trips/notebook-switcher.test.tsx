import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth } from '@/test/fake-auth'

import { TRIP_MODULES } from './trip-modules'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AuthContext.Provider value={fakeAuth('unconfigured')}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

const toggle = (label: string) => screen.getByRole('button', { name: `Caderno: ${label}` })

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

describe('NotebookSwitcher', () => {
  it('na Visão geral mostra "Visão geral" e começa fechado, sem a fileira de abas', () => {
    renderAt('/viagens/exemplo')
    const button = toggle('Visão geral')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls')
    const list = document.getElementById(button.getAttribute('aria-controls') ?? '')
    expect(list).not.toBeVisible()
    expect(
      within(screen.getByRole('article')).getByRole('link', { name: 'Viagens' }),
    ).toHaveAttribute('href', '/viagens')
  })

  it('abre, lista todos os cadernos e marca o atual com aria-current', async () => {
    const user = userEvent.setup()
    renderAt('/viagens/exemplo/roteiro')
    const button = toggle('Roteiro')
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const list = document.getElementById(button.getAttribute('aria-controls') ?? '')
    expect(list).toBeVisible()
    for (const module of TRIP_MODULES) {
      expect(screen.getByRole('link', { name: module.label })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Roteiro' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Lugares' })).not.toHaveAttribute('aria-current')
  })

  it('navega para o caderno escolhido, fecha a lista e atualiza o botão', async () => {
    const user = userEvent.setup()
    const router = renderAt('/viagens/exemplo/roteiro')
    await user.click(toggle('Roteiro'))
    await user.click(screen.getByRole('link', { name: 'Pessoas' }))
    expect(router.state.location.pathname).toBe('/viagens/exemplo/pessoas')
    const button = toggle('Pessoas')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
  })

  it('navega também para a Visão geral', async () => {
    const user = userEvent.setup()
    const router = renderAt('/viagens/exemplo/diario')
    await user.click(toggle('Diário'))
    await user.click(screen.getByRole('link', { name: 'Visão geral' }))
    expect(router.state.location.pathname).toBe('/viagens/exemplo')
    expect(toggle('Visão geral')).toBeInTheDocument()
  })

  it('Esc fecha e devolve o foco ao botão', async () => {
    const user = userEvent.setup()
    renderAt('/viagens/exemplo/lugares')
    const button = toggle('Lugares')
    await user.click(button)
    await user.keyboard('{ArrowDown}')
    // Do botão, a seta já abre; com o foco num link, Esc fecha.
    screen.getByRole('link', { name: 'Lugares' }).focus()
    await user.keyboard('{Escape}')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
    expect(document.getElementById(button.getAttribute('aria-controls') ?? '')).not.toBeVisible()
  })

  it('clique fora fecha a lista', async () => {
    const user = userEvent.setup()
    renderAt('/viagens/exemplo/lugares')
    const button = toggle('Lugares')
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await user.click(document.body)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('setas movem o foco entre os cadernos', async () => {
    const user = userEvent.setup()
    renderAt('/viagens/exemplo/roteiro')
    toggle('Roteiro').focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('link', { name: 'Roteiro' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('link', { name: 'Lugares' })).toHaveFocus()
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(screen.getByRole('link', { name: 'Financeiro' })).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('link', { name: 'Pessoas' })).toHaveFocus()
  })

  it('subrotas mantêm o caderno atual', () => {
    renderAt('/viagens/exemplo/financeiro/nova')
    expect(toggle('Financeiro')).toBeInTheDocument()
  })
})
