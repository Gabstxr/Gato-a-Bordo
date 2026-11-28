import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { computeBalancesFromStored } from '@/features/finance/balances'
import { personFlows } from '@/features/finance/charts'
import type { ExpenseView, MemberView, FinanceSnapshot } from '@/features/finance/data/finance-api'
import type { FinanceDerived } from '@/features/finance/data/use-trip-finance'
import { unwrap } from '@/features/finance/test-helpers'

import { CategoryChart } from './category-chart'
import { PersonChart } from './person-chart'
import { SpendingChartsSection } from './spending-charts-section'

const ANA = 'ana'
const BETO = 'beto'

function expense(
  id: string,
  spentOn: string,
  amountCents: number,
  category: ExpenseView['category'],
  paidBy: string,
  shares: ExpenseView['shares'],
): ExpenseView {
  return {
    id,
    paidBy,
    paidByHouseholdId: null,
    amountCents,
    shares,
    description: id,
    category,
    spentOn,
    splitMode: 'equal',
    sharesPerUser: null,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    createdBy: paidBy,
    updatedBy: null,
  }
}

const EXPENSES: ExpenseView[] = [
  expense('e1', '2026-11-01', 30000, 'hospedagem', ANA, [
    { userId: ANA, amountCents: 15000 },
    { userId: BETO, amountCents: 15000 },
  ]),
  expense('e2', '2026-11-03', 10000, 'alimentacao', BETO, [
    { userId: ANA, amountCents: 2000 },
    { userId: BETO, amountCents: 8000 },
  ]),
]

const MEMBERS: MemberView[] = [
  { userId: ANA, role: 'owner', displayName: 'Ana', householdId: null, joinedAt: '' },
  { userId: BETO, role: 'editor', displayName: 'Beto', householdId: null, joinedAt: '' },
]

function derivedOf(expenses: ExpenseView[]): FinanceDerived {
  const balances = unwrap(
    computeBalancesFromStored({
      expenses,
      settlements: [],
      members: [ANA, BETO],
      households: new Map(),
    }),
  )
  const snapshot: Pick<FinanceSnapshot, 'expenses'> = { expenses }
  return {
    balances,
    householdBalances: [],
    suggestions: [],
    householdSuggestions: [],
    householdMap: new Map(),
    pendingSettlements: [],
    myRole: 'owner',
    canEditExpenses: true,
    totalSpentCents: snapshot.expenses.reduce((sum, item) => sum + item.amountCents, 0),
    myCostCents: 0,
  }
}

describe('CategoryChart', () => {
  it('mostra valores e percentuais, alterna para "Minha parte" e tem tabela equivalente', async () => {
    const user = userEvent.setup()
    render(<CategoryChart expenses={EXPENSES} meId={ANA} currency="BRL" />)

    const list = screen.getByRole('list', { name: /por categoria do total/i })
    expect(within(list).getByText('Hospedagem')).toBeInTheDocument()
    expect(within(list).getByText('R$ 300,00')).toBeInTheDocument()
    expect(within(list).getByText('75%')).toBeInTheDocument()

    const group = screen.getByRole('button', { name: 'Total' })
    const mine = screen.getByRole('button', { name: 'Minha parte' })
    expect(group).toHaveAttribute('aria-pressed', 'true')
    expect(mine).toHaveAttribute('aria-pressed', 'false')

    await user.click(mine)
    expect(mine).toHaveAttribute('aria-pressed', 'true')
    const mineList = screen.getByRole('list', { name: /por categoria da sua parte/i })
    expect(within(mineList).getByText('R$ 150,00')).toBeInTheDocument()
    expect(within(mineList).getByText('R$ 20,00')).toBeInTheDocument()

    expect(tableWithin().getByRole('table')).toBeInTheDocument()
  })

  it('"Minha parte" sem partes mostra aviso em vez de barras', async () => {
    const user = userEvent.setup()
    render(<CategoryChart expenses={EXPENSES} meId="outra-pessoa" currency="BRL" />)
    await user.click(screen.getByRole('button', { name: 'Minha parte' }))
    expect(screen.getByText(/ainda não tem parte/i)).toBeInTheDocument()
  })

  it('moeda sem casas decimais (JPY)', () => {
    render(<CategoryChart expenses={EXPENSES} meId={ANA} currency="JPY" />)
    expect(screen.getAllByText(/¥\s?300/).length).toBeGreaterThan(0)
  })
})

function tableWithin(): ReturnType<typeof within> {
  const details = screen.getByText('Ver como tabela').closest('details')
  if (details === null) throw new Error('tabela equivalente ausente')
  return within(details)
}

describe('PersonChart', () => {
  it('mostra pago, consumido e a diferença com palavra, só das despesas', () => {
    const flows = personFlows(derivedOf(EXPENSES).balances)
    render(<PersonChart flows={flows} members={MEMBERS} meId={ANA} currency="BRL" />)
    expect(screen.getAllByText('Pagou × consumiu nas despesas').length).toBeGreaterThan(0)
    // Ana pagou 300, consumiu 170: tem a receber 130. Beto pagou 100, consumiu 230: deve 130.
    const list = screen.getByRole('list', { name: 'Pagou e consumiu por pessoa' })
    expect(within(list).getByText(/^Nas despesas, tem a receber R\$ 130,00\.$/)).toBeInTheDocument()
    expect(within(list).getByText(/^Nas despesas, deve R\$ 130,00\.$/)).toBeInTheDocument()
    expect(screen.getAllByText('Você').length).toBeGreaterThan(0)
  })
})

describe('SpendingChartsSection', () => {
  it('não renderiza sem despesas', () => {
    const { container } = render(
      <SpendingChartsSection
        expenses={[]}
        derived={derivedOf([])}
        members={MEMBERS}
        meId={ANA}
        currency="BRL"
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renderiza os dois gráficos com despesas', () => {
    render(
      <SpendingChartsSection
        expenses={EXPENSES}
        derived={derivedOf(EXPENSES)}
        members={MEMBERS}
        meId={ANA}
        currency="BRL"
      />,
    )
    expect(screen.getByRole('region', { name: 'Para onde foi o dinheiro' })).toBeInTheDocument()
    expect(screen.getAllByRole('figure')).toHaveLength(2)
  })
})
