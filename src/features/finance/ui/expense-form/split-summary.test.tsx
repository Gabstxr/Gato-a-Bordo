import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ExpenseFormRaw } from './expense-form-model'
import { ANNOUNCE_DELAY_MS, SplitSummary } from './split-summary'

const A = 'a-ana'
const ctx = { members: [A], households: new Map<string, string>() }

function raw(amount: string): ExpenseFormRaw {
  return {
    description: 'x',
    amount: '10,00',
    category: 'outros',
    spentOn: '2026-11-10',
    paidBy: A,
    paidByHouseholdId: '',
    splitMode: 'by_amount',
    participants: { [A]: { included: true, amount, shares: '1' } },
    extraPeople: '0',
  }
}

function summary(amount: string) {
  return (
    <SplitSummary
      raw={raw(amount)}
      preview={{ kind: 'incomplete', hint: '' }}
      ctx={ctx}
      currency="BRL"
    />
  )
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('SplitSummary', () => {
  it('texto visual muda na hora; o anúncio só depois da pausa', () => {
    const { rerender } = render(summary('1'))
    const region = screen.getByRole('status')
    const initial = region.textContent

    rerender(summary('10'))
    rerender(summary('10,00'))

    expect(screen.getByText('Tudo distribuído: as partes fecham com o total.')).toBeInTheDocument()
    expect(region.textContent).toBe(initial)

    act(() => {
      vi.advanceTimersByTime(ANNOUNCE_DELAY_MS - 1)
    })
    expect(region.textContent).toBe(initial)

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(region).toHaveTextContent('Tudo distribuído: as partes fecham com o total.')
  })

  it('só a região sr-only é aria-live', () => {
    render(summary('1'))
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveClass('sr-only')
  })
})
