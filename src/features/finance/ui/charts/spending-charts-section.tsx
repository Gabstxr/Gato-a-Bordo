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
    // Sem título próprio: cada gráfico tem o seu, no mesmo nível das outras seções.
    <section aria-label="Para onde foi o dinheiro">
      {/* Lado a lado a partir de xl; abaixo disso, um embaixo do outro, com divisória. */}
      <div className="grid gap-8 xl:grid-cols-2 [&>*]:min-w-0">
        <CategoryChart expenses={expenses} meId={meId} currency={currency} />
        {showPeople ? (
          <div className="border-t border-border pt-8 xl:border-t-0 xl:pt-0">
            <PersonChart flows={flows} members={members} meId={meId} currency={currency} />
          </div>
        ) : null}
      </div>
    </section>
  )
}
