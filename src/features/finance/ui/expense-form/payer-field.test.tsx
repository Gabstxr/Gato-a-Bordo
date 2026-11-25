import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'

import { ExpenseForm } from './expense-form'
import { defaultExpenseValues } from './expense-form-values'

const A = 'a-ana'
const B = 'b-beto'
const members: MemberView[] = [A, B].map((userId) => ({
  userId,
  role: 'editor',
  displayName: userId,
  householdId: null,
  joinedAt: '2026-11-01',
}))
const households: HouseholdView[] = []

describe('PayerField', () => {
  it('com erro em "Quem pagou", o foco do envio vai ao select', async () => {
    const user = userEvent.setup()
    const initialValues = {
      ...defaultExpenseValues({
        members,
        currentUserId: A,
        today: new Date('2026-11-10T12:00:00'),
        tripStart: '2026-11-01',
        tripEnd: '2026-11-30',
      }),
      description: 'Jantar',
      amount: '10,00',
      paidBy: 'ninguem',
    }
    render(
      <MemoryRouter>
        <ExpenseForm
          trip={{ id: 't1', currency: 'BRL', startDate: '2026-11-01', endDate: '2026-11-30' }}
          members={members}
          households={households}
          householdMap={new Map()}
          currentUserId={A}
          initialValues={initialValues}
          submitLabel="Registrar despesa"
          submittingLabel="Registrando…"
          cancelTo="/x"
          onSubmit={() => Promise.resolve({ ok: true })}
        />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('button', { name: 'Registrar despesa' }))
    const select = await screen.findByLabelText('Quem pagou')
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveFocus()
  })
})
