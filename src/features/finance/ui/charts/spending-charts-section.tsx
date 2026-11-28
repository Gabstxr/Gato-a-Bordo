import { personFlows } from '@/features/finance/charts'
import type { ExpenseView, MemberView } from '@/features/finance/data/finance-api'
import type { FinanceDerived } from '@/features/finance/data/use-trip-finance'

import { CategoryChart } from './category-chart'
import { PersonChart } from './person-chart'

type SpendingChartsSectionProps = {
  expenses: readonly ExpenseView[]
  derived: FinanceDerived
  members: readonly MemberView[]
  meId: string
  currency: string
}

/** "Para onde foi o dinheiro": gráficos por categoria e por pessoa. Some sem despesas. */
export function SpendingChartsSection({
  expenses,
  derived,
  members,
  meId,
  currency,
}: SpendingChartsSectionProps) {
  if (expenses.length === 0) return null
  const flows = personFlows(derived.balances)
  const showPeople = members.length > 1 && flows.length > 0

  return (
    <section aria-labelledby="finance-charts-title">
      <h3 id="finance-charts-title" className="text-2xl leading-tight font-normal">
        Para onde foi o dinheiro
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Por categoria{showPeople ? ' e por pessoa' : ''}.
      </p>
      {/* Lado a lado a partir de xl; abaixo disso, um embaixo do outro. */}
      <div className="mt-4 grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
        <CategoryChart expenses={expenses} meId={meId} currency={currency} />
        {showPeople ? (
          <PersonChart flows={flows} members={members} meId={meId} currency={currency} />
        ) : null}
      </div>
    </section>
  )
}
