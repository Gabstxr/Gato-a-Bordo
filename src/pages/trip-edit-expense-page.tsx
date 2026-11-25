import { useParams } from 'react-router'

import { ExpenseScreen } from '@/features/finance/ui/expense-form/expense-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Editar despesa: `/viagens/:tripId/financeiro/despesas/:expenseId`. */
export function TripEditExpensePage() {
  const { trip, isExample } = useTripOutlet()
  const { expenseId } = useParams()
  useDocumentTitle(`Editar despesa · ${trip.title}`)

  return (
    <section aria-labelledby="edit-expense-title" className="max-w-3xl">
      <p className="eyebrow">Financeiro</p>
      <h2
        id="edit-expense-title"
        className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl"
      >
        Editar despesa
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Ajuste o valor, a data ou a divisão.
      </p>
      <div className="mt-10">
        <ExpenseScreen trip={trip} isExample={isExample} expenseId={expenseId ?? ''} />
      </div>
    </section>
  )
}
