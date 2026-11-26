import { JournalScreen } from '@/features/journal/ui/journal-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Nova entrada: `/viagens/:tripId/diario/nova`. */
export function TripNewJournalEntryPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Nova memória · ${trip.title}`)

  return (
    <section aria-labelledby="new-journal-title" className="max-w-3xl">
      <p className="eyebrow">Diário</p>
      <h2
        id="new-journal-title"
        className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl"
      >
        Nova memória
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Conte o que aconteceu; todo o grupo lê.
      </p>
      <div className="mt-10">
        <JournalScreen
          tripId={trip.id}
          startDate={trip.startDate}
          endDate={trip.endDate}
          isExample={isExample}
        />
      </div>
    </section>
  )
}
