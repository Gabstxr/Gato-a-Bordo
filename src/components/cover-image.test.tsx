import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CoverImage } from './cover-image'

const CREDIT = {
  name: 'Ana Souza',
  url: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
}

describe('CoverImage: crédito do Unsplash', () => {
  it('mostra "Foto de <nome> no Unsplash" com os dois links e UTM', () => {
    render(
      <CoverImage
        src="https://images.unsplash.com/photo-1"
        alt=""
        credit={CREDIT}
        creditPosition="top-right"
      />,
    )

    const profile = screen.getByRole('link', { name: /Ana Souza/ })
    expect(profile).toHaveAttribute('href', CREDIT.url)
    expect(profile).toHaveAttribute('rel', 'noopener noreferrer')
    const home = screen.getByRole('link', { name: /Unsplash/ })
    expect(home).toHaveAttribute(
      'href',
      'https://unsplash.com/?utm_source=tripbook&utm_medium=referral',
    )
    expect(screen.getByText(/^Foto de/)).toHaveTextContent(
      'Foto de Ana Souza (abre em nova aba) no Unsplash',
    )
  })

  it('sem crédito ou sem foto, não mostra crédito', () => {
    const { rerender } = render(<CoverImage src="https://cdn.example/a.jpg" alt="" />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    rerender(<CoverImage alt="Capa" credit={CREDIT} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('no card (bottom-left): crédito só em texto, sem links', () => {
    render(<CoverImage src="https://images.unsplash.com/photo-1" alt="" credit={CREDIT} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText(/Foto de/)).toHaveTextContent(/Foto de Ana Souza no Unsplash/)
  })
})
