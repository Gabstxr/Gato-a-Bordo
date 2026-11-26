import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { LuggageTag } from './luggage-tag'
import { PhotoFrame } from './photo-frame'
import { Stamp } from './stamp'
import { TicketCard } from './ticket-card'

describe('LuggageTag', () => {
  it('mostra o texto em DM Mono e esconde o furo decorativo', () => {
    const { container } = render(<LuggageTag>ABC123</LuggageTag>)
    const tag = screen.getByText('ABC123')
    expect(tag).toHaveClass('font-mono')
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('Stamp', () => {
  it('é decorativo: some da árvore de acessibilidade', () => {
    render(<Stamp>Lisboa</Stamp>)
    expect(screen.queryByText('Lisboa')).toBeInTheDocument()
    expect(screen.getByText('Lisboa').closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('TicketCard', () => {
  it('mostra capa, corpo e, só quando há canhoto, o picote e o canhoto', () => {
    const { container, rerender } = render(
      <TicketCard image={<div>capa</div>} overlay={<span>carimbo</span>}>
        <p>corpo</p>
      </TicketCard>,
    )
    expect(screen.getByText('capa')).toBeInTheDocument()
    expect(screen.getByText('carimbo')).toBeInTheDocument()
    expect(screen.getByText('corpo')).toBeInTheDocument()
    expect(container.querySelector('.border-dashed')).toBeNull()

    rerender(
      <TicketCard image={<div>capa</div>} stub={<span>faltam 5 dias</span>}>
        <p>corpo</p>
      </TicketCard>,
    )
    expect(screen.getByText('faltam 5 dias')).toBeInTheDocument()
    expect(container.querySelector('.border-dashed')).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('PhotoFrame', () => {
  it('sem legenda não cria figcaption; com legenda usa serifada itálica', () => {
    const { rerender } = render(
      <PhotoFrame>
        <img alt="" src="x.jpg" />
      </PhotoFrame>,
    )
    expect(screen.queryByRole('figure')?.querySelector('figcaption')).toBeNull()

    rerender(
      <PhotoFrame caption="Alfama ao entardecer">
        <img alt="" src="x.jpg" />
      </PhotoFrame>,
    )
    const caption = screen.getByText('Alfama ao entardecer')
    expect(caption.tagName).toBe('FIGCAPTION')
    expect(caption).toHaveClass('font-serif', 'italic')
    // figcaption precisa ser filho direto do figure.
    expect(caption.parentElement?.tagName).toBe('FIGURE')
  })
})
