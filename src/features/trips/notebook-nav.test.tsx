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

/** Simula uma propriedade de layout (o jsdom não calcula layout); devolve a função que desfaz. */
function stubProperty(name: string, get: (el: HTMLElement) => unknown): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)
  Object.defineProperty(HTMLElement.prototype, name, {
    configurable: true,
    get(this: HTMLElement) {
      return get(this)
    },
  })
  return () => {
    if (original) Object.defineProperty(HTMLElement.prototype, name, original)
    else Reflect.deleteProperty(HTMLElement.prototype, name)
  }
}

const nav = () => screen.getByRole('navigation', { name: 'Cadernos da viagem' })
const link = (label: string) => within(nav()).getByRole('link', { name: label })

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

describe('NotebookNav', () => {
  it('mostra todos os cadernos sem precisar abrir nada, com o atual marcado', () => {
    renderAt('/viagens/exemplo/roteiro')
    const links = within(nav()).getAllByRole('link')
    expect(links.map((item) => item.textContent)).toEqual(
      TRIP_MODULES.map((module) => module.label),
    )
    for (const item of links) expect(item).toBeVisible()
    expect(link('Roteiro')).toHaveAttribute('aria-current', 'page')
    expect(link('Lugares')).not.toHaveAttribute('aria-current')
    expect(within(nav()).queryByRole('button')).not.toBeInTheDocument()
  })

  it('a troca de tema fica na barra fixa, fora do landmark dos cadernos', () => {
    renderAt('/viagens/exemplo')
    const bar = nav().closest('.sticky')
    if (!(bar instanceof HTMLElement)) throw new Error('barra fixa não encontrada')
    expect(within(bar).getByRole('button', { name: /^Ativar modo/ })).toBeVisible()
  })

  it('a barra vem antes do título da viagem e é sticky', () => {
    renderAt('/viagens/exemplo')
    const heading = screen.getByRole('heading', { level: 1 })
    expect(nav().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(nav().closest('.sticky')).not.toBeNull()
    expect(link('Visão geral')).toHaveAttribute('aria-current', 'page')
  })

  it('navega para o caderno escolhido e move a marcação', async () => {
    const user = userEvent.setup()
    const router = renderAt('/viagens/exemplo/roteiro')
    await user.click(link('Pessoas'))
    expect(router.state.location.pathname).toBe('/viagens/exemplo/pessoas')
    expect(link('Pessoas')).toHaveAttribute('aria-current', 'page')
    expect(link('Roteiro')).not.toHaveAttribute('aria-current')
  })

  it('navega também para a Visão geral', async () => {
    const user = userEvent.setup()
    const router = renderAt('/viagens/exemplo/diario')
    await user.click(link('Visão geral'))
    expect(router.state.location.pathname).toBe('/viagens/exemplo')
    expect(link('Visão geral')).toHaveAttribute('aria-current', 'page')
  })

  it('traz o caderno atual para a área visível quando a fileira rola', () => {
    const scrollTo = vi.fn()
    const restore = [
      stubProperty('offsetLeft', (el) => (el.getAttribute('aria-current') === 'page' ? 400 : 0)),
      stubProperty('offsetWidth', () => 80),
      stubProperty('clientWidth', (el) => (el.tagName === 'UL' ? 300 : 0)),
      stubProperty('scrollTo', () => scrollTo),
    ]
    try {
      renderAt('/viagens/exemplo/pessoas')
      expect(scrollTo).toHaveBeenCalledWith({ left: 384 })
    } finally {
      for (const undo of restore) undo()
    }
  })

  it('não rola a fileira quando o caderno atual já está visível', () => {
    const scrollTo = vi.fn()
    const restore = [
      stubProperty('offsetLeft', () => 0),
      stubProperty('offsetWidth', () => 80),
      stubProperty('clientWidth', (el) => (el.tagName === 'UL' ? 300 : 0)),
      stubProperty('scrollTo', () => scrollTo),
    ]
    try {
      renderAt('/viagens/exemplo')
      expect(scrollTo).not.toHaveBeenCalled()
    } finally {
      for (const undo of restore) undo()
    }
  })

  it('subrotas mantêm o caderno atual', () => {
    renderAt('/viagens/exemplo/financeiro/nova')
    expect(link('Financeiro')).toHaveAttribute('aria-current', 'page')
  })
})
