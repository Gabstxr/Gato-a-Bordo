import { ExpenseScreen } from '@/features/finance/ui/expense-form/expense-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Nova despesa: `/viagens/:tripId/financeiro/nova`. */
export function TripNewExpensePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Nova despesa · ${trip.title}`)

  return (
    <section aria-labelledby="new-expense-title" className="max-w-3xl">
      <p className="eyebrow">Financeiro</p>
      <h2
        id="new-expense-title"
        className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl"
      >
        Nova despesa
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Quanto foi, quem pagou e como dividir.
      </p>
      <div className="mt-10">
        <ExpenseScreen trip={trip} isExample={isExample} />
      </div>
    </section>
  )
}
