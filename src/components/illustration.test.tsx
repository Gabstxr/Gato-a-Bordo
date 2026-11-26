import { render, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Illustration } from './illustration'

describe('Illustration', () => {
  it('reserva o espaço e renderiza o svg aria-hidden depois de carregar', async () => {
    const { container } = render(<Illustration name="gato-camera" className="w-40" />)
    const wrapper = container.firstElementChild
    expect(wrapper).toHaveAttribute('aria-hidden', 'true')
    expect(wrapper).toHaveStyle({ aspectRatio: '253 / 325' })

    await waitFor(() => {
      expect(container.querySelector('svg')).not.toBeNull()
    })
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('focusable', 'false')
    expect(svg).toHaveAttribute('fill', 'currentColor')
    expect(svg).toHaveAttribute('viewBox', '0 0 253 325')
    expect(svg?.querySelector('path')?.getAttribute('d')).toMatch(/^M /)
  })

  it('troca o desenho quando o nome muda', async () => {
    const { container, rerender } = render(<Illustration name="icone-mapa" />)
    await waitFor(() => {
      expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 202 185')
    })
    rerender(<Illustration name="icone-farol" />)
    await waitFor(() => {
      expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 220 185')
    })
  })

  it('nome inválido não compila', () => {
    // @ts-expect-error nome fora da união IllustrationName
    const element = <Illustration name="gato-inexistente" />
    expect(element).toBeDefined()
  })
})
