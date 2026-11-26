import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { TripCard } from './trip-card'
import type { Trip } from './types'

const TRIP: Trip = {
  id: 'abc',
  title: 'Férias de verão',
  destination: 'Lisboa',
  startDate: '2026-12-01',
  endDate: '2026-12-05',
  currency: 'BRL',
  budgetCents: null,
}

function renderCard(props: Partial<React.ComponentProps<typeof TripCard>> = {}) {
  return render(
    <MemoryRouter>
      <TripCard trip={TRIP} today="2026-11-26" {...props} />
    </MemoryRouter>,
  )
}

describe('TripCard', () => {
  it('o bilhete tem um único link, o destino, que leva à viagem', () => {
    renderCard()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveTextContent('Lisboa')
    expect(links[0]).toHaveAttribute('href', '/viagens/abc')
    expect(screen.getByRole('heading', { name: 'Lisboa' })).toBeInTheDocument()
  })

  it('o canhoto vem das datas: faltam N dias', () => {
    renderCard()
    expect(screen.getByText('faltam')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('o carimbo repete o destino, mas só para quem vê (aria-hidden)', () => {
    renderCard()
    const stamps = screen.getAllByText('Lisboa').filter((el) => el.closest('[aria-hidden="true"]'))
    expect(stamps).toHaveLength(1)
  })

  it('a variante mini é compacta: destino e datas, sem canhoto', () => {
    renderCard({ variant: 'mini' })
    expect(screen.getByRole('link', { name: 'Lisboa' })).toHaveAttribute('href', '/viagens/abc')
    expect(screen.queryByText('faltam')).not.toBeInTheDocument()
  })
})
