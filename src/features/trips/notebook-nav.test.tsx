import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderRoute, waitForRouter } from '@/test/render-route'

import { TRIP_MODULES } from './trip-modules'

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
  it('mostra todos os cadernos sem precisar abrir nada, com o atual marcado', async () => {
    await renderRoute('/viagens/exemplo/roteiro')
    const links = within(nav()).getAllByRole('link')
    expect(links.map((item) => item.textContent)).toEqual(
      TRIP_MODULES.map((module) => module.label),
    )
    for (const item of links) expect(item).toBeVisible()
    expect(link('Roteiro')).toHaveAttribute('aria-current', 'page')
    expect(link('Lugares')).not.toHaveAttribute('aria-current')
    expect(within(nav()).queryByRole('button')).not.toBeInTheDocument()
  })

  it('a troca de tema fica na barra fixa, fora do landmark dos cadernos', async () => {
    await renderRoute('/viagens/exemplo')
    const bar = nav().closest('.sticky')
    if (!(bar instanceof HTMLElement)) throw new Error('barra fixa não encontrada')
    expect(within(bar).getByRole('button', { name: /^Ativar modo/ })).toBeVisible()
  })

  it('a barra vem antes do título da viagem e é sticky', async () => {
    await renderRoute('/viagens/exemplo')
    const heading = screen.getByRole('heading', { level: 1 })
    expect(nav().compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(nav().closest('.sticky')).not.toBeNull()
    expect(link('Visão geral')).toHaveAttribute('aria-current', 'page')
  })

  it('navega para o caderno escolhido e move a marcação', async () => {
    const user = userEvent.setup()
    const router = await renderRoute('/viagens/exemplo/roteiro')
    await user.click(link('Pessoas'))
    await waitForRouter(router)
    expect(router.state.location.pathname).toBe('/viagens/exemplo/pessoas')
    expect(link('Pessoas')).toHaveAttribute('aria-current', 'page')
    expect(link('Roteiro')).not.toHaveAttribute('aria-current')
  })

  it('navega também para a Visão geral', async () => {
    const user = userEvent.setup()
    const router = await renderRoute('/viagens/exemplo/diario')
    await user.click(link('Visão geral'))
    await waitForRouter(router)
    expect(router.state.location.pathname).toBe('/viagens/exemplo')
    expect(link('Visão geral')).toHaveAttribute('aria-current', 'page')
  })

  it('traz o caderno atual para a área visível quando a fileira rola', async () => {
    const scrollTo = vi.fn()
    const restore = [
      stubProperty('offsetLeft', (el) => (el.getAttribute('aria-current') === 'page' ? 400 : 0)),
      stubProperty('offsetWidth', () => 80),
      stubProperty('clientWidth', (el) => (el.tagName === 'UL' ? 300 : 0)),
      stubProperty('scrollTo', () => scrollTo),
    ]
    try {
      await renderRoute('/viagens/exemplo/pessoas')
      // 40px antes do link: fica fora da borda esmaecida (2rem).
      expect(scrollTo).toHaveBeenCalledWith({ left: 360 })
    } finally {
      for (const undo of restore) undo()
    }
  })

  it('não rola a fileira quando o caderno atual já está visível', async () => {
    const scrollTo = vi.fn()
    const restore = [
      stubProperty('offsetLeft', () => 0),
      stubProperty('offsetWidth', () => 80),
      stubProperty('clientWidth', (el) => (el.tagName === 'UL' ? 300 : 0)),
      stubProperty('scrollTo', () => scrollTo),
    ]
    try {
      await renderRoute('/viagens/exemplo')
      expect(scrollTo).not.toHaveBeenCalled()
    } finally {
      for (const undo of restore) undo()
    }
  })

  it('subrotas mantêm o caderno atual', async () => {
    await renderRoute('/viagens/exemplo/financeiro/nova')
    expect(link('Financeiro')).toHaveAttribute('aria-current', 'page')
  })
})
