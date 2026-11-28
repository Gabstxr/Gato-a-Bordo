import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TripTabHeader } from './trip-tab-header'

describe('TripTabHeader', () => {
  it('mostra rótulo, título com id, subtítulo e um gato decorativo', async () => {
    const { container } = render(
      <TripTabHeader
        id="x-title"
        eyebrow="Financeiro"
        title="Contas"
        subtitle="Quem pagou o quê."
        illustration="gato-dormindo-mala"
      />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Contas' })).toHaveAttribute(
      'id',
      'x-title',
    )
    expect(screen.getByText('Financeiro')).toBeInTheDocument()
    expect(screen.getByText('Quem pagou o quê.')).toBeInTheDocument()
    await expect.poll(() => container.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  })
})
